import { Option, Schema } from "effect"
import type { SessionInfo } from "@opencode/client/promise"

const StoredQueue = Schema.Struct({
  strict: Schema.optional(Schema.Boolean),
})

const StoredMetadata = Schema.Struct({
  utilities: Schema.optional(Schema.Struct({ queue: Schema.optional(StoredQueue) })),
})

/** The queue strict option, read from the session metadata under `utilities.queue.strict`; absent values mean on. */
export function queueStrict(metadata: SessionInfo["metadata"]): boolean {
  const stored = Schema.decodeUnknownOption(StoredMetadata)(metadata ?? {})
  const strict = Option.getOrUndefined(Option.map(stored, (value) => value.utilities?.queue?.strict))

  return strict ?? true
}

/** The metadata to write back, keeping every other key the session carries. */
export function queueMetadata(metadata: SessionInfo["metadata"], strict: boolean): SessionInfo["metadata"] {
  const base = metadata ?? {}
  const decoded = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json))(base.utilities)
  const utilities = Option.getOrUndefined(decoded) ?? {}
  const queue = Option.getOrUndefined(Schema.decodeUnknownOption(StoredQueue)(utilities.queue)) ?? {}

  return { ...base, utilities: { ...utilities, queue: { ...queue, strict } } }
}