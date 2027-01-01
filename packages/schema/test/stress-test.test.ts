import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { Model } from "../src/model.js"
import { StressTest } from "../src/stress-test.js"

const config = {
  model: Model.Ref.parse("test/model"),
  slots: 2,
  contextTokens: 128,
  cycles: 3,
} satisfies StressTest.Config

describe("StressTest contract", () => {
  test("omits unset optional request parameters when encoding", () => {
    const decode = Schema.decodeUnknownSync(StressTest.Config)
    const encode = Schema.encodeSync(StressTest.Config)
    const value = decode(config)

    expect(value).toEqual(config)
    expect(encode({ ...value, reasoning: undefined, maxOutputTokens: undefined, temperature: undefined })).toEqual(
      config,
    )
  })

  test("rejects values outside the load limits", () => {
    const decode = Schema.decodeUnknownSync(StressTest.Config)
    const invalid = [
      ["slots", 0],
      ["slots", 33],
      ["contextTokens", 0],
      ["contextTokens", 131_073],
      ["cycles", 0],
      ["cycles", 101],
      ["maxOutputTokens", 0],
      ["maxOutputTokens", 32_769],
      ["temperature", -0.1],
      ["temperature", 2.1],
      ["temperature", Number.NaN],
      ["temperature", Number.POSITIVE_INFINITY],
      ["temperature", Number.NEGATIVE_INFINITY],
    ] as const

    for (const [field, value] of invalid) expect(() => decode({ ...config, [field]: value })).toThrow()
  })

  test("round-trips runs without encoding undefined result metrics", () => {
    const run = {
      id: "run_test",
      status: "completed",
      config,
      createdAt: 1,
      finishedAt: 11,
      results: [{ cycle: 1, slot: 1, status: "completed", totalMs: 10, inputTokens: 100, outputTokens: 20 }],
      summary: {
        requests: 1,
        succeeded: 1,
        failed: 0,
        totalMs: 10,
        inputTokens: 100,
        outputTokens: 20,
        reasoningTokens: 0,
      },
    } satisfies StressTest.Run
    const encode = Schema.encodeSync(StressTest.Run)
    const encoded = encode(run)

    expect(encoded.results[0]).not.toHaveProperty("ttftMs")
    expect(encoded.results[0]).not.toHaveProperty("decodeTokensPerSecond")
    expect(Schema.decodeUnknownSync(StressTest.Run)(encoded)).toEqual(run)
    expect(StressTest.Run.ast.annotations?.identifier).toBe("StressTest.Run")
  })
})
