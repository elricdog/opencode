export * as Mail from "./mail.js"

import { Schema } from "effect"
import { optional } from "./schema.js"

/** One attachment: inline base64 content, or a public URL the ServerIA mail server fetches. */
export const Attachment = Schema.Struct({
  filename: Schema.String,
  content_type: Schema.String,
  data_base64: optional(Schema.String),
  url: optional(Schema.String),
  inline: optional(Schema.Boolean),
  content_id: optional(Schema.String),
})

const recipients = Schema.Union([Schema.String, Schema.Array(Schema.String)])

export const Input = Schema.Struct({
  to: recipients,
  cc: optional(recipients),
  bcc: optional(recipients),
  subject: Schema.String,
  text: optional(Schema.String),
  html: optional(Schema.String),
  attachments: optional(Schema.Array(Attachment)),
  reply_to: optional(Schema.String),
  tag: optional(Schema.String),
})

export type Input = typeof Input.Type

/** The ServerIA mail API answer: accepted by SMTP, with the stored copies when the gallery is on. */
export const Result = Schema.Struct({
  ok: Schema.Boolean,
  id: optional(Schema.String),
  message_id: optional(Schema.String),
  accepted: optional(Schema.Array(Schema.String)),
})

export type Result = typeof Result.Type