import { Schema } from "effect"
import { Persistence } from "@/runtime/persistence/schema"

import type { StressTestForm } from "./config"

export const DEFAULT_STRESS_TEST_FORM: StressTestForm = {
  providerID: "",
  modelID: "",
  variant: "default",
  slots: "4",
  contextTokens: "1024",
  cycles: "1",
  reasoning: "",
  maxOutputTokens: "",
  temperature: "",
}

export const StressTestFormSchema = Persistence.struct({
  providerID: Schema.String,
  modelID: Schema.String,
  variant: Schema.String,
  slots: Schema.String,
  contextTokens: Schema.String,
  cycles: Schema.String,
  reasoning: Schema.String,
  maxOutputTokens: Schema.String,
  temperature: Schema.String,
})
