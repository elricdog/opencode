export * as RemoteDebugTool from "./remote-debug.js"

import { ToolFailure } from "@opencode/ai/effect"
import type { Context } from "@opencode/plugin/effect/plugin"
import { Effect, Schema } from "effect"

export const name = "remote_debug"

const description = [
  "Fetch read-only diagnostics from another SMIOpenCode instance on the local network, to debug problems there from this session.",
  'url is that instance\'s address (http://hostname:port; its port defaults to 3085 and Remote Debug must be enabled in its Settings › Experimental).',
  'action "info" returns version and status; "logs" returns the tail of one log file — "service" (the background server log, where tool errors land), "main" or "renderer" — with an optional "tail" line count (max 5000); "diagnostics" returns whether a ServerIA key is set plus the recent error lines from the service log.',
  "It never changes the remote instance.",
].join(" ")

export const Input = Schema.Struct({
  url: Schema.String.annotate({ description: "Base URL of the remote instance, e.g. http://desktop-pc:3085" }),
  action: Schema.Literals(["info", "logs", "diagnostics"]).annotate({ description: "What to fetch." }),
  file: Schema.optional(Schema.Literals(["service", "main", "renderer"])).annotate({
    description: 'Log file for action "logs"; defaults to "service".',
  }),
  tail: Schema.optional(Schema.Number).annotate({ description: 'Line count for action "logs" (max 5000).' }),
})

// The endpoint caps its own responses; this is the second bound so a misbehaving remote cannot flood the session.
const RESPONSE_MAX_BYTES = 256 * 1024

export const Plugin = {
  id: "opencode.tool.remote-debug",
  effect: Effect.fn("RemoteDebugTool.Plugin")(function* (ctx: Context) {
    yield* ctx.tool
      .transform((editor) => {
        editor.add({
          name,
          description,
          input: Input,
          output: Schema.String,
          options: { codemode: false },
          execute: (input) => fetchDebug(input),
        })
      })
      .pipe(Effect.orDie)
  }),
}

const fetchDebug = Effect.fn("RemoteDebugTool.fetch")(function* (input: typeof Input.Type) {
  const base = input.url.trim().replace(/\/+$/, "")

  if (!/^https?:\/\//.test(base)) {
    return yield* Effect.fail(
      new ToolFailure({ message: `remote_debug needs an http(s) URL, got "${input.url}"` }),
    )
  }

  const query = new URLSearchParams()

  if (input.action === "logs") {
    query.set("file", input.file ?? "service")
    if (input.tail !== undefined) query.set("tail", String(Math.trunc(input.tail)))
  }

  const target = `${base}/debug/${input.action}${query.size > 0 ? `?${query}` : ""}`

  const response = yield* Effect.tryPromise({
    try: () => fetch(target, { signal: AbortSignal.timeout(15_000) }),
    catch: (cause) => cause,
  }).pipe(
    // The failure modes are all on the caller's side to check: remote down, feature off, firewall.
    Effect.mapError((error) =>
      new ToolFailure({
        message: `Cannot reach ${target}: ${error instanceof Error ? error.message : String(error)}. Check that the remote instance runs, Remote Debug is enabled in its Settings › Experimental and its firewall allowed the listener.`,
        error,
      }),
    ),
  )

  const text = yield* Effect.tryPromise({
    try: () => response.text(),
    catch: (cause) => cause,
  }).pipe(Effect.mapError((error) => new ToolFailure({ message: `Failed reading ${target}: ${String(error)}`, error })))

  if (!response.ok) {
    return yield* Effect.fail(new ToolFailure({ message: `remote_debug failed (${response.status}): ${text.slice(0, 300)}` }))
  }

  return { output: text.slice(0, RESPONSE_MAX_BYTES) }
})
