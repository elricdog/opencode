export * as BugReport from "./bug-report.js"

import { Schema } from "effect"
import { optional } from "./schema.js"

/** The lifecycle of a shared report: open when posted, then marked by a moderator. */
export const Status = Schema.Literals(["open", "applied", "done", "rejected", "resolved"])

export type Status = typeof Status.Type

/** One bug report or request posted from any SMIOpenCode instance to the shared list. */
export interface Report extends Schema.Schema.Type<typeof Report> {}
export const Report = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  author: optional(Schema.String),
  instance: optional(Schema.String),
  createdAt: Schema.Finite,
  status: Status,
  statusAt: optional(Schema.Finite),
})

/** What a poster sends: the comment, an optional name and an optional email for notifications. The server stamps the id, time, instance and status. */
export interface Publish extends Schema.Schema.Type<typeof Publish> {}
export const Publish = Schema.Struct({
  text: Schema.String,
  author: optional(Schema.String),
  email: optional(Schema.String),
})

/** The list answer carries one page of reports, newest first, plus the total for pagination. */
export interface Listing extends Schema.Schema.Type<typeof Listing> {}
export const Listing = Schema.Struct({
  reports: Schema.Array(Report),
  total: Schema.Finite,
  latestAt: Schema.Finite,
})

/** The poll answer: the newest activity stamp and the count, for the unread blink. */
export interface Poll extends Schema.Schema.Type<typeof Poll> {}
export const Poll = Schema.Struct({
  latestAt: Schema.Finite,
  total: Schema.Finite,
})

/** A moderation change: mark a status, edit the text, or both. */
export interface Update extends Schema.Schema.Type<typeof Update> {}
export const Update = Schema.Struct({
  id: Schema.String,
  status: optional(Status),
  text: optional(Schema.String),
  adminKey: Schema.String,
})