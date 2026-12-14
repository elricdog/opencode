import { For, Show, createEffect, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import type { McpServer, SessionInfo, ToolCatalogEntry } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"

type ToolsState = {
  status: "loading" | "ready" | "failed"
  entries: ToolCatalogEntry[]
  servers: McpServer[]
}

type Row = {
  name: string
  description: string
  config: string
  session: string
  mcp: string
  effective: string
  blocked: boolean
}

const mcpLabels = {
  connected: "navigation.session.info.mcp.connected",
  pending: "navigation.session.info.mcp.pending",
  disabled: "navigation.session.info.mcp.disabled",
  failed: "navigation.session.info.mcp.failed",
  needs_auth: "navigation.session.info.mcp.needsAuth",
} as const

/** The Information window's Active tools tab: what a prompt would get, and who blocks what. */
export function SessionInfoTools(props: { server: ServerConnection.Key; session: SessionInfo }) {
  const language = useLanguage()
  const global = useGlobal()

  const [state, setState] = createStore<ToolsState>({ status: "loading", entries: [], servers: [] })

  createEffect(() => {
    const api = global.serverCtx(props.server)?.sdk.api

    if (!api) return setState({ status: "failed", entries: [], servers: [] })

    void Promise.all([api.tool.list(), api.mcp.list()]).then(
      ([tools, servers]) => setState({ status: "ready", entries: tools.data, servers: servers.data }),
      () => setState({ status: "failed", entries: [], servers: [] }),
    )
  })

  const denied = createMemo(
    () =>
      new Set(
        (props.session.permissions ?? [])
          .filter((rule) => rule.effect === "deny" && rule.resource === "*")
          .map((rule) => rule.action),
      ),
  )

  const mcpStatus = createMemo(() => new Map(state.servers.map((server) => [server.name, server.status.status])))

  const rows = createMemo((): Row[] => {
    const dash = "—"
    const active = language.t("navigation.session.info.val.active")
    const blocked = language.t("navigation.session.info.val.blocked")

    const toolRows = state.entries.map((entry) => {
      const config = entry.disabled ? language.t("navigation.session.info.val.disabled") : dash
      const session = denied().has(entry.permissionAction) ? language.t("navigation.session.info.val.denied") : dash
      // Only an MCP server's namespace carries its status; any other namespace is not an MCP tool.
      const serverStatus = entry.namespace ? mcpStatus().get(entry.namespace) : undefined
      const mcp = serverStatus ? language.t(mcpLabels[serverStatus]) : dash
      const serverUp = serverStatus === undefined || serverStatus === "connected"
      const rowBlocked = entry.disabled || denied().has(entry.permissionAction) || !serverUp

      return {
        name: entry.name,
        description: entry.description,
        config,
        session,
        mcp,
        effective: rowBlocked ? blocked : active,
        blocked: rowBlocked,
      }
    })

    const serverRows = state.servers.map((server) => {
      const label = language.t(mcpLabels[server.status.status])
      const up = server.status.status === "connected"

      return {
        name: server.title ?? server.name,
        description: server.description ?? "",
        config: dash,
        session: dash,
        mcp: label,
        effective: up ? active : blocked,
        blocked: !up,
      }
    })

    return [...toolRows, ...serverRows]
  })

  return (
    <Show
      when={state.status === "ready"}
      fallback={
        <span class="py-4 text-center text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
          {state.status === "loading" ? language.t("common.loading") : language.t("common.requestFailed")}
        </span>
      }
    >
      <div class="flex flex-col gap-0.5 text-[12px] leading-[var(--line-height-compact)]">
        <div class="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] gap-x-3 px-2 py-1 text-v2-text-text-muted">
          <span>{language.t("navigation.session.info.col.tool")}</span>
          <span>{language.t("navigation.session.info.col.config")}</span>
          <span>{language.t("navigation.session.info.col.session")}</span>
          <span>{language.t("navigation.session.info.col.mcp")}</span>
          <span>{language.t("navigation.session.info.col.effective")}</span>
        </div>
        <For each={rows()}>
          {(row) => (
            <div class="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] gap-x-3 rounded-[4px] px-2 py-1 hover:bg-v2-overlay-simple-overlay-hover">
              <span class="flex min-w-0 flex-col gap-0.5">
                <span dir="auto" class="truncate [font-family:var(--v2-font-family-mono)]">
                  {row.name}
                </span>
                <Show when={row.description}>
                  <span class="text-v2-text-text-faint">{row.description}</span>
                </Show>
              </span>
              <span class="text-v2-text-text-muted">{row.config}</span>
              <span class="text-v2-text-text-muted">{row.session}</span>
              <span class="text-v2-text-text-muted">{row.mcp}</span>
              <span
                class="font-medium"
                classList={{
                  "text-v2-state-fg-success": !row.blocked,
                  "text-v2-state-fg-danger": row.blocked,
                }}
              >
                {row.effective}
              </span>
            </div>
          )}
        </For>
      </div>
    </Show>
  )
}