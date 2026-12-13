export * as RemoteTunnel from "./remote-tunnel"

import type { OpenTunnelError } from "@opentunnel/client/effect"
import { Global, Path } from "@opencode/util/global"
import { Cause, Effect, FileSystem, Option, Schedule, Schema } from "effect"
import { parse } from "jsonc-parser"
import { EOL } from "os"
import path from "path"

// OpenTunnel keeps one tunnel per device in its default profile, shared by the opentunnel CLI and every app
// using the SDK; each claims its own routes. The service claims a subdomain (its route) rather than the tunnel
// hostname, which the CLI may route. Tunnel hostnames appear in public certificate logs but the certificate
// covers subdomains with a wildcard, so a random route keeps the service's address unguessable.

// The API URL is service-level: the channel config wins, then the global config (a relay set globally applies to
// the fork's isolated channel too), then OPENTUNNEL_API, then the hosted default. The SDK resolves the same way,
// so passing the result to its layer keeps one source of truth.
const apiURL = Effect.fnUntraced(function* () {
  const fs = yield* FileSystem.FileSystem
  const global = yield* Global.Service
  const decode = Schema.decodeUnknownOption(
    Schema.Struct({ experimental: Schema.optional(Schema.Struct({ opentunnel_api: Schema.optional(Schema.String) })) }),
  )
  for (const dir of [global.config, Path.config]) {
    for (const name of ["config.json", "opencode.json", "opencode.jsonc"]) {
      const text = yield* fs.readFileString(path.join(dir, name)).pipe(Effect.orElseSucceed(() => undefined))
      if (text === undefined) continue
      const decoded = decode(parse(text))
      if (Option.isSome(decoded) && decoded.value.experimental?.opentunnel_api !== undefined)
        return decoded.value.experimental.opentunnel_api
    }
  }
  return process.env.OPENTUNNEL_API ?? "https://opentunnel.xyz"
})

// Holds the route for the life of the service. The SDK reconnects through network failures itself, so only
// setup failures reach the retry here; a rejected token, failed certificate or unusable proxy (such as a
// socks5:// `HTTPS_PROXY`, which the bridge cannot connect through) stops it for good.
export const run = Effect.fnUntraced(function* (input: {
  readonly route: string
  readonly target: string
  readonly onURL: (url: string | undefined) => void
}) {
  const { OpenTunnelClient, OpenTunnelAttachError } = yield* Effect.promise(() => import("@opentunnel/client/effect"))
  const api = yield* apiURL()
  // A self-hosted API can listen on a non-443 port; the route URL must carry the same port.
  const port = new URL(api).port
  const fatal = (error: OpenTunnelError) =>
    error._tag === "OpenTunnelClientError" &&
    (error.cause instanceof OpenTunnelAttachError ||
      error.message.startsWith("Certificate issuance failed") ||
      /unsupported proxy scheme|not a valid proxy URL/.test(error.message))
  yield* Effect.gen(function* () {
    const client = yield* OpenTunnelClient
    const connection = yield* client.tunnel.connect({ routes: { [input.route]: input.target } })
    input.onURL(`https://${input.route}.${connection.tunnel.hostname}${port === "" ? "" : `:${port}`}`)
    yield* connection.closed
  }).pipe(
    Effect.scoped,
    Effect.ensuring(Effect.sync(() => input.onURL(undefined))),
    Effect.tapError((error) =>
      fatal(error) ? Effect.void : Effect.logWarning("remote access tunnel unavailable; retrying", { cause: error }),
    ),
    Effect.retry({
      while: (error) => !fatal(error),
      schedule: Schedule.min([Schedule.exponential("1 second"), Schedule.spaced("30 seconds")]),
    }),
    Effect.provide(OpenTunnelClient.layer({ api })),
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.failCause(cause)
        : Effect.logError("remote access tunnel stopped; run `opencode service set remote true` to retry", { cause }),
    ),
  )
})

// A device without a tunnel creates its shared one here, in the foreground, because issuing the certificate
// takes a while; the service then only attaches its route on start. An interrupted issuance resumes next time.
export const ensure = Effect.fnUntraced(function* () {
  const { OpenTunnelClient } = yield* Effect.promise(() => import("@opentunnel/client/effect"))
  const api = yield* apiURL()
  return yield* Effect.gen(function* () {
    const client = yield* OpenTunnelClient
    if ((yield* client.tunnel.get()) === undefined)
      process.stderr.write("Setting up remote access; this can take a minute..." + EOL)
    return (yield* client.tunnel.ensure()).hostname
  }).pipe(
    Effect.provide(OpenTunnelClient.layer({ api })),
    Effect.timeoutOrElse({
      duration: "5 minutes",
      orElse: () => Effect.fail(new Error("Timed out creating the remote access tunnel; run the command again to resume")),
    }),
  )
})

// The tunnel hostname is persisted once the certificate is ready, so this is undefined until then.
export const hostname = Effect.fnUntraced(function* (route: string) {
  const { OpenTunnelStorage } = yield* Effect.promise(() => import("@opentunnel/client/effect"))
  const identity = yield* OpenTunnelStorage.xdg().load("default")
  return identity === undefined ? undefined : `${route}.${identity.hostname}`
})
