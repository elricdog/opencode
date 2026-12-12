import { describe, expect, test } from "bun:test"
import {
  draftToProvider,
  emptyModel,
  emptyProvider,
  initialCustomEditorState,
  providerToDraft,
  transitionCustomEditor,
  validateModel,
  validateProvider,
  type CustomEditorState,
  type ProviderDraft,
} from "./custom-machine"

const editing = (provider: ProviderDraft): CustomEditorState => ({
  phase: "editing",
  mode: "edit",
  provider,
  originalID: provider.id,
  modelEditor: null,
  saving: false,
  saveAttempt: undefined,
  providerErrors: {},
  saveError: undefined,
})

const sample = (): ProviderDraft => ({
  id: "mine",
  name: "Mine",
  baseURL: "https://example.com/v1",
  apiKey: "",
  models: [{ ...emptyModel(), key: "big", modelID: "big-model" }],
  raw: undefined,
})

describe("custom editor machine", () => {
  test("opens add and edit modes with the right original id", () => {
    const opened = transitionCustomEditor(initialCustomEditorState, {
      type: "opened",
      mode: "add",
      provider: emptyProvider(),
    })

    expect(opened.state.phase).toBe("editing")

    if (opened.state.phase !== "editing") return
    expect(opened.state.originalID).toBeUndefined()

    const edited = transitionCustomEditor(initialCustomEditorState, { type: "opened", mode: "edit", provider: sample() })
    expect(edited.state.phase).toBe("editing")

    if (edited.state.phase !== "editing") return
    expect(edited.state.originalID).toBe("mine")
  })

  test("clears a provider error once the field changes", () => {
    const started = transitionCustomEditor(editing(sample()), { type: "save.requested", attempt: 1 })

    if (started.state.phase !== "editing") return
    expect(started.state.providerErrors.baseURL).toBeUndefined()

    const broken = transitionCustomEditor({ ...started.state, provider: { ...started.state.provider, baseURL: "" } }, {
      type: "save.requested",
      attempt: 2,
    })

    if (broken.state.phase !== "editing") return
    expect(broken.state.providerErrors.baseURL).toBe("required")

    const fixed = transitionCustomEditor(broken.state, {
      type: "provider.field",
      field: "baseURL",
      value: "https://x/v1",
    })

    if (fixed.state.phase !== "editing") return
    expect(fixed.state.providerErrors.baseURL).toBeUndefined()
  })

  test("save runs only for a valid provider and ignores stale results", () => {
    const invalid = transitionCustomEditor(editing({ ...sample(), baseURL: "example.com" }), {
      type: "save.requested",
      attempt: 1,
    })

    expect(invalid.effects).toEqual([])

    if (invalid.state.phase !== "editing") return
    expect(invalid.state.saving).toBe(false)

    const started = transitionCustomEditor(editing(sample()), { type: "save.requested", attempt: 1 })
    expect(started.effects).toHaveLength(1)
    expect(started.effects[0]?.type).toBe("save.run")

    if (started.state.phase !== "editing") return
    expect(started.state.saving).toBe(true)

    const stale = transitionCustomEditor(started.state, { type: "save.succeeded", attempt: 9 })
    expect(stale.state).toBe(started.state)

    const done = transitionCustomEditor(started.state, { type: "save.succeeded", attempt: 1 })
    expect(done.state.phase).toBe("closed")
    expect(done.effects).toEqual([{ type: "saved.toast", name: "Mine" }])
  })

  test("save failure keeps the dialog open with the message", () => {
    const started = transitionCustomEditor(editing(sample()), { type: "save.requested", attempt: 1 })
    const failed = transitionCustomEditor(started.state, { type: "save.failed", attempt: 1, message: "boom" })

    if (failed.state.phase !== "editing") return
    expect(failed.state.saving).toBe(false)
    expect(failed.state.saveError).toBe("boom")
  })

  test("model commit enforces uniqueness and required fields", () => {
    const opened = transitionCustomEditor(editing(sample()), { type: "model.opened", key: null })
    const typed = transitionCustomEditor(opened.state, { type: "model.field", field: "key", value: "big" })
    const committed = transitionCustomEditor(typed.state, { type: "model.committed" })

    if (committed.state.phase !== "editing") return
    expect(committed.state.modelEditor?.errors.key).toBe("duplicate")

    const renamed = transitionCustomEditor(committed.state, { type: "model.field", field: "key", value: "small" })
    const fixed = transitionCustomEditor(renamed.state, { type: "model.field", field: "modelID", value: "small-model" })
    const applied = transitionCustomEditor(fixed.state, { type: "model.committed" })

    if (applied.state.phase !== "editing") return
    expect(applied.state.modelEditor).toBeNull()
    expect(applied.state.provider.models.map((model) => model.key)).toEqual(["big", "small"])
  })

  test("model editing works on a copy and cancel discards it", () => {
    const opened = transitionCustomEditor(editing(sample()), { type: "model.opened", key: "big" })
    const typed = transitionCustomEditor(opened.state, { type: "model.field", field: "modelID", value: "changed" })

    if (typed.state.phase !== "editing") return
    expect(typed.state.provider.models[0]?.modelID).toBe("big-model")

    const cancelled = transitionCustomEditor(typed.state, { type: "model.cancelled" })

    if (cancelled.state.phase !== "editing") return
    expect(cancelled.state.modelEditor).toBeNull()
  })
})

describe("custom provider validation", () => {
  test("provider requires id, name and an http base URL", () => {
    expect(validateProvider(emptyProvider())).toEqual({ id: "required", name: "required", baseURL: "required" })
    expect(validateProvider({ ...emptyProvider(), id: "a/b", name: "n", baseURL: "https://x" })).toEqual({ id: "invalid" })
    expect(validateProvider({ ...emptyProvider(), id: "ok", name: "n", baseURL: "ftp://x" })).toEqual({ baseURL: "invalid" })
    expect(validateProvider({ ...emptyProvider(), id: "ok", name: "n", baseURL: "https://x" })).toEqual({})
  })

  test("model requires a unique key and a model id", () => {
    expect(validateModel(emptyModel(), [])).toEqual({ key: "required", modelID: "required" })
    expect(validateModel({ ...emptyModel(), key: "big", modelID: "m" }, ["big"])).toEqual({ key: "duplicate" })
    expect(validateModel({ ...emptyModel(), key: "big", modelID: "m" }, ["other"])).toEqual({})
  })
})

describe("custom provider conversion", () => {
  test("round-trips a configured provider and keeps fields the form does not own", () => {
    const draft = providerToDraft("mine", {
      name: "Mine",
      package: "@opencode/ai/providers/openai-compatible",
      headers: { "x-test": "1" },
      settings: { baseURL: "https://example.com/v1", apiKey: "sk-1" },
      models: {
        big: {
          name: "Big",
          modelID: "big-model",
          cost: { input: 1, output: 2 },
          capabilities: {
            tools: true,
            input: ["text", "image"],
            output: ["text"],
            temperature: true,
            reasoning: { supported: true, toggle: true, effort: ["low", "high"] },
          },
          compatibility: { reasoningField: "reasoning_content", maxTokensField: "max_tokens" },
          limit: { context: 100000, output: 1000 },
          settings: { temperature: 0.5, topP: 0.9, reasoningEffort: "low" },
        },
      },
    })

    expect(draft.baseURL).toBe("https://example.com/v1")
    expect(draft.apiKey).toBe("sk-1")
    const model = draft.models[0]
    expect(model?.vision).toBe(true)
    expect(model?.effortLevels).toBe("low, high")
    expect(model?.effortDefault).toBe("low")
    expect(model?.context).toBe("100000")

    const back = draftToProvider(draft)
    expect(back.headers).toEqual({ "x-test": "1" })
    expect(back.models?.big?.cost).toEqual({ input: 1, output: 2 })
    expect(back.models?.big?.capabilities).toMatchObject({ temperature: true })
    expect(back.models?.big?.limit).toEqual({ context: 100000, output: 1000 })
    expect(back.models?.big?.settings).toEqual({ temperature: 0.5, topP: 0.9, reasoningEffort: "low" })
  })

  test("clearing a sampling value removes the stale one instead of keeping it", () => {
    const draft = providerToDraft("mine", {
      settings: { baseURL: "https://example.com/v1" },
      models: { big: { modelID: "big", settings: { temperature: 0.5 } } },
    })

    const model = draft.models[0]

    if (!model) return
    model.temperature = ""
    const back = draftToProvider(draft)
    expect(back.models?.big?.settings?.temperature).toBeUndefined()
  })
})
