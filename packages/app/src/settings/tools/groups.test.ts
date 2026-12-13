import type { ToolCatalogEntry } from "@opencode/client/promise"
import { describe, expect, test } from "bun:test"
import { toolGroup, toolTree } from "./groups"

const entry = (name: string, permissionAction = name): ToolCatalogEntry => ({
  name,
  description: `${name} description`,
  inputSchema: {},
  permissionAction,
  placement: "codemode",
  modes: { build: true, plan: true },
  disabled: false,
})

describe("toolGroup", () => {
  test.each([
    ["read", "files"],
    ["glob", "files"],
    ["grep", "files"],
    ["edit", "editing"],
    ["write", "editing"],
    ["patch", "editing"],
    ["shell", "shell"],
    ["webfetch", "web"],
    ["websearch", "web"],
    ["subagent", "sessions"],
    ["opencode_session_search", "sessions"],
    ["opencode_worktree_list", "workspaces"],
    ["automation_create", "automation"],
    ["opencode_models", "opencode"],
    ["generate_image", "media"],
    ["todowrite", "planning"],
    ["github_create_issue", "external"],
  ] as const)("toolGroup(%s) -> %s", (name, expected) => {
    expect(toolGroup(name)).toBe(expected)
  })
})

describe("toolTree", () => {
  test("one row per permission action, members sorted by name", () => {
    const tree = toolTree([entry("write", "edit"), entry("patch", "edit"), entry("edit", "edit")])

    expect(tree).toHaveLength(1)
    const [group, rows] = tree[0]!
    expect(group).toBe("editing")
    expect(rows).toHaveLength(1)
    expect(rows[0]!.action).toBe("edit")
    expect(rows[0]!.entries.map((item) => item.name)).toEqual(["edit", "patch", "write"])
  })

  test("groups follow TOOL_GROUPS order and unknown tools land in external", () => {
    const tree = toolTree([entry("webfetch"), entry("read"), entry("github_create_issue")])

    expect(tree.map(([group]) => group)).toEqual(["files", "web", "external"])
  })
})