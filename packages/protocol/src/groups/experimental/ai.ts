import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/http-api"
import { Session } from "@opencode/schema/session"
import { InvalidRequestError, ServiceUnavailableError } from "../../errors.js"

const EXPERIMENTAL = "Experimental: may change without compatibility guarantees."

/** One improvement pass the enhanced-prompt utilities can run before a prompt is sent. */
export const AiRefineMode = Schema.Literals(["fix-language", "rephrase-context", "translate-en"])

export type AiRefineMode = typeof AiRefineMode.Type

/** One LLM pass over a prompt; each mode adds its instruction, so several modes refine in a single request. */
export const AiRefineEndpoint = HttpApiEndpoint.post("ai.refine", "/api/experimental/ai/refine", {
  payload: Schema.Struct({
    sessionID: Session.ID,
    modes: Schema.Array(AiRefineMode),
    text: Schema.String,
    /** Session context for `rephrase-context`, as plain text the model reads before the prompt. */
    context: Schema.optional(Schema.String),
    /** The default model from Settings; without one the session's own model serves the pass. */
    model: Schema.optional(Schema.Struct({ providerID: Schema.String, model: Schema.String, variant: Schema.optional(Schema.String) })),
  }),
  success: Schema.Struct({ data: Schema.Struct({ text: Schema.String }) }),
  error: [InvalidRequestError, ServiceUnavailableError],
}).annotateMerge(
  OpenApi.annotations({
    identifier: "experimental.ai.refine",
    summary: "Refine a prompt",
    description: `Run improvement passes over a prompt through the configured default model. ${EXPERIMENTAL}`,
    transform: (operation) => ({ ...operation, tags: ["experimental"] }),
  }),
)