export * as ServeriaMail from "./serveria.js"

import { Mail } from "@opencode/schema/mail"
import { Effect } from "effect"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { App } from "../app.js"
import { ServeriaKey } from "../serveria/key.js"
import { ServeriaUserAgent } from "../serveria/user-agent.js"

type Attachment = NonNullable<Mail.Input["attachments"]>[number]

/** The gateway fetches http(s) URLs itself and never sees this machine's disk, so a file:// attachment is inlined here. */
const inlineLocalAttachment = (attachment: Attachment) =>
  Effect.tryPromise({
    try: async () => {
      const bytes = await readFile(fileURLToPath(attachment.url ?? ""))

      return { ...attachment, url: undefined, data_base64: bytes.toString("base64") }
    },
    catch: (cause) =>
      new Error(`local attachment unreadable (${attachment.filename}): ${cause instanceof Error ? cause.message : String(cause)}`),
  })

/** The ServerIA mail gateway: one POST and the message goes out through SMI2000 SMTP. */
export const endpoint = "https://serveria.smi2000.net:9090/mail/api/send"

const TIMEOUT_MS = 60_000

export class MissingKeyError extends Error {
  override readonly name = "ServeriaMail.MissingKeyError"

  constructor() {
    // Name both sources so a failed send says where the key belongs.
    super(
      `ServerIA mail needs the API key: set SERVERIA_API_KEY or save it in Settings > General (key file: ${ServeriaKey.keyFile()})`,
    )
  }
}

export const send = Effect.fn("ServeriaMail.send")(function* (input: Mail.Input, app: App.Info) {
  const key = yield* ServeriaKey.resolve()

  if (!key) return yield* Effect.fail(new MissingKeyError())

  const attachments = yield* Effect.forEach(input.attachments ?? [], (attachment) =>
    attachment.url?.startsWith("file://") ? inlineLocalAttachment(attachment) : Effect.succeed(attachment),
  )

  const response = yield* Effect.tryPromise({
    try: () =>
      fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": ServeriaUserAgent.bound(app), Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          to: input.to,
          cc: input.cc,
          bcc: input.bcc,
          subject: input.subject,
          text: input.text,
          html: input.html,
          attachments,
          reply_to: input.reply_to,
          tag: input.tag,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  })

  // The gateway names the real cause in its body (SMTP rejection, size limit); dropping it behind the status line
  // leaves the tool message and every log with nothing to act on.
  if (!response.ok) {
    const detail = yield* Effect.tryPromise({
      try: () => response.text().then((body) => body.slice(0, 300)),
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })

    return yield* Effect.fail(new Error(`ServerIA mail failed (${response.status}): ${detail || response.statusText}`))
  }

  return yield* Effect.tryPromise({
    try: () => response.json() as Promise<Mail.Result>,
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  })
})