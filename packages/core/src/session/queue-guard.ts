export * as SessionQueueGuard from "./queue-guard.js"

import { and, eq, or, sql } from "drizzle-orm"
import { Effect } from "effect"
import { Database } from "../database/database.js"
import { SessionSchema } from "./schema.js"
import { SessionPartTable, SessionTable } from "./sql.js"

type DatabaseService = Database.Interface["db"]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * The per-session switch that holds the queue while a tool call is unfinished, read from the session
 * metadata under `utilities.queue.strict`. Absent or malformed metadata means on.
 */
export function queueStrict(metadata: Readonly<Record<string, unknown>> | undefined): boolean {
  const utilities = metadata?.utilities
  if (!isRecord(utilities)) return true
  const queue = utilities.queue
  if (!isRecord(queue)) return true
  return typeof queue.strict === "boolean" ? queue.strict : true
}

/**
 * True while the session's queue must stay parked because a tool call has not settled: the strict
 * option is on and a tool part is still running. Steers and controls are not affected — only the
 * queued prompts wait for the turn to really finish.
 */
export const strictQueueHold = Effect.fn("SessionInbox.strictQueueHold")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
) {
  const session = yield* db
    .select({ metadata: SessionTable.metadata })
    .from(SessionTable)
    .where(eq(SessionTable.id, sessionID))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
  if (!queueStrict(session?.metadata ?? undefined)) return false

  const running = yield* db
    .select({ messageID: SessionPartTable.message_id })
    .from(SessionPartTable)
    .where(
      and(
        eq(SessionPartTable.session_id, sessionID),
        eq(SessionPartTable.type, "tool"),
        or(
          eq(sql`json_extract(${SessionPartTable.data}, '$.state.status')`, "pending"),
          eq(sql`json_extract(${SessionPartTable.data}, '$.state.status')`, "running"),
        ),
      ),
    )
    .limit(1)
    .get()
    .pipe(Effect.orDie)
  return running !== undefined
})