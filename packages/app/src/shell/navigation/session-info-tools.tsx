import { For, Show, createEffect, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import type { McpServer, SessionInfo, ToolCatalogEntry } from "@opencode/client/promise"
import { ToolStateRow, type ToolStateChip } from "@opencode/ui/tool-state-row"
import { useLanguage } from "@/runtime/i18n/language"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { globalConfigDocuments } from "@/settings/general/controllers"
import { mcpAvailable, rulesDeny, type ToolPermissionRule } from "@/settings/tools/states"

type ToolsState = {
  status: "loading" | "ready" | "failed"
  entries: ToolCatalogEntry[]
  servers: McpServer[]
  globalRules: readonly ToolPermissionRule[]
}

const mcpLabels = {
  connected: "mcp.status.connected",
  pending: "navigation.session.info.mcp.pending",
  disabled: "mcp.status.disabled",
  failed: "mcp.status.failed",
  needs_auth: "navigation.session.info.mcp.needsAuth",
} as const

/** The Information window's Active tools tab: what a prompt would get, and who blocks what. */
export function SessionInfoTools(props: { server: ServerConnection.Key; session: SessionInfo }) {
  const language = useLanguage()
  const global = useGlobal()

  const [state, setState] = createStore<ToolsState>({ status: "loading", entries: [], servers: [], globalRules: [] })

  createEffect(() => {
    const api = global.serverCtx(props.server)?.sdk.api

    if (!api) return setState({ status: "failed", entries: [], servers: [], globalRules: [] })

    // The session's own location decides which MCP servers hold tools, as the server resolves them per step.
    const location = { directory: props.session.location.directory }

    void Promise.all([api.tool.list({ location }), api.mcp.list({ location }), api.config.get()]).then(
      ([tools, servers, config]) =>
        setState({
          status: "ready",
          entries: tools.data,
          servers: servers.data,
          globalRules: globalConfigDocuments(config).at(-1)?.info.permissions ?? [],
        }),
      () => setState({ status: "failed", entries: [], servers: [], globalRules: [] }),
    )
  })

  const mcpStatus = createMemo(() => new Map(state.servers.map((server) => [server.name, server.status.status])))

  const on = createMemo(() => language.t("tool.state.enabled"))
  const off = createMemo(() => language.t("tool.state.disabled"))

  const level = (value: boolean): ToolStateChip => ({
    label: value ? on() : off(),
    tone: value ? "active" : "blocked",
  })

  const rows = createMemo(() =>
    state.entries.map((entry) => {
      const action = entry.permissionAction
      const settings = !rulesDeny(state.globalRules, action)
      const session = !rulesDeny(props.session.permissions, action)
      const serverStatus = entry.namespace ? mcpStatus().get(entry.namespace) : undefined
      const up = mcpAvailable(serverStatus)
      // The context obeys every config layer, so the union the catalog reports gates it, not the global document alone.
      const effective = !entry.disabled && session && up

      return {
        name: entry.name,
        description: entry.description,
        settings: level(settings),
        mcp: serverStatus === undefined ? { label: "—", tone: "neutral" as const } : { label: language.t(mcpLabels[serverStatus]), tone: up ? ("active" as const) : ("blocked" as const) },
        session: level(session),
        effective: {
          label: effective ? language.t("navigation.session.info.val.active") : language.t("navigation.session.info.val.blocked"),
          tone: effective ? ("active" as const) : ("blocked" as const),
        },
      }
    }),
  )

  const serverRows = createMemo(() =>
    state.servers.map((server) => {
      const up = server.status.status === "connected"

      return {
        name: server.title ?? server.name,
        description: server.description ?? "",
        mcp: { label: language.t(mcpLabels[server.status.status]), tone: up ? ("active" as const) : ("blocked" as const) },
        effective: {
          label: up ? language.t("navigation.session.info.val.active") : language.t("navigation.session.info.val.blocked"),
          tone: up ? ("active" as const) : ("blocked" as const),
        },
      }
    }),
  )

  return (
    <Show
      when={state.status === "ready"}
      fallback={
        <span class="py-4 text-center text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
          {state.status === "loading" ? language.t("common.loading") : language.t("common.requestFailed")}
        </span>
      }
    >
      <div class="flex min-w-0 flex-col gap-0.5 text-[12px] leading-[var(--line-height-compact)]">
        <div class="flex items-center gap-3 px-2 py-1 text-v2-text-text-muted">
          <span class="min-w-0 flex-1">{language.t("navigation.session.info.col.tool")}</span>
          <span class="flex flex-shrink-0 items-center gap-[6px]">
            <span class="tool-state-column-head">{language.t("navigation.session.info.col.settings")}</span>
            <span class="tool-state-column-head">{language.t("navigation.session.info.col.mcp")}</span>
            <span class="tool-state-column-head">{language.t("navigation.session.info.col.session")}</span>
            <span class="tool-state-column-head">{language.t("navigation.session.info.col.effective")}</span>
          </span>
        </div>
        <For each={rows()}>
          {(row) => (
            <ToolStateRow
              name={row.name}
              description={row.description}
              settings={row.settings}
              mcp={row.mcp}
              session={row.session}
              effective={row.effective}
            />
          )}
        </For>
        <For each={serverRows()}>
          {(row) => <ToolStateRow name={row.name} description={row.description} mcp={row.mcp} effective={row.effective} />}
        </For>
      </div>
    </Show>
  )
}