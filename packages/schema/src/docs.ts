export * as Docs from "./docs.js"

import { Schema } from "effect"
import { optional } from "./schema.js"

/** One document sent to the ServerIA extraction API: the file's bytes, base64-encoded. */
export const ExtractInput = Schema.Struct({
  name: Schema.String,
  data_b64: Schema.String,
  source: optional(Schema.String),
  user: optional(Schema.String),
})

export type ExtractInput = typeof ExtractInput.Type

/** One image extracted from a document. The server fills `data_b64`: the image host sends no CORS headers. */
export const ExtractedImage = Schema.Struct({
  n: Schema.Number,
  where: optional(Schema.String),
  context: optional(Schema.String),
  w: optional(Schema.Number),
  h: optional(Schema.Number),
  mime: optional(Schema.String),
  ext: optional(Schema.String),
  hash: optional(Schema.String),
  desc: optional(Schema.String),
  file: Schema.String,
  gallery_url: optional(Schema.String),
  data_b64: optional(Schema.String),
})

export type ExtractedImage = typeof ExtractedImage.Type

/** The ServerIA docs API answer: extracted text with [Imatge N]/[Taula N] markers and the extracted images. */
export const ExtractResult = Schema.Struct({
  name: Schema.String,
  text: Schema.String,
  id: Schema.String,
  format: optional(Schema.String),
  units: optional(Schema.Number),
  unit_label: optional(Schema.String),
  chars: optional(Schema.Number),
  extract_s: optional(Schema.Number),
  truncated: optional(Schema.Boolean),
  saved: optional(Schema.Boolean),
  status: optional(Schema.String),
  n_images: optional(Schema.Number),
  n_tables: optional(Schema.Number),
  n_analyzed: optional(Schema.Number),
  images: optional(Schema.Array(ExtractedImage)),
})

export type ExtractResult = typeof ExtractResult.Type