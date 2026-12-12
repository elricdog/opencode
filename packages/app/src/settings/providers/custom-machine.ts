import { Option, Schema } from "effect"
import type { ExperimentalConfigUpdateInput } from "@opencode/client/promise"

export const OPENAI_COMPATIBLE_PACKAGE = "@opencode/ai/providers/openai-compatible"

type ProvidersPatch = NonNullable<ExperimentalConfigUpdateInput["providers"]>

export type ProviderConfig = NonNullable<ProvidersPatch[string]>

type ModelConfig = NonNullable<ProviderConfig["models"]>[string]

export interface ModelDraft {
  key: string
  modelID: string
  name: string
  tools: boolean
  vision: boolean
  temperatureSupported: boolean
  temperature: string
  topP: string
  frequencyPenalty: string
  presencePenalty: string
  reasoningSupported: boolean
  effortLevels: string
  effortDefault: string
  context: string
  output: string
  reasoningField: string
  maxTokensField: string
}

export interface ProviderDraft {
  id: string
  name: string
  baseURL: string
  apiKey: string
  models: ModelDraft[]
  /** The provider record as configured, so fields the form does not own survive an edit. */
  raw: ProviderConfig | undefined
}

export const emptyModel = (): ModelDraft => ({
  key: "",
  modelID: "",
  name: "",
  tools: true,
  vision: false,
  temperatureSupported: false,
  temperature: "",
  topP: "",
  frequencyPenalty: "",
  presencePenalty: "",
  reasoningSupported: false,
  effortLevels: "",
  effortDefault: "",
  context: "",
  output: "",
  reasoningField: "",
  maxTokensField: "",
})

export const emptyProvider = (): ProviderDraft => ({
  id: "",
  name: "",
  baseURL: "",
  apiKey: "",
  models: [],
  raw: undefined,
})

export type FieldErrorCode = "required" | "invalid" | "duplicate"

export type ProviderFieldErrors = Partial<Record<"id" | "name" | "baseURL", FieldErrorCode>>

export type ModelFieldErrors = Partial<Record<"key" | "modelID", FieldErrorCode>>

export interface ModelEditor {
  /** The model key being edited, or null for a new model. */
  key: string | null
  draft: ModelDraft
  errors: ModelFieldErrors
}

export type CustomEditorState =
  | { phase: "closed" }
  | {
      phase: "editing"
      mode: "add" | "edit"
      provider: ProviderDraft
      originalID: string | undefined
      modelEditor: ModelEditor | null
      saving: boolean
      saveAttempt: number | undefined
      providerErrors: ProviderFieldErrors
      saveError: string | undefined
    }

export type CustomEditorEvent =
  | { type: "opened"; mode: "add" | "edit"; provider: ProviderDraft }
  | { type: "closed" }
  | { type: "provider.field"; field: "id" | "name" | "baseURL" | "apiKey"; value: string }
  | { type: "model.opened"; key: string | null }
  | { type: "model.field"; field: keyof ModelDraft; value: string | boolean }
  | { type: "model.cancelled" }
  | { type: "model.committed" }
  | { type: "model.removed"; key: string }
  | { type: "save.requested"; attempt: number }
  | { type: "save.succeeded"; attempt: number }
  | { type: "save.failed"; attempt: number; message: string }

export type CustomEditorEffect =
  | { type: "save.run"; provider: ProviderDraft; originalID: string | undefined; attempt: number }
  | { type: "saved.toast"; name: string }

export const initialCustomEditorState: CustomEditorState = { phase: "closed" }

const identifier = /^[^/#\s]+$/

export function validateProvider(draft: ProviderDraft): ProviderFieldErrors {
  const errors: ProviderFieldErrors = {}
  const id = draft.id.trim()

  if (!id) errors.id = "required"
  else if (!identifier.test(id)) errors.id = "invalid"

  if (!draft.name.trim()) errors.name = "required"
  const baseURL = draft.baseURL.trim()

  if (!baseURL) errors.baseURL = "required"
  else if (!/^https?:\/\//.test(baseURL)) errors.baseURL = "invalid"

  return errors
}

export function validateModel(draft: ModelDraft, takenKeys: readonly string[]): ModelFieldErrors {
  const errors: ModelFieldErrors = {}
  const key = draft.key.trim()

  if (!key) errors.key = "required"
  else if (!identifier.test(key)) errors.key = "invalid"
  else if (takenKeys.includes(key)) errors.key = "duplicate"

  if (!draft.modelID.trim()) errors.modelID = "required"

  return errors
}

export type CustomEditorTransition = {
  readonly state: CustomEditorState
  readonly effects: readonly CustomEditorEffect[]
}

export function transitionCustomEditor(
  state: CustomEditorState,
  event: CustomEditorEvent,
): CustomEditorTransition {
  if (event.type === "opened")
    return {
      state: {
        phase: "editing",
        mode: event.mode,
        provider: event.provider,
        originalID: event.mode === "edit" ? event.provider.id : undefined,
        modelEditor: null,
        saving: false,
        saveAttempt: undefined,
        providerErrors: {},
        saveError: undefined,
      },
      effects: [],
    }

  if (state.phase === "closed") return { state, effects: [] }

  switch (event.type) {
    case "closed":
      return { state: { phase: "closed" }, effects: [] }

    case "provider.field": {
      const errors = { ...state.providerErrors }

      // apiKey has no validation error of its own.
      if (event.field !== "apiKey") delete errors[event.field]

      return {
        state: { ...state, provider: { ...state.provider, [event.field]: event.value }, providerErrors: errors },
        effects: [],
      }
    }

    case "model.opened": {
      if (event.key === null)
        return { state: { ...state, modelEditor: { key: null, draft: emptyModel(), errors: {} } }, effects: [] }
      const model = state.provider.models.find((item) => item.key === event.key)

      if (!model) return { state, effects: [] }

      return { state: { ...state, modelEditor: { key: event.key, draft: { ...model }, errors: {} } }, effects: [] }
    }

    case "model.field": {
      if (!state.modelEditor) return { state, effects: [] }
      const errors = { ...state.modelEditor.errors }

      if (event.field === "key" || event.field === "modelID") delete errors[event.field]

      return {
        state: {
          ...state,
          modelEditor: { ...state.modelEditor, draft: { ...state.modelEditor.draft, [event.field]: event.value }, errors },
        },
        effects: [],
      }
    }

    case "model.cancelled":
      return { state: { ...state, modelEditor: null }, effects: [] }

    case "model.committed": {
      if (!state.modelEditor) return { state, effects: [] }
      const draft = state.modelEditor.draft

      const taken = state.provider.models
        .filter((model) => model.key !== state.modelEditor?.key)
        .map((model) => model.key)

      const errors = validateModel(draft, taken)

      if (Object.keys(errors).length > 0)
        return { state: { ...state, modelEditor: { ...state.modelEditor, errors } }, effects: [] }
      const key = draft.key.trim()

      const models = state.provider.models.some((model) => model.key === state.modelEditor?.key)
        ? state.provider.models.map((model) => (model.key === state.modelEditor?.key ? { ...draft, key } : model))
        : [...state.provider.models, { ...draft, key }]

      return { state: { ...state, provider: { ...state.provider, models }, modelEditor: null }, effects: [] }
    }

    case "model.removed": {
      const modelEditor = state.modelEditor?.key === event.key ? null : state.modelEditor

      return {
        state: {
          ...state,
          provider: { ...state.provider, models: state.provider.models.filter((model) => model.key !== event.key) },
          modelEditor,
        },
        effects: [],
      }
    }

    case "save.requested": {
      const providerErrors = validateProvider(state.provider)

      if (Object.keys(providerErrors).length > 0) return { state: { ...state, providerErrors }, effects: [] }

      if (state.modelEditor) {
        const taken = state.provider.models
          .filter((model) => model.key !== state.modelEditor?.key)
          .map((model) => model.key)

        const modelErrors = validateModel(state.modelEditor.draft, taken)

        if (Object.keys(modelErrors).length > 0)
          return { state: { ...state, modelEditor: { ...state.modelEditor, errors: modelErrors } }, effects: [] }
      }

      return {
        state: { ...state, saving: true, saveAttempt: event.attempt, providerErrors: {}, saveError: undefined },
        effects: [{ type: "save.run", provider: state.provider, originalID: state.originalID, attempt: event.attempt }],
      }
    }

    case "save.succeeded": {
      if (state.saveAttempt !== event.attempt) return { state, effects: [] }

      return {
        state: { phase: "closed" },
        effects: [{ type: "saved.toast", name: state.provider.name.trim() || state.provider.id.trim() }],
      }
    }

    case "save.failed":
      if (state.saveAttempt !== event.attempt) return { state, effects: [] }

      return { state: { ...state, saving: false, saveAttempt: undefined, saveError: event.message }, effects: [] }
  }
}

const text = (value: Schema.Json | null | undefined) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Schema.String)(value)) ?? ""

const numericText = (value: Schema.Json | null | undefined) => {
  const decoded = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.Number)(value))

  return decoded === undefined ? "" : String(decoded)
}

export function providerToDraft(id: string, info: ProviderConfig): ProviderDraft {
  const models = info.models ?? {}

  return {
    id,
    name: info.name ?? id,
    baseURL: text(info.settings?.baseURL),
    apiKey: text(info.settings?.apiKey),
    models: Object.entries(models).map(([key, model]) => modelToDraft(key, model)),
    raw: info,
  }
}

function modelToDraft(key: string, model: ModelConfig): ModelDraft {
  const capabilities = model.capabilities
  const reasoning = capabilities?.reasoning
  const effort = reasoning?.supported === true ? reasoning.effort : undefined

  return {
    key,
    modelID: model.modelID ?? "",
    name: model.name ?? "",
    tools: capabilities?.tools ?? false,
    vision: (capabilities?.input ?? []).includes("image"),
    temperatureSupported: capabilities?.temperature ?? false,
    temperature: numericText(model.settings?.temperature),
    topP: numericText(model.settings?.topP),
    frequencyPenalty: numericText(model.settings?.frequencyPenalty),
    presencePenalty: numericText(model.settings?.presencePenalty),
    reasoningSupported: reasoning?.supported === true,
    effortLevels: effort ? effort.join(", ") : "",
    effortDefault: text(model.settings?.reasoningEffort),
    context: model.limit?.context === undefined ? "" : String(model.limit.context),
    output: model.limit?.output === undefined ? "" : String(model.limit.output),
    reasoningField: model.compatibility?.reasoningField ?? "",
    maxTokensField: model.compatibility?.maxTokensField ?? "",
  }
}

const numeric = (value: string) => {
  const trimmed = value.trim()

  if (!trimmed) return undefined
  const parsed = Number(trimmed)

  return Number.isFinite(parsed) ? parsed : undefined
}

const levels = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)

// The form owns capabilities, compatibility, limit and settings wholesale; unknown top-level model
// fields survive the merge in draftToProvider. Empty values stay undefined so encoding drops them.
function modelToConfig(draft: ModelDraft): ModelConfig {
  const efforts = draft.reasoningSupported ? levels(draft.effortLevels) : []

  const settings = samplingSettings(draft)

  return {
    name: draft.name.trim() || undefined,
    modelID: draft.modelID.trim(),
    capabilities: {
      tools: draft.tools,
      input: draft.vision ? ["text", "image"] : ["text"],
      output: ["text"],
      temperature: draft.temperatureSupported,
      reasoning: draft.reasoningSupported
        ? efforts.length > 0
          ? { supported: true, toggle: true, effort: efforts }
          : { supported: true, toggle: true }
        : undefined,
    },
    compatibility: {
      reasoningField: draft.reasoningField.trim() || undefined,
      // SAFETY: the server decodes the patch against Config.Patch and rejects unknown values.
      maxTokensField: (draft.maxTokensField.trim() || undefined) as
        | "max_completion_tokens"
        | "max_tokens"
        | undefined,
    },
    limit: {
      context: numeric(draft.context),
      output: numeric(draft.output),
    },
    settings,
  }
}

// The settings rest index rejects undefined, so empty sampling values are dropped here.
function samplingSettings(draft: ModelDraft) {
  return Object.fromEntries(
    Object.entries({
      temperature: numeric(draft.temperature),
      topP: numeric(draft.topP),
      frequencyPenalty: numeric(draft.frequencyPenalty),
      presencePenalty: numeric(draft.presencePenalty),
      reasoningEffort: draft.effortDefault.trim() || undefined,
    }).filter((entry): entry is [string, number | string] => entry[1] !== undefined),
  )
}

export function draftToProvider(draft: ProviderDraft): ProviderConfig {
  const raw = draft.raw

  const entries = Object.entries({ ...raw?.settings, baseURL: draft.baseURL.trim() })
  const apiKey = draft.apiKey.trim()

  if (apiKey) entries.push(["apiKey", apiKey])

  const settings = Object.fromEntries(entries)

  const models = Object.fromEntries(
    draft.models.map((model) => {
      const key = model.key.trim()

      return [key, { ...raw?.models?.[key], ...modelToConfig(model) }]
    }),
  )

  return { ...raw, name: draft.name.trim(), package: OPENAI_COMPATIBLE_PACKAGE, settings, models }
}
