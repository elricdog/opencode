import type { ExperimentalStressTestRunInput } from "@opencode/client/promise"

export type StressTestForm = {
  providerID: string
  modelID: string
  variant: string
  slots: string
  contextTokens: string
  cycles: string
  reasoning: string
  maxOutputTokens: string
  temperature: string
}

/** `null` means an omitted optional value; `undefined` means an invalid value. */
function integer(value: string, minimum: number, maximum: number): number | null | undefined {
  const input = value.trim()

  if (!input) return null

  if (!/^\d+$/.test(input)) return undefined

  const parsed = Number(input)

  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : undefined
}

function temperature(value: string): number | null | undefined {
  const input = value.trim()

  if (!input) return null

  const parsed = Number(input)

  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 2 ? parsed : undefined
}

/** Converts the form at the wire boundary, including the schema's numeric limits. */
export function stressTestConfig(form: StressTestForm): ExperimentalStressTestRunInput | undefined {
  if (!form.providerID || !form.modelID) return

  const slots = integer(form.slots, 1, 32)
  const contextTokens = integer(form.contextTokens, 1, 131072)
  const cycles = integer(form.cycles, 1, 100)
  const maxOutputTokens = integer(form.maxOutputTokens, 1, 32768)
  const samplingTemperature = temperature(form.temperature)

  if (
    slots === null ||
    slots === undefined ||
    contextTokens === null ||
    contextTokens === undefined ||
    cycles === null ||
    cycles === undefined ||
    maxOutputTokens === undefined ||
    samplingTemperature === undefined
  )
    return

  const reasoning = form.reasoning.trim()
  const variant = form.variant === "default" ? "" : form.variant

  const model = Object.assign(
    { id: form.modelID, providerID: form.providerID },
    variant ? { variant } : {},
  )

  return Object.assign(
    { model, slots, contextTokens, cycles },
    reasoning ? { reasoning } : {},
    maxOutputTokens === null ? {} : { maxOutputTokens },
    samplingTemperature === null ? {} : { temperature: samplingTemperature },
  )
}
