import type { Accessor } from "solid-js"
import { Option, Predicate, Schema } from "effect"
import { Model } from "@opencode/schema/model"
import { formatSessionTranscript } from "@opencode/session-ui/export/transcript"
import type { SessionInfo } from "@opencode/client/promise"
import type { ServerApi } from "@/runtime/server/api"

type RefineModel = { providerID: string; model: string; variant?: string }

type RefinePayload = { sessionID: string; mode: RefineMode; text: string; context?: string; model?: RefineModel }

/** The config default model arrives as a short `provider/model` string or as an explicit object. */
function toModel(value: string | { providerID: string; model: string; variant?: string }): RefineModel {
  const ref = Predicate.isString(value) ? Model.Ref.parse(value) : { providerID: value.providerID, id: value.model, variant: value.variant }
  const model: RefineModel = { providerID: ref.providerID, model: ref.id }

  if (ref.variant !== undefined) model.variant = ref.variant

  return model
}

export type RefineMode = "fix-language" | "rephrase-context" | "translate-en"

export type RefineSettings = {
  enabled: boolean
  modes: Record<RefineMode, boolean>
}

const StoredModes = Schema.Struct({
  "fix-language": Schema.optional(Schema.Boolean),
  "rephrase-context": Schema.optional(Schema.Boolean),
  "translate-en": Schema.optional(Schema.Boolean),
})

const StoredRefine = Schema.Struct({
  enabled: Schema.optional(Schema.Boolean),
  modes: Schema.optional(StoredModes),
})

const StoredMetadata = Schema.Struct({
  utilities: Schema.optional(Schema.Struct({ refine: Schema.optional(StoredRefine) })),
})

const MODES: readonly RefineMode[] = ["fix-language", "rephrase-context", "translate-en"]

const DEFAULT_MODES: Record<RefineMode, boolean> = { "fix-language": true, "rephrase-context": true, "translate-en": true }

/** The enhanced-prompt settings, read from the session metadata under `utilities.refine`; all modes on by default. */
export function refineSettings(metadata: SessionInfo["metadata"]): RefineSettings {
  const stored = Schema.decodeUnknownOption(StoredMetadata)(metadata ?? {})
  const refine = Option.getOrUndefined(Option.map(stored, (value) => value.utilities?.refine))

  return {
    enabled: refine?.enabled ?? true,
    modes: {
      "fix-language": refine?.modes?.["fix-language"] ?? DEFAULT_MODES["fix-language"],
      "rephrase-context": refine?.modes?.["rephrase-context"] ?? DEFAULT_MODES["rephrase-context"],
      "translate-en": refine?.modes?.["translate-en"] ?? DEFAULT_MODES["translate-en"],
    },
  }
}

/** The metadata to write back, keeping every other key the session carries. */
export function refineMetadata(metadata: SessionInfo["metadata"], next: RefineSettings) {
  const base = metadata ?? {}
  const decoded = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json))(base.utilities)
  const utilities = Option.getOrUndefined(decoded) ?? {}

  return { ...base, utilities: { ...utilities, refine: next } }
}

/**
 * Runs the active enhanced-prompt passes over the composer text before the send: one LLM pass per active mode, in
 * order. A failing pass reports and sends the text as it stands; the send never waits on a failure it cannot fix.
 */
export function createRefineSubmit(props: {
  sessionID: Accessor<string | undefined>
  api: ServerApi
  settings: Accessor<RefineSettings>
  getText: () => string
  setText: (text: string) => void
  onFailed: (message: string) => void
}) {
  // The context pass reads the recent transcript, formatted the same way an export formats it.
  const context = async (sessionID: string) => {
    const [info, page] = await Promise.all([
      props.api.session.get({ sessionID }),
      props.api.message.list({ sessionID, limit: 8, order: "desc" }),
    ])

    return formatSessionTranscript(info, [...page.data].reverse())
  }

  // Entries run lowest to highest priority; the effective default model is the last document that sets one.
  const defaultModel = async (): Promise<RefineModel | undefined> => {
    const entries = await props.api.config.get()

    const models = entries
      .flatMap((entry) => (entry.type === "document" ? [entry.info.model] : []))
      .filter((model) => model !== undefined)
      .map(toModel)

    return models.at(-1)
  }

  return {
    async submit(run: () => void) {
      const sessionID = props.sessionID()
      const settings = props.settings()
      const text = props.getText()
      const modes = MODES.filter((mode) => settings.modes[mode])

      if (!sessionID || !settings.enabled || text.trim() === "" || modes.length === 0) return run()

      try {
        const [contextText, model] = await Promise.all([
          modes.includes("rephrase-context") ? context(sessionID) : Promise.resolve(undefined),
          defaultModel(),
        ])

        let current = text

        for (const mode of modes) {
          const payload: RefinePayload = {
            sessionID,
            mode,
            text: current,
          }

          if (contextText !== undefined) payload.context = contextText

          if (model !== undefined) payload.model = model

          current = (await props.api.experimental.ai.refine(payload)).text
        }

        props.setText(current)
      } catch (cause) {
        props.onFailed(cause instanceof Error ? cause.message : String(cause))
      }

      run()
    },
  }
}