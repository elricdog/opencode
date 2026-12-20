import { type JSX, Show, splitProps } from "solid-js"
import { Switch } from "../../forms/switch/switch"
import "./tool-state-row.css"

/** One state slot of a row: a short label tinted by its tone. */
export interface ToolStateChip {
  readonly label: string
  /** "active" reads green, "blocked" red, "neutral" the dash, "muted" faint. */
  readonly tone?: "active" | "blocked" | "neutral" | "muted"
}

/**
 * One tools-or-MCP row, shared by every surface that shows or edits a tool state: Settings, the session's Active
 * tools, the Information window and the details popover. The four state slots keep their order and place in every
 * surface, so a row reads the same wherever the reader meets it.
 */
export interface ToolStateRowProps {
  readonly name: string
  readonly description?: string
  /** Whether global Settings enable the tool. */
  readonly settings?: ToolStateChip
  /** Whether the tool's MCP server is really available. */
  readonly mcp?: ToolStateChip
  /** Whether the session enables the tool. */
  readonly session?: ToolStateChip
  /** Whether the tool really reaches the session context. */
  readonly effective?: ToolStateChip
  /** The row's switch, when the surface edits a level; its label names the row. */
  readonly onSwitch?: (checked: boolean) => void
  readonly switchChecked?: boolean
  readonly switchDisabled?: boolean
  readonly switchLabel?: string
  /** Trailing actions, such as an MCP sign-in button. */
  readonly actions?: JSX.Element
  readonly class?: string
}

export function ToolStateRow(props: ToolStateRowProps) {
  const [local] = splitProps(props, [
    "name",
    "description",
    "settings",
    "mcp",
    "session",
    "effective",
    "onSwitch",
    "switchChecked",
    "switchDisabled",
    "switchLabel",
    "actions",
    "class",
  ])

  const chip = (value: ToolStateChip | undefined) => (
    <Show when={value}>
      {(shown) => (
        <span data-slot="tool-state-chip" data-tone={shown().tone ?? "neutral"} title={shown().label}>
          {shown().label}
        </span>
      )}
    </Show>
  )

  return (
    <div data-component="tool-state-row" class={local.class}>
      <div data-slot="tool-state-row-copy">
        <span data-slot="tool-state-row-name" dir="auto">
          {local.name}
        </span>
        <Show when={local.description}>
          <span data-slot="tool-state-row-description" dir="auto" title={local.description}>
            {local.description}
          </span>
        </Show>
      </div>
      <div data-slot="tool-state-row-states">
        {chip(local.settings)}
        {chip(local.mcp)}
        {chip(local.session)}
        {chip(local.effective)}
      </div>
      <Show when={local.onSwitch}>
        <Switch
          checked={local.switchChecked}
          disabled={local.switchDisabled}
          aria-label={local.switchLabel}
          onChange={local.onSwitch}
        />
      </Show>
      <Show when={local.actions}>
        <div data-slot="tool-state-row-actions">{local.actions}</div>
      </Show>
    </div>
  )
}