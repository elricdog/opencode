/** One permission rule as the config documents and the session carry it. */
export type ToolPermissionRule = { action: string; resource: string; effect: "allow" | "ask" | "deny" }

/**
 * Whether a ruleset denies a tool action, last match winning like the server's fold. Only universal-resource rules
 * gate whole tools, so narrower resources are ignored here.
 */
export function rulesDeny(rules: readonly ToolPermissionRule[] | undefined, action: string) {
  let denied: boolean | undefined

  for (const rule of rules ?? []) {
    if (rule.action !== "*" && rule.action !== action) continue

    if (rule.resource !== "*") continue

    denied = rule.effect === "deny"
  }

  return denied === true
}

/** An MCP server holds its tools for the context while it is connected; non-MCP tools have no server. */
export function mcpAvailable(status: string | undefined) {
  return status === undefined || status === "connected"
}