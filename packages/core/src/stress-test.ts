export * as StressTest from "./stress-test.js"

import { randomUUID } from "node:crypto"
import { ai, AI } from "@opencode/ai/effect"
import { StressTest as Contract } from "@opencode/schema/stress-test"
import { SessionID } from "@opencode/schema/session-id"
import { makeLocationNode } from "@opencode/util/effect/app-node"
import {
  absurd,
  Cause,
  Clock,
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Ref,
  Schema,
  Scope,
  Semaphore,
  Stream,
} from "effect"
import { aiClient } from "./effect/app-node-platform.js"
import { KV } from "./kv.js"
import { LocationLifecycle } from "./location-lifecycle.js"
import { ModelResolver } from "./model-resolver.js"
import type { Resolved } from "./model-resolver.js"

export class NotFoundError extends Schema.TaggedError<NotFoundError>()("StressTest.NotFoundError", {
  id: Schema.String,
  message: Schema.String,
}) {}

export class InvalidError extends Schema.TaggedError<InvalidError>()("StressTest.InvalidError", {
  message: Schema.String,
  field: Schema.optional(Schema.String),
}) {}

export class ModelNotFoundError extends Schema.TaggedError<ModelNotFoundError>()("StressTest.ModelNotFoundError", {
  providerID: Schema.String,
  modelID: Schema.String,
  message: Schema.String,
}) {}

export class UnavailableError extends Schema.TaggedError<UnavailableError>()("StressTest.UnavailableError", {
  message: Schema.String,
  service: Schema.optional(Schema.String),
}) {}

export type StartError = InvalidError | ModelNotFoundError | UnavailableError

export interface Interface {
  readonly start: (config: Contract.Config) => Effect.Effect<Contract.Run, StartError>
  readonly get: (id: string) => Effect.Effect<Contract.Run, NotFoundError>
  readonly cancel: (id: string) => Effect.Effect<void, NotFoundError>
  readonly history: Effect.Effect<readonly Contract.Run[]>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/StressTest") {}

const HISTORY_KEY = "stress-test:history"
const HISTORY_LIMIT = 100
// KV is global across Locations. Keep its read-modify-write history update serialized for every Location in this process.
const historyLock = Semaphore.makeUnsafe(1)
const runJson = Schema.toCodecJson(Contract.Run)
const encodeRun = Schema.encodeSync(runJson)
const decodeRun = Schema.decodeUnknownOption(runJson)

type Active = {
  run: Contract.Run
  fiber?: Fiber.Fiber<unknown, unknown>
  cancelRequested: boolean
}

const average = (values: readonly number[]) =>
  values.length === 0 ? undefined : values.reduce((sum, value) => sum + value, 0) / values.length

const byPosition = (left: Contract.RequestResult, right: Contract.RequestResult) =>
  left.cycle - right.cycle || left.slot - right.slot

const errorMessage = (cause: Cause.Cause<unknown>, fallback: string) =>
  Cause.prettyErrors(cause)
    .map((error) => error.message)
    .join("\n") || fallback

function resolutionError(ref: Contract.Config["model"], error: ModelResolver.Error): StartError {
  if (error._tag === "Integration.Authorization")
    return new UnavailableError({ message: "Stress test credentials are unavailable", service: ref.providerID })

  switch (error._tag) {
    case "SessionRunnerModel.VariantUnavailableError":
      return new InvalidError({ message: error.message, field: "model.variant" })
    case "SessionRunnerModel.ModelInitializationError":
      return new UnavailableError({ message: error.message, service: ref.providerID })
    case "SessionRunnerModel.UnsupportedPackageError":
    case "SessionRunnerModel.ModelConfigurationError":
    case "SessionRunnerModel.UnresolvedProviderVariablesError":
    case "SessionRunnerModel.UnsupportedCompactionError":
      return new InvalidError({ message: error.message, field: "model" })
    default:
      return absurd<never>(error)
  }
}

function summary(run: Contract.Run, startedAt: number, finishedAt: number): Contract.Summary {
  const completed = run.results.filter((result) => result.status === "completed")
  const ttft = completed.flatMap((result) => (result.ttftMs === undefined ? [] : [result.ttftMs]))
  const prefill = completed.flatMap((result) =>
    result.prefillTokensPerSecond === undefined ? [] : [result.prefillTokensPerSecond],
  )
  const decode = completed.flatMap((result) =>
    result.decodeTokensPerSecond === undefined ? [] : [result.decodeTokensPerSecond],
  )
  const averageTotal = average(completed.map((result) => result.totalMs))
  const averageTtft = average(ttft)
  const averagePrefill = average(prefill)
  const averageDecode = average(decode)
  return {
    requests: run.results.length,
    succeeded: completed.length,
    failed: run.results.length - completed.length,
    totalMs: Math.max(0, finishedAt - startedAt),
    ...(averageTotal === undefined ? {} : { averageTotalMs: averageTotal }),
    ...(averageTtft === undefined ? {} : { averageTtftMs: averageTtft }),
    ...(averagePrefill === undefined ? {} : { averagePrefillTokensPerSecond: averagePrefill }),
    ...(averageDecode === undefined ? {} : { averageDecodeTokensPerSecond: averageDecode }),
    inputTokens: completed.reduce((sum, result) => sum + (result.inputTokens ?? 0), 0),
    outputTokens: completed.reduce((sum, result) => sum + (result.outputTokens ?? 0), 0),
    reasoningTokens: completed.reduce((sum, result) => sum + (result.reasoningTokens ?? 0), 0),
  }
}

function syntheticPrompt(tokens: number, context: string) {
  // Tokenizers differ, so the requested context size is deliberately approximate. Keep the complete first sentence
  // so even a tiny context retains a unique prefix that invalidates provider and engine caches.
  const sentence = `Stress test context ${context} for measuring provider prefill and decode throughput. `
  const length = Math.max(sentence.length, tokens * 4)
  return sentence.repeat(Math.max(1, Math.ceil(length / sentence.length))).slice(0, length)
}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const llm = yield* AI.Service
    const resolver = yield* ModelResolver.Service
    const kv = yield* KV.Service
    const lifecycle = yield* LocationLifecycle.Service
    const scope = yield* Effect.scope
    const active = yield* Ref.make(new Map<string, Active>())

    const loadHistory = Effect.gen(function* () {
      const stored = yield* kv.get(HISTORY_KEY, { onInvalid: [] })
      if (!Array.isArray(stored)) return []
      return stored
        .flatMap((value): Contract.Run[] => Option.toArray(decodeRun(value)))
        .sort((left, right) => (right.finishedAt ?? right.createdAt) - (left.finishedAt ?? left.createdAt))
        .slice(0, HISTORY_LIMIT)
    })

    const saveHistory = (run: Contract.Run) =>
      historyLock.withPermits(1)(
        Effect.gen(function* () {
          const previous = yield* loadHistory
          const next = [run, ...previous.filter((item) => item.id !== run.id)].slice(0, HISTORY_LIMIT)
          yield* kv.set(
            HISTORY_KEY,
            next.map((item) => encodeRun(item)),
          )
        }),
      )

    const update = (id: string, change: (run: Contract.Run) => Contract.Run) =>
      Ref.update(active, (runs) => {
        const current = runs.get(id)
        if (!current) return runs
        const next = new Map(runs)
        next.set(id, { ...current, run: change(current.run) })
        return next
      })

    const remove = (id: string) =>
      Ref.update(active, (runs) => {
        if (!runs.has(id)) return runs
        const next = new Map(runs)
        next.delete(id)
        return next
      })

    const record = (id: string, result: Contract.RequestResult) =>
      update(id, (run) => ({
        ...run,
        results: [
          ...run.results.filter((item) => item.cycle !== result.cycle || item.slot !== result.slot),
          result,
        ].sort(byPosition),
      }))

    const request = Effect.fn("StressTest.request")(function* (
      id: string,
      resolved: Resolved,
      config: Contract.Config,
      context: string,
      cycle: number,
      slot: number,
    ) {
      const started = yield* Clock.currentTimeMillis
      const prompt = syntheticPrompt(config.contextTokens, context)
      let firstToken: number | undefined
      let usage:
        | { readonly inputTokens?: number; readonly outputTokens?: number; readonly reasoningTokens?: number }
        | undefined
      yield* ai
        .stream({
          model: resolved.model,
          prompt,
          affinity: context,
          ...(config.reasoning === undefined ? {} : { native: { reasoningEffort: config.reasoning } }),
          ...(config.maxOutputTokens === undefined ? {} : { maxTokens: config.maxOutputTokens }),
          ...(config.temperature === undefined ? {} : { temperature: config.temperature }),
          http: {
            headers: { "x-opencode-session": SessionID.create() },
            ...(resolved.fetch === undefined ? {} : { fetch: resolved.fetch }),
          },
        })
        .pipe(
          Stream.provideService(AI.Service, llm),
          Stream.tap((event) =>
            Effect.gen(function* () {
              if (event.type === "finish") usage = event.usage
              if (firstToken === undefined && (event.type === "text-delta" || event.type === "reasoning-delta"))
                firstToken = yield* Clock.currentTimeMillis
            }),
          ),
          Stream.runDrain,
          Effect.onExit((exit) =>
            Effect.uninterruptible(
              Effect.gen(function* () {
                // An interrupted request has no terminal result. Other requests in the round keep theirs.
                if (Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)) return
                const finished = yield* Clock.currentTimeMillis
                const totalMs = Math.max(0, finished - started)
                const ttftMs = firstToken === undefined ? undefined : Math.max(0, firstToken - started)
                const inputTokens = usage?.inputTokens
                const outputTokens = usage?.outputTokens
                const decodeMs = ttftMs === undefined ? undefined : Math.max(0, totalMs - ttftMs)
                const base = {
                  cycle,
                  slot,
                  totalMs,
                  ...(ttftMs === undefined ? {} : { ttftMs }),
                  ...(inputTokens !== undefined && ttftMs !== undefined && ttftMs > 0
                    ? { prefillTokensPerSecond: (inputTokens * 1000) / ttftMs }
                    : {}),
                  ...(outputTokens !== undefined && outputTokens > 0 && decodeMs !== undefined && decodeMs > 0
                    ? { decodeTokensPerSecond: (outputTokens * 1000) / decodeMs }
                    : {}),
                  ...(inputTokens === undefined ? {} : { inputTokens }),
                  ...(outputTokens === undefined ? {} : { outputTokens }),
                  ...(usage?.reasoningTokens === undefined ? {} : { reasoningTokens: usage.reasoningTokens }),
                }
                const result: Contract.RequestResult = Exit.isSuccess(exit)
                  ? { ...base, status: "completed" }
                  : {
                      ...base,
                      status: "error",
                      error: errorMessage(exit.cause, "Provider request failed"),
                    }
                yield* record(id, result)
              }),
            ),
          ),
          // Provider failures become request results; interruption must continue to the run finalizer.
          Effect.catchCause((cause) => (Cause.hasInterrupts(cause) ? Effect.failCause(cause) : Effect.void)),
        )
    })

    const finalize = (id: string, startedAt: number, exit: Exit.Exit<unknown, unknown>) =>
      Effect.uninterruptible(
        Effect.gen(function* () {
          const current = yield* Ref.get(active)
          const existing = current.get(id)
          if (!existing) return
          const finishedAt = yield* Clock.currentTimeMillis
          const results = [...existing.run.results].sort(byPosition)
          const failed = Exit.isFailure(exit)
          const status: Contract.Status = !failed
            ? results.some((result) => result.status === "error")
              ? "error"
              : "completed"
            : Cause.hasInterrupts(exit.cause)
              ? "cancelled"
              : "error"
          const next: Contract.Run = {
            ...existing.run,
            status,
            finishedAt,
            results,
            summary: summary({ ...existing.run, results }, startedAt, finishedAt),
            ...(status === "error" && failed ? { error: errorMessage(exit.cause, "Stress test failed") } : {}),
          }
          // Publish the terminal state before touching KV. If persistence fails, get() can still return this
          // terminal fallback instead of leaving a finished fiber registered as running forever.
          yield* Ref.update(active, (runs) => {
            if (!runs.has(id)) return runs
            return new Map(runs).set(id, { ...existing, run: next, fiber: undefined })
          })
          const saved = yield* Effect.exit(saveHistory(next))
          if (Exit.isFailure(saved)) {
            yield* Effect.logError("Failed to persist stress test history", { id, cause: saved.cause })
            return
          }
          yield* remove(id)
        }),
      )

    const execute = (
      id: string,
      resolved: Resolved,
      config: Contract.Config,
      startedAt: number,
      runScope: Scope.Closeable,
    ) =>
      Effect.gen(function* () {
        // A run borrows its Location until its terminal result has been finalized. Scope.use releases the
        // borrow after finalization, so the idle sweep cannot evict an active test (or interrupt its cleanup).
        yield* lifecycle.retain
        for (let cycle = 0; cycle < config.cycles; cycle++) {
          yield* Effect.forEach(
            Array.from({ length: config.slots }, (_, slot) => ({ cycle: cycle + 1, slot: slot + 1 })),
            ({ cycle, slot }) =>
              request(id, resolved, config, `${id}:cycle=${cycle}:slot=${slot}`, cycle, slot),
            { concurrency: config.slots, discard: true },
          )
          const current = yield* Ref.get(active)
          const existing = current.get(id)
          if (!existing) return
          if (existing.run.results.some((result) => result.status === "error")) return
        }
      }).pipe(
        Effect.onExit((exit) => finalize(id, startedAt, exit)),
        Scope.use(runScope),
      )

    const start = Effect.fn("StressTest.start")(function* (config: Contract.Config) {
      const resolved = yield* resolver
        .resolve(config.model)
        .pipe(Effect.mapError((error) => resolutionError(config.model, error)))
      if (!resolved)
        return yield* new ModelNotFoundError({
          providerID: config.model.providerID,
          modelID: config.model.id,
          message: `Model not found: ${config.model.providerID}/${config.model.id}`,
        })
      const id = randomUUID()
      const createdAt = yield* Clock.currentTimeMillis
      const run: Contract.Run = { id, status: "running", config, createdAt, results: [] }
      const runScope = yield* Scope.fork(scope)
      yield* Ref.update(active, (runs) => new Map(runs).set(id, { run, cancelRequested: false } satisfies Active))
      // The ID must not be cancellable before execute has installed its terminal-result finalizer.
      const fiber = yield* execute(id, resolved, config, createdAt, runScope).pipe(
        Effect.forkIn(scope, { startImmediately: true }),
        Effect.onError((cause) => remove(id).pipe(Effect.andThen(Scope.close(runScope, Exit.failCause(cause))))),
      )
      yield* Ref.update(active, (runs) => {
        const current = runs.get(id)
        if (!current) return runs
        return new Map(runs).set(id, { ...current, fiber })
      })
      const latest = (yield* Ref.get(active)).get(id)
      if (latest?.cancelRequested) yield* Fiber.interrupt(fiber)
      return run
    })

    const get = Effect.fn("StressTest.get")(function* (id: string) {
      const current = yield* Ref.get(active)
      const item = current.get(id)
      if (item) {
        if (item.run.status === "running") return item.run
        // A terminal entry left by a KV failure is a one-shot fallback; normal finalization removes it after saving.
        yield* remove(id)
        return item.run
      }
      const stored = yield* loadHistory
      const run = stored.find((item) => item.id === id)
      if (!run) return yield* new NotFoundError({ id, message: `Stress test not found: ${id}` })
      return run
    })

    const cancel = Effect.fn("StressTest.cancel")(function* (id: string) {
      const current = yield* Ref.get(active)
      const item = current.get(id)
      if (item?.run.status !== "running") {
        if (item) yield* remove(id)
        if (item) return
        const stored = yield* loadHistory
        if (!stored.some((run) => run.id === id))
          return yield* new NotFoundError({ id, message: `Stress test not found: ${id}` })
        return
      }
      yield* Ref.update(active, (runs) => {
        const latest = runs.get(id)
        if (!latest) return runs
        return new Map(runs).set(id, { ...latest, cancelRequested: true })
      })
      const latest = (yield* Ref.get(active)).get(id)
      if (latest?.fiber) yield* Fiber.interrupt(latest.fiber)
    })

    return Service.of({ start, get, cancel, history: loadHistory })
  }),
)

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [aiClient, ModelResolver.node, KV.node, LocationLifecycle.node],
})
