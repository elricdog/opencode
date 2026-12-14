import { Button } from "@opencode/ui/button"
import { Collapsible } from "@opencode/ui/collapsible"
import { useDialog } from "@opencode/ui/context/dialog"
import { Loader } from "@opencode/ui/loader"
import { ToolStateRow } from "@opencode/ui/tool-state-row"
import { Component, For, Show, createMemo, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { showToast } from "@/shell/notifications/toast"
import { createExtensionLoad, ExtensionLoadFailed } from "@/settings/extension-load"
import { globalConfigDocuments } from "@/settings/general/controllers"
import { SettingsList } from "@/settings/list"
import { DialogToolDetails } from "./detail-dialog"
import { TOOL_GROUPS, toolTree, type ToolGroupID, type ToolRow } from "./groups"
import { rulesDeny, type ToolPermissionRule } from "./states"
import "@/settings/settings.css"

const groupLabels: Record<ToolGroupID, string> = {
  files: "settings.tools.group.files",
  editing: "settings.tools.group.editing",
  shell: "settings.tools.group.shell",
  web: "settings.tools.group.web",
  sessions: "settings.tools.group.sessions",
  workspaces: "settings.tools.group.workspaces",
  media: "settings.tools.group.media",
  planning: "settings.tools.group.planning",
  automation: "settings.tools.group.automation",
  opencode: "settings.tools.group.opencode",
  external: "settings.tools.group.external",
}

const mcpStatusLabels = {
  connected: "mcp.status.connected",
  pending: "navigation.session.info.mcp.pending",
  disabled: "mcp.status.disabled",
  failed: "mcp.status.failed",
  needs_auth: "navigation.session.info.mcp.needsAuth",
} as const

export const SettingsTools: Component = () => {
  const language = useLanguage()
  const dialog = useDialog()
  const serverSdk = useServerSDK()

  const load = createExtensionLoad({
    key: () => serverSdk.scope,
    task: async (_, signal) => {
      const [tools, servers, config] = await Promise.all([
        serverSdk.api.tool.list(undefined, { signal }),
        serverSdk.api.mcp.list(undefined, { signal }),
        serverSdk.api.config.get(),
      ])

      return {
        entries: tools.data,
        servers: servers.data,
        globalRules: globalConfigDocuments(config).at(-1)?.info.permissions ?? [],
      }
    },
  })

  // A toggle writes the global permissions ruleset; the list re-reads so badges and switches reflect it. Tools also
  // arrive as plugins register and MCP servers connect, so refresh on those too, not only on config changes.
  onCleanup(serverSdk.event.on("config.updated", () => load.invalidate()))
  onCleanup(serverSdk.event.on("plugin.updated", () => load.invalidate()))

  const [pending, setPending] = createStore<Record<string, boolean>>({})

  const [open, setOpen] = createStore<Record<string, boolean>>(
    Object.fromEntries(TOOL_GROUPS.map((group) => [group, true])),
  )

  const ready = createMemo(() => {
    const view = load.view()

    return view.status === "ready" ? view.value : undefined
  })

  const entries = createMemo(() => ready()?.entries ?? [])

  const servers = createMemo(() => ready()?.servers ?? [])

  const globalRules = createMemo<readonly ToolPermissionRule[]>(() => ready()?.globalRules ?? [])

  const mcpStatus = createMemo(() => new Map(servers().map((server) => [server.name, server.status.status])))

  const level = (value: boolean) => ({
    label: value ? language.t("tool.state.enabled") : language.t("tool.state.disabled"),
    tone: value ? ("active" as const) : ("blocked" as const),
  })

  const mcpChip = (row: ToolRow) => {
    const status = row.entries[0]?.namespace ? mcpStatus().get(row.entries[0].namespace!) : undefined

    // Non-MCP tools keep the dash so the column reads the same as the Information window.
    if (status === undefined) return { label: "—", tone: "neutral" as const }

    return { label: language.t(mcpStatusLabels[status]), tone: status === "connected" ? ("active" as const) : ("blocked" as const) }
  }

  const tree = createMemo(() => toolTree(entries()))

  const setAll = (value: boolean) => setOpen(Object.fromEntries(TOOL_GROUPS.map((group) => [group, value])))

  const toggle = (row: ToolRow, enabled: boolean) => {
    if (pending[row.action]) return

    setPending(row.action, true)
    void (async () => {
      try {
        const result = await serverSdk.api.config.get()
        const current = globalConfigDocuments(result).at(-1)?.info.permissions ?? []

        const specific = current.filter(
          (rule) => !(rule.action === row.action && rule.resource === "*" && rule.effect === "deny"),
        )

        const next = enabled ? specific : [...specific, { action: row.action, resource: "*", effect: "deny" as const }]

        await serverSdk.api.experimental.config.update({ permissions: next })
        load.invalidate()
      } catch {
        showToast({
          variant: "error",
          title: language.t("common.requestFailed"),
          description: language.t("settings.tools.toggleFailed"),
        })
      } finally {
        setPending(row.action, false)
      }
    })()
  }

  const status = () => load.view().status

  return (
    <>
      <div class="settings-tab-header">
        <div class="settings-tab-header-row">
          <div class="flex min-w-0 flex-col gap-1">
            <h2 class="settings-tab-title">{language.t("settings.tab.tools")}</h2>
            <span class="text-11-regular text-v2-text-text-muted">{language.t("settings.tools.description")}</span>
          </div>
          <div class="settings-tab-header-actions">
            <Button size="small" variant="ghost-muted" onClick={() => setAll(true)}>
              {language.t("settings.tools.expandAll")}
            </Button>
            <Button size="small" variant="ghost-muted" onClick={() => setAll(false)}>
              {language.t("settings.tools.collapseAll")}
            </Button>
          </div>
        </div>
      </div>
      <div class="settings-tab-body">
        <Show when={status() === "error"}>
          <ExtensionLoadFailed
            message={language.t("settings.tools.loadFailed")}
            retry={language.t("common.retry")}
            onRetry={load.retry}
          />
        </Show>
        <Show when={status() === "loading"}>
          <div class="settings-tools-loading">
            <Loader class="size-4" />
          </div>
        </Show>
        <Show when={status() === "ready" && entries().length === 0}>
          <span class="text-13-regular text-v2-text-text-muted">{language.t("settings.tools.empty")}</span>
        </Show>
        <Show when={status() === "ready" && entries().length > 0}>
          <SettingsList variant="catalog">
            <For each={tree()}>
              {([group, rows]) => (
                <Collapsible open={open[group]} onOpenChange={(value: boolean) => setOpen(group, value)} class="settings-tools-group">
                  <Collapsible.Trigger class="settings-tools-group-trigger">
                    <Collapsible.Arrow />
                    <span class="settings-tools-group-label">{language.t(groupLabels[group])}</span>
                    <span class="settings-tools-group-count">{rows.length}</span>
                  </Collapsible.Trigger>
                  <Collapsible.Content>
                    <For each={rows}>
                      {(row) => {
                        const entry = () => row.entries[0]!
                        const names = () => row.entries.map((item) => item.name).join(", ")
                        const settingsOn = () => !rulesDeny(globalRules(), row.action)

                        return (
                          <ToolStateRow
                            name={names()}
                            description={entry().description}
                            settings={level(settingsOn())}
                            mcp={mcpChip(row)}
                            switchChecked={settingsOn()}
                            switchDisabled={pending[row.action]}
                            switchLabel={names()}
                            onSwitch={(enabled) => toggle(row, enabled)}
                            actions={
                              <Button
                                size="small"
                                variant="ghost-muted"
                                onClick={() => dialog.show(() => <DialogToolDetails entries={row.entries} />)}
                              >
                                {language.t("settings.tools.details")}
                              </Button>
                            }
                          />
                        )
                      }}
                    </For>
                  </Collapsible.Content>
                </Collapsible>
              )}
            </For>
          </SettingsList>
        </Show>
      </div>
    </>
  )
}