import fs from "node:fs/promises"
import path from "node:path"
import { expect } from "bun:test"
import { StressTest } from "@opencode/core/stress-test"
import { makeLocationNode } from "@opencode/util/effect/app-node"
import { Effect, Layer } from "effect"
import { tmpdir } from "../../core/test/fixture/tmpdir"
import { it } from "../../core/test/lib/effect"
import { ServerFetch } from "../src/fetch"

const stressTest = makeLocationNode({
  service: StressTest.Service,
  layer: Layer.succeed(
    StressTest.Service,
    StressTest.Service.of({
      start: (config) => {
        if (config.model.id === "missing")
          return Effect.fail(
            new StressTest.ModelNotFoundError({
              providerID: config.model.providerID,
              modelID: config.model.id,
              message: `Model not found: ${config.model.providerID}/${config.model.id}`,
            }),
          )
        if (config.model.id === "unavailable")
          return Effect.fail(
            new StressTest.UnavailableError({ message: "credentials unavailable", service: config.model.providerID }),
          )
        return Effect.fail(new StressTest.InvalidError({ message: "invalid config", field: "model" }))
      },
      get: (id) => Effect.fail(new StressTest.NotFoundError({ id, message: `Stress test not found: ${id}` })),
      cancel: (id) => Effect.fail(new StressTest.NotFoundError({ id, message: `Stress test not found: ${id}` })),
      history: Effect.succeed([]),
    }),
  ),
  deps: [],
})

it.live("maps stress test failures to their HTTP resource and availability statuses", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireDisposable(Effect.promise(() => tmpdir("opencode-stress-test-endpoint-")))
    const global = path.join(tmp.path, "global")
    yield* Effect.promise(() => fs.mkdir(global))
    const handler = yield* ServerFetch.make(
      {
        database: { path: ":memory:" },
        config: { directory: global },
        fs: { filewatcher: false },
        models: { fetch: false },
      },
      { overrides: [StressTest.node.replace(stressTest)] },
    )
    const post = (route: string, body: unknown) =>
      Effect.promise(() =>
        handler(
          new Request(`http://opencode.local${route}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        ),
      )
    const payload = (id: string) => ({
      model: { providerID: "test", id },
      slots: 1,
      contextTokens: 1,
      cycles: 1,
    })

    const missing = yield* Effect.promise(() =>
      handler(new Request("http://opencode.local/api/experimental/stress-test/run/missing")),
    )
    expect(missing.status).toBe(404)
    expect(yield* Effect.promise(() => missing.json())).toMatchObject({
      _tag: "StressTestNotFoundError",
      id: "missing",
    })

    const cancel = yield* post("/api/experimental/stress-test/run/missing/cancel", undefined)
    expect(cancel.status).toBe(404)
    expect(yield* Effect.promise(() => cancel.json())).toMatchObject({ _tag: "StressTestNotFoundError" })

    for (const [id, status, tag] of [
      ["missing", 404, "ModelNotFoundError"],
      ["unavailable", 503, "ServiceUnavailableError"],
      ["invalid", 400, "InvalidRequestError"],
    ] as const) {
      const response = yield* post("/api/experimental/stress-test/run", payload(id))
      expect(response.status).toBe(status)
      expect(yield* Effect.promise(() => response.json())).toMatchObject({ _tag: tag })
    }
  }),
)
