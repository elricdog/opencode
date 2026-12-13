import type { ToolCatalogEntry } from "@opencode/client/promise"

export type ToolGroupID =
  | "files"
  | "editing"
  | "shell"
  | "web"
  | "sessions"
  | "workspaces"
  | "media"
  | "planning"
  | "automation"
  | "opencode"
  | "external"

export const TOOL_GROUPS: readonly ToolGroupID[] = [
  "files",
  "editing",
  "shell",
  "web",
  "sessions",
  "workspaces",
  "media",
  "planning",
  "automation",
  "opencode",
  "external",
]

const EXACT: ReadonlyMap<string, ToolGroupID> = new Map([
  ["read", "files"],
  ["glob", "files"],
  ["grep", "files"],
  ["edit", "editing"],
  ["write", "editing"],
  ["patch", "editing"],
  ["shell", "shell"],
  ["cancel", "shell"],
  ["wait", "shell"],
  ["classify", "shell"],
  ["webfetch", "web"],
  ["websearch", "web"],
  ["subagent", "sessions"],
  ["generate_image", "media"],
  ["generate_video", "media"],
  ["todowrite", "planning"],
  ["question", "planning"],
  ["skill", "planning"],
  ["request_secret", "opencode"],
  ["send_email", "opencode"],
])

const PREFIXES: readonly (readonly [string, ToolGroupID])[] = [
  ["opencode_session_", "sessions"],
  ["opencode_worktree_", "workspaces"],
  ["automation_", "automation"],
  ["opencode_", "opencode"],
]

export function toolGroup(name: string): ToolGroupID {
  const exact = EXACT.get(name)

  if (exact) return exact

  for (const [prefix, group] of PREFIXES) {
    if (name.startsWith(prefix)) return group
  }

  return "external"
}

/** One row per permission action: tools sharing an action share its visibility, badge, and toggle. */
export type ToolRow = {
  readonly action: string
  readonly entries: readonly ToolCatalogEntry[]
  readonly group: ToolGroupID
}

export type ToolTree = readonly (readonly [ToolGroupID, readonly ToolRow[]])[]

export function toolTree(entries: readonly ToolCatalogEntry[]): ToolTree {
  const actions = new Map<string, ToolCatalogEntry[]>()

  for (const entry of entries) {
    const members = actions.get(entry.permissionAction) ?? []
    members.push(entry)
    actions.set(entry.permissionAction, members)
  }

  const groups = new Map<ToolGroupID, ToolRow[]>()

  for (const [action, members] of actions) {
    const sorted = members.toSorted((left, right) => left.name.localeCompare(right.name))
    const row: ToolRow = { action, entries: sorted, group: toolGroup(sorted[0]!.name) }
    const list = groups.get(row.group) ?? []
    list.push(row)
    groups.set(row.group, list)
  }

  return TOOL_GROUPS.flatMap((group): ToolTree => {
    const list = groups.get(group)

    if (!list) return []

    return [[group, list.toSorted((left, right) => left.entries[0]!.name.localeCompare(right.entries[0]!.name))] as const]
  })
}