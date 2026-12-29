import { describe, expect, test } from "bun:test"
import { stressTestConfig, type StressTestForm } from "./config"

const form: StressTestForm = {
  providerID: "provider",
  modelID: "model",
  variant: "high",
  slots: "4",
  contextTokens: "1024",
  cycles: "2",
  reasoning: "low",
  maxOutputTokens: "2048",
  temperature: "0",
}

describe("stress test form config", () => {
  test("maps the selected model and parameters to the wire input", () => {
    expect(stressTestConfig(form)).toEqual({
      model: { id: "model", providerID: "provider", variant: "high" },
      slots: 4,
      contextTokens: 1024,
      cycles: 2,
      reasoning: "low",
      maxOutputTokens: 2048,
      temperature: 0,
    })
  })

  test("omits blank optional values and rejects values outside the contract", () => {
    const optional = { ...form, variant: "default", reasoning: "", maxOutputTokens: "", temperature: "" }
    const converted = stressTestConfig(optional)

    expect(converted).toEqual({
      model: { id: "model", providerID: "provider" },
      slots: 4,
      contextTokens: 1024,
      cycles: 2,
    })

    for (const patch of [
      { slots: "0" },
      { contextTokens: "131073" },
      { cycles: "101" },
      { maxOutputTokens: "0" },
      { temperature: "2.1" },
      { slots: "1.5" },
    ])
      expect(stressTestConfig({ ...form, ...patch })).toBeUndefined()
  })
})
