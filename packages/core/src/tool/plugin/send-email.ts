export * as SendEmailTool from "./send-email.js"

import { ToolFailure } from "@opencode/ai/effect"
import type { Context } from "@opencode/plugin/effect/plugin"
import { Mail } from "@opencode/schema/mail"
import { Effect, Schema } from "effect"
import { Permission } from "../../permission.js"
import { ServeriaMail } from "../../mail/serveria.js"

export const name = "send_email"

export const description = `Send an email through the ServerIA mail API. Supports to/cc/bcc, plain text and HTML bodies and attachments (base64, public URL or a local file:// path, inlined here). Returns {ok, id, message_id, accepted}.`

export const Input = Mail.Input

export const Output = Schema.Struct({
  ok: Schema.Boolean,
  id: Schema.optional(Schema.String),
  message_id: Schema.optional(Schema.String),
  accepted: Schema.optional(Schema.Array(Schema.String)),
})

const recipients = (input: Mail.Input) =>
  [input.to, input.cc, input.bcc].flatMap((value) => (typeof value === "string" ? [value] : (value ?? [])))

export const Plugin = {
  id: "opencode.tool.send-email",
  effect: Effect.fn("SendEmailTool.Plugin")(function* (ctx: Context) {
    const permission = yield* Permission.Service
    // The executor runs with no environment, so the app identity is captured here at construction.
    const app = ctx.app

    yield* ctx.tool.transform((editor) =>
      editor.add({
        name,
        options: { codemode: false },
        description,
        input: Input,
        output: Output,
        execute: (input, context) =>
          Effect.gen(function* () {
            // No save pattern: approving once trusts the session, never every future one.
            yield* permission.assert({
              action: name,
              resources: recipients(input),
              save: [],
              metadata: input,
              ...Permission.invocation(context),
            })

            const result = yield* Schema.decodeUnknownEffect(Output)(yield* ServeriaMail.send(input, app))

            return {
              output: result,
              content: result.message_id ?? result.id ?? "sent",
              metadata: { ok: result.ok, accepted: result.accepted },
            }
          }).pipe(
            // The cause names the real failure (missing key, gateway status, decode); hiding it
            // behind one generic message leaves logs and the model with nothing to act on.
            Effect.mapError((error) =>
              new ToolFailure({
                message: `Unable to send the email: ${error instanceof Error ? error.message : String(error)}`,
                error,
              }),
            ),
          ),
      }),
    )
  }),
}