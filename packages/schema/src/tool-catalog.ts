export * as ToolCatalog from "./tool-catalog.js"

import { Schema } from "effect"
import { optional } from "./schema.js"
import { Tool } from "./tool.js"

/** Where a tool's definition sits in the model context: the provider's native tool list, or inside Code Mode. */
export const Placement = Schema.Literals(["direct", "codemode", "pinned"]).annotate({
  identifier: "ToolCatalog.Placement",
})
export type Placement = typeof Placement.Type

/** Whether the tool's permission action is allowed for one of the built-in modes. */
export const Modes = Schema.Struct({
  build: Schema.Boolean,
  plan: Schema.Boolean,
}).annotate({ identifier: "ToolCatalog.Modes" })
export interface Modes extends Schema.Schema.Type<typeof Modes> {}

/** One registered tool as the Settings catalog shows it: its context definition, mode availability, and toggle state. */
export const Entry = Schema.Struct({
  /** The effective name the model calls the tool by, with the namespace flattened. */
  name: Schema.String,
  namespace: Schema.String.pipe(optional),
  description: Schema.String,
  /** The description Code Mode advertises instead of `description`, when the tool overrides it. */
  codemodeDescription: Schema.String.pipe(optional),
  inputSchema: Schema.Json,
  outputSchema: Schema.Json.pipe(optional),
  freeform: Tool.Freeform.pipe(optional),
  /** The permission action that hides and blocks the tool; toggling writes a deny rule for it. */
  permissionAction: Schema.String,
  placement: Placement,
  modes: Modes,
  /** True when a configuration permission rule denies the action, so the toggle shows off. */
  disabled: Schema.Boolean,
}).annotate({ identifier: "ToolCatalog.Entry" })
export interface Entry extends Schema.Schema.Type<typeof Entry> {}