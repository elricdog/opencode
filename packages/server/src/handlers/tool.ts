import { Agent } from "@opencode/core/agent"
import { Config } from "@opencode/core/config"
import { PermissionPolicy } from "@opencode/core/permission/policy"
import { Tool } from "@opencode/core/tool"
import { definition } from "@opencode/core/tool/runtime"
import { ToolCatalog } from "@opencode/schema/tool-catalog"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../api"
import { response } from "../location"

export const ToolHandler = HttpApiBuilder.group(Api, "server.tool", (handlers) =>
  handlers.handle(
    "tool.list",
    Effect.fnUntraced(function* () {
      const tool = yield* Tool.Service
      const agent = yield* Agent.Service
      const config = yield* Config.Service
      const tools = yield* tool.list()
      const agents = yield* agent.list()
      const entries = yield* config.entries()
      // The two built-in modes whose rulesets decide the badges; "plan" is the Plan plugin's agent id.
      const build = PermissionPolicy.fromRules(agents.find((item) => item.id === Agent.defaultID)?.permissions ?? [])
      const plan = PermissionPolicy.fromRules(agents.find((item) => item.id === "plan")?.permissions ?? [])
      const configured = PermissionPolicy.fromRules(
        entries.flatMap((entry) => (entry.type === "document" ? entry.info.permissions ?? [] : [])),
      )
      return yield* response(Effect.succeed(tools.map((item) => catalogEntry(item, build, plan, configured))))
    }),
  ),
)

function catalogEntry(
  tool: Tool.Info & { readonly id: string },
  build: PermissionPolicy.Policy,
  plan: PermissionPolicy.Policy,
  configured: PermissionPolicy.Policy,
): ToolCatalog.Entry {
  // The registry filters visibility by the registration's permission action, defaulting to the effective name.
  const action = tool.options?.permission ?? tool.id
  const direct = definition(tool)
  const codemode = typeof tool.options?.codemode === "object" ? tool.options.codemode : undefined
  return {
    name: tool.id,
    ...(tool.options?.namespace === undefined ? {} : { namespace: tool.options.namespace }),
    description: direct.description,
    ...(codemode?.description === undefined ? {} : { codemodeDescription: codemode.description }),
    // The registry converts every input/output schema to JSON at registration, so the derived definitions are
    // JSON-serializable by construction; the ai package types them as JsonSchema, which is wider than Schema.Json.
    inputSchema: direct.inputSchema as ToolCatalog.Entry["inputSchema"],
    ...(direct.outputSchema === undefined
      ? {}
      : { outputSchema: direct.outputSchema as ToolCatalog.Entry["outputSchema"] }),
    ...(tool.freeform === undefined ? {} : { freeform: tool.freeform }),
    permissionAction: action,
    placement: tool.options?.codemode === false ? "direct" : codemode?.pinned === true ? "pinned" : "codemode",
    // A mode offers the tool when no resource of its action is denied; the Plan agent's narrow plan-directory
    // allow keeps `edit` reachable there, so only hasDeny marks the practical build-only badge.
    modes: {
      build: !PermissionPolicy.hasDeny(build, action),
      plan: !PermissionPolicy.hasDeny(plan, action),
    },
    disabled: PermissionPolicy.isActionDenied(configured, action),
  }
}