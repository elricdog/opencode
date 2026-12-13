export * as ServeriaMail from "./serveria.js"

import { Mail } from "@opencode/schema/mail"
import { Effect } from "effect"

/** The ServerIA mail gateway: one POST and the message goes out through SMI2000 SMTP. */
export const endpoint = "https://serveria.smi2000.net:9090/mail/api/send"

const TIMEOUT_MS = 60_000

/** The key is the ServerIA one: the same the search and engine integrations use. */
function apiKey() {
  return process.env.SERVERIA_API_KEY
}

export class MissingKeyError extends Error {
  override readonly name = "ServeriaMail.MissingKeyError"
}

export const send = Effect.fn("ServeriaMail.send")(function* (input: Mail.Input) {
  const key = apiKey()

  if (!key) return yield* Effect.fail(new MissingKeyError())

  const response = yield* Effect.tryPromise({
    try: () =>
      fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          to: input.to,
          cc: input.cc,
          bcc: input.bcc,
          subject: input.subject,
          text: input.text,
          html: input.html,
          attachments: input.attachments,
          reply_to: input.reply_to,
          tag: input.tag,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  })

  if (!response.ok) return yield* Effect.fail(new Error(`ServerIA mail failed (${response.status}): ${response.statusText}`))

  return yield* Effect.tryPromise({
    try: () => response.json() as Promise<Mail.Result>,
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  })
})