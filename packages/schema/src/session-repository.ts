export * as SessionRepository from "./session-repository.js"

import { Schema } from "effect"
import { optional } from "./schema.js"

/** One published session: its metadata plus the opaque export payload the transfer format produces. */
export const Entry = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  author: optional(Schema.String),
  publishedAt: Schema.Finite,
  tags: optional(Schema.Array(Schema.String)),
  // The publishing session's project name and export byte size, for gallery sorting and filtering.
  project: optional(Schema.String),
  size: optional(Schema.Int),
  group: optional(Schema.String),
  export: Schema.Unknown,
})

export type Entry = typeof Entry.Type

/** What a publisher sends: everything but the server-assigned id and timestamp. */
export const Publish = Schema.Struct({
  title: Schema.String,
  author: optional(Schema.String),
  tags: optional(Schema.Array(Schema.String)),
  project: optional(Schema.String),
  size: optional(Schema.Int),
  group: optional(Schema.String),
  export: Schema.Unknown,
})

export type Publish = typeof Publish.Type

/** The list answer carries metadata only; the export travels with a single get. */
export const Meta = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  author: optional(Schema.String),
  publishedAt: Schema.Finite,
  tags: optional(Schema.Array(Schema.String)),
  project: optional(Schema.String),
  size: optional(Schema.Int),
  group: optional(Schema.String),
})

export type Meta = typeof Meta.Type

export const Listing = Schema.Struct({
  entries: Schema.Array(Meta),
})

export type Listing = typeof Listing.Type