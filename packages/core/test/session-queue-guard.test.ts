import { describe, expect, test } from "bun:test"
import { Database } from "@opencode/core/database/database"
import { AbsolutePath } from "@opencode/core/schema"
import { Project } from "@opencode/core/project"
import { SessionMessage } from "@opencode/core/session/message"
import { SessionQueueGuard } from "@opencode/core/session/queue-guard"
import { SessionSchema } from "@opencode/core/session/schema"
import { SessionPartTable, SessionTable } from "@opencode/core/session/sql"
import type { SessionPartData } from "@opencode/core/session/sql"
import { Effect } from "effect"
import { testEffect } from "./lib/effect"

process.env.OPENCODE_TEST_HOME ??= "/tmp/opencode-queue-guard-test"

describe("queueStrict metadata reader", () => {
  test("absent or malformed metadata means on", () => {
    expect(SessionQueueGuard.queueStrict(undefined)).toBe(true)
    expect(SessionQueueGuard.queueStrict({})).toBe(true)
    expect(SessionQueueGuard.queueStrict({ utilities: "nope" })).toBe(true)
    expect(SessionQueueGuard.queueStrict({ utilities: { queue: 42 } })).toBe(true)
    expect(SessionQueueGuard.queueStrict({ utilities: { queue: { strict: "yes" } } })).toBe(true)
  })

  test("an explicit boolean wins", () => {
    expect(SessionQueueGuard.queueStrict({ utilities: { queue: { strict: false } } })).toBe(false)
    expect(SessionQueueGuard.queueStrict({ utilities: { queue: { strict: true } } })).toBe(true)
  })
})

const it = testEffect(Database.layer())

const sessionID = SessionSchema.ID.make("ses_guard")
const toolPart = (status: string) =>
  ({ type: "tool", name: "bash", state: { status } }) as unknown as SessionMessage.AssistantContentEncoded

const seed = (metadata: Record<string, unknown> | undefined, status?: string) =>
  Effect.gen(function* () {
    const { db } = yield* Database.Service
    // The guard only reads; the fixture skips the project/message FK chain.
    yield* db.run("PRAGMA foreign_keys = OFF")
    yield* db.insert(SessionTable).values({
      id: sessionID,
      project_id: Project.ID.make("pr_guard"),
      slug: "guard",
      directory: AbsolutePath.make("/tmp/guard"),
      version: "1",
      metadata,
    })
    if (status !== undefined)
      yield* db.insert(SessionPartTable).values({
        message_id: SessionMessage.ID.make("msg_guard"),
        session_id: sessionID,
        ordinal: 0,
        type: "tool",
        call_id: "call_guard",
        data: toolPart(status) as SessionPartData,
      })
  })

it.effect("a running tool part holds the queue while strict is on (the default)", () =>
  Effect.gen(function* () {
    yield* seed(undefined, "running")
    const { db } = yield* Database.Service
    expect(yield* SessionQueueGuard.strictQueueHold(db, sessionID)).toBe(true)
  }),
)

it.effect("a pending tool part (awaiting permission) holds the queue too", () =>
  Effect.gen(function* () {
    yield* seed(undefined, "pending")
    const { db } = yield* Database.Service
    expect(yield* SessionQueueGuard.strictQueueHold(db, sessionID)).toBe(true)
  }),
)

it.effect("strict false disables the hold even with a running tool part", () =>
  Effect.gen(function* () {
    yield* seed({ utilities: { queue: { strict: false } } }, "running")
    const { db } = yield* Database.Service
    expect(yield* SessionQueueGuard.strictQueueHold(db, sessionID)).toBe(false)
  }),
)

it.effect("a settled tool part does not hold the queue", () =>
  Effect.gen(function* () {
    yield* seed(undefined, "completed")
    const { db } = yield* Database.Service
    expect(yield* SessionQueueGuard.strictQueueHold(db, sessionID)).toBe(false)
  }),
)

it.effect("no tool parts does not hold the queue", () =>
  Effect.gen(function* () {
    yield* seed(undefined)
    const { db } = yield* Database.Service
    expect(yield* SessionQueueGuard.strictQueueHold(db, sessionID)).toBe(false)
  }),
)