export * as StressTest from "./stress-test.js"

import { Schema } from "effect"
import { optional } from "./schema.js"
import { Model } from "./model.js"

export const Reasoning = Schema.String.annotate({
  identifier: "StressTest.Reasoning",
  description: "Provider reasoning effort, such as none, low, medium or high; unset keeps the model default.",
})
export type Reasoning = typeof Reasoning.Type

export interface Config extends Schema.Schema.Type<typeof Config> {}
export const Config = Schema.Struct({
  model: Model.Ref,
  /** Maximum requests in flight at once. */
  slots: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1)), Schema.check(Schema.isLessThanOrEqualTo(32))),
  /** Approximate number of tokens in the synthetic input prompt. */
  contextTokens: Schema.Int.pipe(
    Schema.check(Schema.isGreaterThanOrEqualTo(1)),
    Schema.check(Schema.isLessThanOrEqualTo(131072)),
  ),
  /** Number of rounds; each round starts `slots` concurrent requests. */
  cycles: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1)), Schema.check(Schema.isLessThanOrEqualTo(100))),
  reasoning: Reasoning.pipe(optional),
  /** Maximum output tokens per request; unset keeps the model default. */
  maxOutputTokens: Schema.Int.pipe(
    Schema.check(Schema.isGreaterThanOrEqualTo(1)),
    Schema.check(Schema.isLessThanOrEqualTo(32768)),
  ).pipe(optional),
  /** Optional sampling temperature; unset keeps the model default. */
  temperature: Schema.Finite.pipe(
    Schema.check(Schema.isGreaterThanOrEqualTo(0)),
    Schema.check(Schema.isLessThanOrEqualTo(2)),
  ).pipe(optional),
}).annotate({ identifier: "StressTest.Config" })

export const Status = Schema.Literals(["running", "completed", "cancelled", "error"])
export type Status = typeof Status.Type

export interface RequestResult extends Schema.Schema.Type<typeof RequestResult> {}
export const RequestResult = Schema.Struct({
  cycle: Schema.Int,
  slot: Schema.Int,
  status: Schema.Literals(["completed", "error"]),
  /** Wall-clock time for this request, in milliseconds. */
  totalMs: Schema.Finite,
  /** Time until the first text or reasoning token, in milliseconds. */
  ttftMs: Schema.Finite.pipe(optional),
  /** Input tokens divided by TTFT seconds; undefined when usage or TTFT is unavailable. */
  prefillTokensPerSecond: Schema.Finite.pipe(optional),
  /** Output tokens divided by the time after TTFT; undefined when usage or TTFT is unavailable. */
  decodeTokensPerSecond: Schema.Finite.pipe(optional),
  inputTokens: Schema.Int.pipe(optional),
  outputTokens: Schema.Int.pipe(optional),
  reasoningTokens: Schema.Int.pipe(optional),
  error: Schema.String.pipe(optional),
}).annotate({ identifier: "StressTest.RequestResult" })

export interface Summary extends Schema.Schema.Type<typeof Summary> {}
export const Summary = Schema.Struct({
  requests: Schema.Int,
  succeeded: Schema.Int,
  failed: Schema.Int,
  /** Wall-clock time for the whole run, in milliseconds. */
  totalMs: Schema.Finite,
  averageTotalMs: Schema.Finite.pipe(optional),
  averageTtftMs: Schema.Finite.pipe(optional),
  averagePrefillTokensPerSecond: Schema.Finite.pipe(optional),
  averageDecodeTokensPerSecond: Schema.Finite.pipe(optional),
  inputTokens: Schema.Int,
  outputTokens: Schema.Int,
  reasoningTokens: Schema.Int,
}).annotate({ identifier: "StressTest.Summary" })

export interface Run extends Schema.Schema.Type<typeof Run> {}
export const Run = Schema.Struct({
  id: Schema.String,
  status: Status,
  config: Config,
  createdAt: Schema.Finite,
  finishedAt: Schema.Finite.pipe(optional),
  error: Schema.String.pipe(optional),
  results: Schema.Array(RequestResult),
  summary: Summary.pipe(optional),
}).annotate({ identifier: "StressTest.Run" })
