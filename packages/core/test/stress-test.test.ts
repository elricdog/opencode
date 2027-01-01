import { describe, expect } from "bun:test"
import { ChatCompletions } from "@opencode/ai/apis"
import { AIError, StreamEvent } from "@opencode/ai/effect"
import { TestLLM } from "@opencode/ai/testing"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { Database } from "@opencode/core/database/database"
import { Integration } from "@opencode/core/integration"
import { KV } from "@opencode/core/kv"
import { ID, Info, Ref } from "@opencode/core/model"
import { ModelResolver } from "@opencode/core/model-resolver"
import { LocationLifecycle } from "@opencode/core/location-lifecycle"
import { Provider } from "@opencode/core/provider"
import { StressTest } from "@opencode/core/stress-test"
import { StressTest as Contract } from "@opencode/schema/stress-test"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Clock, Effect, Fiber, Layer, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import { languageModel } from "../../ai/test/lib/model"
import { TestDatabase } from "./lib/database"
import { testEffect } from "./lib/effect"
import { eventually } from "./lib/eventually"

const selected = Info.default(Provider.ID.make("test"), ID.make("model"))
const reference = Ref.make({ providerID: selected.providerID, id: selected.id })
const runtime = languageModel({
  id: selected.id,
  provider: selected.providerID,
  api: ChatCompletions.with({ baseURL: "https://provider.example/v1" }),
})
const resolved = {
  model: runtime,
  ref: reference,
  capabilities: selected.capabilities,
  cost: selected.cost,
  limit: selected.limit,
} satisfies ModelResolver.Resolved
const resolver = Layer.mock(ModelResolver.Service, {
  resolve: () => Effect.succeed(resolved),
})
const lifecycle = Layer.mock(LocationLifecycle.Service, {
  isClosed: () => false,
  isRetained: () => false,
  retain: Effect.acquireRelease(Effect.void, () => Effect.void),
})
const database = AppNodeBuilder.build(LayerNode.group([KV.node, Database.node]), [TestDatabase.replacement])
const dependencies = Layer.mergeAll(TestLLM.layer(), resolver, database, lifecycle)
const it = testEffect(StressTest.layer.pipe(Layer.provideMerge(dependencies)))
const locationsIt = testEffect(dependencies)

const resolutionResolver = Layer.mock(ModelResolver.Service, {
  resolve: (requested) => {
    if (requested?.id === "missing") return Effect.succeed(undefined)
    if (requested?.id === "unauthorized")
      return Effect.fail(new Integration.AuthorizationError({ cause: new Error("credential expired") }))
    return Effect.succeed(resolved)
  },
})
const resolutionIt = testEffect(
  StressTest.layer.pipe(Layer.provideMerge(Layer.mergeAll(TestLLM.layer(), resolutionResolver, database, lifecycle))),
)

const retention = { current: 0 }
const retainingLifecycle = Layer.mock(LocationLifecycle.Service, {
  isClosed: () => false,
  isRetained: () => retention.current > 0,
  retain: Effect.acquireRelease(
    Effect.sync(() => {
      retention.current++
    }),
    () =>
      Effect.sync(() => {
        retention.current--
      }),
  ),
})
const retentionIt = testEffect(
  StressTest.layer.pipe(Layer.provideMerge(Layer.mergeAll(TestLLM.layer(), resolver, database, retainingLifecycle))),
)

const unavailableKV = Layer.mock(KV.Service, {
  get: () => Effect.succeed(undefined),
  set: () => Effect.die("history unavailable"),
  remove: () => Effect.void,
  scan: () => Effect.succeed({ entries: [] }),
})
const failingHistoryIt = testEffect(
  StressTest.layer.pipe(Layer.provideMerge(Layer.mergeAll(TestLLM.layer(), resolver, lifecycle, unavailableKV))),
)

const config = (overrides: Partial<Contract.Config> = {}): Contract.Config => ({
  model: reference,
  slots: 2,
  contextTokens: 32,
  cycles: 1,
  ...overrides,
})

const requested = (id: string) => Ref.make({ providerID: selected.providerID, id: ID.make(id) })

const complete = (inputTokens = 100, outputTokens = 20, reasoningTokens = 5) =>
  TestLLM.complete(
    { reason: "stop", usage: { inputTokens, outputTokens, reasoningTokens } },
    StreamEvent.textDelta({ id: "text", text: "ok" }),
  )

const encodeRun = Schema.encodeSync(Schema.toCodecJson(Contract.Run))

const finished = (stress: StressTest.Interface, id: string) =>
  eventually(stress.get(id), (run) => run.status !== "running")

describe("StressTest", () => {
  resolutionIt.effect("distinguishes missing models and unavailable credentials", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const missing = yield* Effect.flip(stress.start(config({ model: requested("missing"), slots: 1 })))

      expect(missing._tag).toBe("StressTest.ModelNotFoundError")
      expect(missing).toMatchObject({ providerID: "test", modelID: "missing" })

      const unauthorized = yield* Effect.flip(stress.start(config({ model: requested("unauthorized"), slots: 1 })))

      expect(unauthorized._tag).toBe("StressTest.UnavailableError")
      expect(unauthorized).toMatchObject({ service: "test" })
    }),
  )

  retentionIt.effect("retains the Location until the terminal result is finalized", () =>
    Effect.gen(function* () {
      retention.current = 0
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      const gate = yield* llm.gate()
      yield* llm.always(TestLLM.text("ok", "ok"))
      const run = yield* stress.start(config({ slots: 1 }))
      yield* llm.wait(1)

      expect(retention.current).toBe(1)

      yield* gate.release
      const result = yield* finished(stress, run.id)
      yield* eventually(
        Effect.sync(() => retention.current),
        (current) => current === 0,
      )

      expect(result.status).toBe("completed")
      expect(retention.current).toBe(0)
    }),
  )

  failingHistoryIt.effect("returns a terminal result when history persistence fails", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      yield* llm.always(TestLLM.text("ok", "ok"))
      const run = yield* stress.start(config({ slots: 1 }))
      const result = yield* finished(stress, run.id)

      expect(result.status).toBe("completed")
      expect(result.finishedAt).toBeDefined()
    }),
  )

  it.effect("calculates metrics from provider usage and the Effect clock", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      yield* llm.always(
        Stream.fromIterable(complete()).pipe(
          Stream.mapEffect((event) => Effect.sleep("100 millis").pipe(Effect.as(event))),
        ),
      )
      const run = yield* stress.start(config({ slots: 1 }))
      yield* llm.wait(1)
      yield* Effect.yieldNow
      yield* TestClock.adjust("200 millis")
      const result = yield* finished(stress, run.id)

      expect(result.status).toBe("completed")
      expect(result.results).toHaveLength(1)
      expect(result.results[0]).toMatchObject({
        cycle: 1,
        slot: 1,
        status: "completed",
        totalMs: 200,
        ttftMs: 100,
        prefillTokensPerSecond: 1_000,
        decodeTokensPerSecond: 200,
        inputTokens: 100,
        outputTokens: 20,
        reasoningTokens: 5,
      })
      expect(result.summary).toMatchObject({
        requests: 1,
        succeeded: 1,
        failed: 0,
        totalMs: 200,
        averageTotalMs: 200,
        averageTtftMs: 100,
        averagePrefillTokensPerSecond: 1_000,
        averageDecodeTokensPerSecond: 200,
        inputTokens: 100,
        outputTokens: 20,
        reasoningTokens: 5,
      })
    }),
  )

  it.effect("runs each round with the requested number of concurrent slots", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      const gate = yield* llm.gate()
      yield* llm.always(TestLLM.text("ok", "ok"))
      const run = yield* stress.start(config({ slots: 2, cycles: 2 }))

      // Both requests must arrive before either is released; a sequential runner cannot satisfy this wait.
      yield* llm.wait(2)
      expect(yield* llm.requests()).toHaveLength(2)
      yield* gate.release
      const result = yield* finished(stress, run.id)

      expect(result.status).toBe("completed")
      expect(result.results.map((item) => [item.cycle, item.slot])).toEqual([
        [1, 1],
        [1, 2],
        [2, 1],
        [2, 2],
      ])
      expect(yield* llm.requests()).toHaveLength(4)
      expect(result.summary).toMatchObject({ requests: 4, succeeded: 4, failed: 0 })
    }),
  )

  it.effect("uses a distinct context and cache affinity for every slot and cycle", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      yield* llm.always(TestLLM.text("ok", "ok"))
      const run = yield* stress.start(config({ slots: 2, cycles: 2, contextTokens: 1 }))
      yield* finished(stress, run.id)

      const requests = yield* llm.requests()
      const expected = [
        `${run.id}:cycle=1:slot=1`,
        `${run.id}:cycle=1:slot=2`,
        `${run.id}:cycle=2:slot=1`,
        `${run.id}:cycle=2:slot=2`,
      ]

      expect(requests.map((request) => request.affinity)).toEqual(expect.arrayContaining(expected))
      expect(new Set(requests.map((request) => request.affinity)).size).toBe(4)
      expect(new Set(requests.map((request) => JSON.stringify(request.messages))).size).toBe(4)

      for (const affinity of expected) {
        const request = requests.find((item) => item.affinity === affinity)
        expect(request).toBeDefined()
        expect(JSON.stringify(request?.messages)).toContain(affinity)
      }
    }),
  )

  it.effect("retains completed requests when cancellation interrupts a round", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      let count = 0
      yield* llm.serve(() => {
        count++
        return count === 1 ? TestLLM.text("done", "done") : TestLLM.hangAfter()
      })
      const run = yield* stress.start(config({ slots: 2, cycles: 3 }))
      yield* llm.wait(2)
      const partial = yield* eventually(stress.get(run.id), (current) => current.results.length === 1)
      expect(partial.results[0]?.status).toBe("completed")

      yield* stress.cancel(run.id)
      const result = yield* finished(stress, run.id)

      expect(result.status).toBe("cancelled")
      expect(result.results).toHaveLength(1)
      expect(result.results[0]?.cycle).toBe(1)
      expect(result.summary).toMatchObject({ requests: 1, succeeded: 1, failed: 0 })
      expect(yield* llm.requests()).toHaveLength(2)
      expect((yield* stress.history).some((item) => item.id === run.id)).toBe(true)
    }),
  )

  it.effect("cancels immediately without losing the run registration", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      const gate = yield* llm.gate()
      yield* llm.always(TestLLM.text("ok", "ok"))
      const run = yield* stress.start(config({ slots: 1 }))

      yield* stress.cancel(run.id)
      const result = yield* finished(stress, run.id)
      yield* gate.release

      expect(result.status).toBe("cancelled")
      expect(result.results).toHaveLength(0)
      expect((yield* stress.history).some((item) => item.id === run.id)).toBe(true)
    }),
  )

  it.effect("records provider errors without interrupting sibling requests", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      let count = 0
      yield* llm.serve(() => {
        count++
        return count === 1
          ? TestLLM.text("done", "done")
          : TestLLM.failAfter(
              new AIError({
                reason: new AIError.Provider({ problem: "internal", message: "provider exploded" }),
              }),
            )
      })
      const run = yield* stress.start(config({ slots: 2, cycles: 3 }))
      const result = yield* finished(stress, run.id)

      expect(result.status).toBe("error")
      expect(result.results).toHaveLength(2)
      expect(result.results.filter((item) => item.status === "completed")).toHaveLength(1)
      expect(result.results.find((item) => item.status === "error")?.error).toContain("provider exploded")
      expect(result.summary).toMatchObject({ requests: 2, succeeded: 1, failed: 1 })
      expect(yield* llm.requests()).toHaveLength(2)
    }),
  )

  it.effect("keeps only the newest 100 terminal runs", () =>
    Effect.gen(function* () {
      const stress = yield* StressTest.Service
      const llm = yield* TestLLM.Test
      const kv = yield* KV.Service
      const now = yield* Clock.currentTimeMillis
      const previous = Array.from({ length: 100 }, (_, index) => {
        const createdAt = now - 1_000 + index
        return {
          id: `old-${index}`,
          status: "completed",
          config: config({ slots: 1 }),
          createdAt,
          finishedAt: createdAt + 1,
          results: [],
          summary: {
            requests: 0,
            succeeded: 0,
            failed: 0,
            totalMs: 1,
            inputTokens: 0,
            outputTokens: 0,
            reasoningTokens: 0,
          },
        } satisfies Contract.Run
      })
      yield* kv.set(
        "stress-test:history",
        previous.map((run) => encodeRun(run)),
      )
      yield* llm.always(TestLLM.text("ok", "ok"))
      const run = yield* stress.start(config({ slots: 1 }))
      yield* finished(stress, run.id)
      const history = yield* stress.history

      expect(history).toHaveLength(100)
      expect(history[0]?.id).toBe(run.id)
      expect(history.some((item) => item.id === "old-0")).toBe(false)
      expect(history.some((item) => item.id === "old-99")).toBe(true)
    }),
  )

  locationsIt.effect("shares terminal history between Location service instances", () =>
    Effect.gen(function* () {
      const llm = yield* TestLLM.Test
      yield* llm.always(TestLLM.text("ok", "ok"))
      const run = yield* Effect.gen(function* () {
        const stress = yield* StressTest.Service
        const started = yield* stress.start(config({ slots: 1 }))
        yield* llm.wait(1)
        return yield* finished(stress, started.id)
      }).pipe(Effect.provide(StressTest.layer))
      const history = yield* Effect.gen(function* () {
        const stress = yield* StressTest.Service
        return yield* stress.history
      }).pipe(Effect.provide(StressTest.layer))

      expect(run.status).toBe("completed")
      expect(history.map((item) => item.id)).toContain(run.id)
    }),
  )

  locationsIt.effect("does not lose concurrent history updates between Locations", () =>
    Effect.gen(function* () {
      const llm = yield* TestLLM.Test
      const gate = yield* llm.gate()
      const locationLayer = Layer.fresh(StressTest.layer)
      yield* llm.always(TestLLM.text("ok", "ok"))
      const runInLocation = Effect.gen(function* () {
        const stress = yield* StressTest.Service
        const started = yield* stress.start(config({ slots: 1 }))
        return yield* finished(stress, started.id)
      }).pipe(Effect.provide(locationLayer))
      const first = yield* runInLocation.pipe(Effect.forkChild({ startImmediately: true }))
      const second = yield* runInLocation.pipe(Effect.forkChild({ startImmediately: true }))
      yield* llm.wait(2)
      yield* gate.release
      const firstRun = yield* Fiber.join(first)
      const secondRun = yield* Fiber.join(second)
      const history = yield* Effect.gen(function* () {
        const stress = yield* StressTest.Service
        return yield* stress.history
      }).pipe(Effect.provide(locationLayer))

      expect(firstRun.status).toBe("completed")
      expect(secondRun.status).toBe("completed")
      expect(history.map((item) => item.id)).toEqual(expect.arrayContaining([firstRun.id, secondRun.id]))
    }),
  )
})
