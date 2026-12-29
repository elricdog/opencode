import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"
import { DEFAULT_STRESS_TEST_FORM, StressTestFormSchema } from "./persistence"

const decode = Schema.decodeUnknownSync(
  Persistence.withInitial(StressTestFormSchema, DEFAULT_STRESS_TEST_FORM),
)

describe("stress test form persistence", () => {
  test("restores saved values and fills missing defaults", () => {
    expect(decode({ providerID: "saved", slots: "8", temperature: "0.5" })).toEqual({
      ...DEFAULT_STRESS_TEST_FORM,
      providerID: "saved",
      slots: "8",
      temperature: "0.5",
    })
  })

  test("recovers invalid stored fields independently", () => {
    expect(decode({ ...DEFAULT_STRESS_TEST_FORM, slots: 8, cycles: "3" })).toEqual({
      ...DEFAULT_STRESS_TEST_FORM,
      cycles: "3",
    })
  })
})
