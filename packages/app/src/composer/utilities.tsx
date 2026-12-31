import { For, Show, createEffect, createMemo, createSignal, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import type { Accessor } from "solid-js"
import { Menu } from "@opencode/ui/menu"
import { Button } from "@opencode/ui/button"
import { TextInput } from "@opencode/ui/text-input"
import { Collapsible } from "@opencode/ui/collapsible"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { Switch } from "@opencode/ui/switch"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import { Tooltip } from "@opencode/ui/tooltip"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { ToolStateRow } from "@opencode/ui/tool-state-row"
import { useDialog } from "@opencode/ui/context/dialog"
import type { McpServer, SessionInfo, ToolCatalogEntry } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { TOOL_GROUPS, toolTree, type ToolRow, type ToolTree } from "@/settings/tools/groups"
import { mcpAvailable, rulesDeny, type ToolPermissionRule } from "@/settings/tools/states"
import { globalConfigDocuments } from "@/settings/general/controllers"
import { SettingsList } from "@/settings/list"
import { DialogToolDetails } from "@/settings/tools/detail-dialog"
import { useSettings } from "@/settings/model"
import { useCommand } from "@/shell/commands/command"
import { refineMetadata, refineSettings, type RefineMode, type RefineSettings } from "./refine"
import { queueMetadata, queueStrict } from "./queue-settings"
import { PROMPT_HISTORY_SCOPES } from "./history/scope"
import "./utilities.css"

type Permissions = NonNullable<SessionInfo["permissions"]>

type ToolsState = {
  status: "loading" | "ready" | "failed"
  entries: ToolCatalogEntry[]
  permissions: Permissions
  servers: McpServer[]
  globalRules: readonly ToolPermissionRule[]
  pending: string
  query: string
}

type RefineState = {
  session: SessionInfo | undefined
  settings: RefineSettings
  pending: boolean
}

/** The composer's Utilities menu: per-session tools and the enhanced-prompt settings. */
export function ComposerUtilities(props: { sessionID: Accessor<string | undefined>; disabled: Accessor<boolean> }) {
  const dialog = useDialog()
  const language = useLanguage()
  const command = useCommand()
  const roles = useSettings().roles
  const sdk = useServerSDK()
  const [info, setInfo] = createSignal<SessionInfo>()

  const strict = createMemo(() => {
    const current = info()

    return current ? queueStrict(current.metadata) : true
  })

  const open = (render: (sessionID: string) => JSX.Element) => {
    const sessionID = props.sessionID()

    if (!sessionID) return
    dialog.show(() => render(sessionID))
  }

  // The queue option reads the session's metadata fresh every time the menu opens.
  const refresh = () => {
    const sessionID = props.sessionID()

    if (!sessionID) return
    sdk.api.session.get({ sessionID }).then(setInfo).catch(() => setInfo(undefined))
  }

  const setStrict = (strict: boolean) => {
    const sessionID = props.sessionID()
    const current = info()

    if (!sessionID || !current) return
    const metadata = queueMetadata(current.metadata, strict)
    setInfo({ ...current, metadata })
    sdk.api.session.update({ sessionID, metadata }).catch((cause: unknown) => {
      showToast({
        title: language.t("common.requestFailed"),
        description: errorMessage(cause, language.t("common.requestFailed")),
      })
      refresh()
    })
  }

  return (
    <Show when={roles.enabled("composer.utilities")}>
      <Menu
        placement="top-end"
        gutter={6}
        modal={false}
        onOpenChange={(open) => {
          if (open) refresh()
        }}
      >
        <Menu.Trigger
          as={IconButton}
          type="button"
          data-action="composer-utilities"
          icon={<Icon name="sliders" />}
          variant="ghost-muted"
          size="large"
          disabled={props.disabled()}
          aria-label={language.t("composer.utilities")}
        />
        <Menu.Portal>
          <Menu.Content style={{ "min-width": "200px" }}>
            <Menu.Item onSelect={() => open((sessionID) => <DialogSessionTools sessionID={sessionID} />)}>
              {language.t("composer.utilities.tools")}
            </Menu.Item>
            <Show when={roles.enabled("composer.refine")}>
              <Menu.Item onSelect={() => open((sessionID) => <DialogRefineSettings sessionID={sessionID} />)}>
                {language.t("composer.utilities.refine")}
              </Menu.Item>
            </Show>
            <Menu.CheckboxItem checked={strict()} disabled={info() === undefined} onChange={setStrict}>
              {language.t("composer.utilities.queueStrict")}
            </Menu.CheckboxItem>
            <Show when={roles.enabled("composer.notepad")}>
              <Menu.Item onSelect={() => command.trigger("notepad.toggle")}>
                {language.t("composer.utilities.notepad")}
              </Menu.Item>
            </Show>
            <Menu.Item onSelect={() => dialog.show(() => <DialogPromptHistoryScope />)}>
              {language.t("composer.utilities.history")}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu>
    </Show>
  )
}

const groupLabels = {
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

/** The session's active tools: Settings stays the baseline, and a switch here redefines the session only. */
function DialogSessionTools(props: { sessionID: string }) {
  const dialog = useDialog()
  const language = useLanguage()
  const sdk = useServerSDK()
  const [maximized, setMaximized] = createSignal(false)

  const [state, setState] = createStore<ToolsState>({
    status: "loading",
    entries: [],
    permissions: [],
    servers: [],
    globalRules: [],
    pending: "",
    query: "",
  })

  const [open, setOpen] = createStore<Record<string, boolean>>(
    Object.fromEntries(TOOL_GROUPS.map((group) => [group, true])),
  )

  createEffect(() => {
    // The session's own location decides which MCP servers hold tools, as the server resolves them per step.
    void sdk.api.session
      .get({ sessionID: props.sessionID })
      .then(async (session) => {
        const location = { directory: session.location.directory }

        const [tools, servers, config] = await Promise.all([
          sdk.api.tool.list({ location }),
          sdk.api.mcp.list({ location }),
          sdk.api.config.get(),
        ])

        setState({
          status: "ready",
          entries: tools.data,
          permissions: session.permissions ?? [],
          servers: servers.data,
          globalRules: globalConfigDocuments(config).at(-1)?.info.permissions ?? [],
        })
      })
      .catch(() =>
        setState({ status: "failed", entries: [], permissions: [], servers: [], globalRules: [] }),
      )
  })

  const tree = createMemo(() => toolTree(state.entries))

  // The search hides groups without a match and opens the ones that have one, so a query lands on its rows.
  const searching = createMemo(() => state.query.trim() !== "")

  const visibleTree = createMemo((): ToolTree => {
    const query = state.query.trim().toLowerCase()

    if (query === "") return tree()

    return tree()
      .map(
        ([group, rows]) =>
          [group, rows.filter((row) => row.entries.some((entry) => entry.name.toLowerCase().includes(query)))] as const,
      )
      .filter(([, rows]) => rows.length > 0)
  })

  const mcpStatus = createMemo(() => new Map(state.servers.map((server) => [server.name, server.status.status])))

  const level = (value: boolean) => ({
    label: value ? language.t("tool.state.enabled") : language.t("tool.state.disabled"),
    tone: value ? ("active" as const) : ("blocked" as const),
  })

  // The row's four state slots: Settings baseline, MCP availability, session override, and what the context gets.
  const rowStates = (row: ToolRow) => {
    const settings = !rulesDeny(state.globalRules, row.action)
    const session = !rulesDeny(state.permissions, row.action)
    const namespace = row.entries[0]?.namespace
    const status = namespace ? mcpStatus().get(namespace) : undefined
    const up = mcpAvailable(status)
    // The context obeys every config layer, so the union the catalog reports gates it, not the global document alone.
    const unionOff = row.entries.some((entry) => entry.disabled)

    return { settings, session, up, effective: !unionOff && session && up, status }
  }

  const setAll = (value: boolean) => setOpen(Object.fromEntries(tree().map(([group]) => [group, value])))

  const setActions = (actions: readonly string[], enabled: boolean) => {
    if (state.pending) return

    setState({ pending: "bulk" })
    const others = state.permissions.filter((rule) => !actions.includes(rule.action))
    const next = enabled ? others : [...others, ...actions.map((action) => ({ action, resource: "*", effect: "deny" as const }))]

    void sdk.api.session
      .update({ sessionID: props.sessionID, permissions: next })
      .then(() => setState({ permissions: next }))
      .catch((cause: unknown) =>
        showToast({
          title: language.t("common.requestFailed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        }),
      )
      .finally(() => setState({ pending: "" }))
  }

  return (
    <Dialog
      class="session-tools-dialog"
      size={maximized() ? "x-large" : "large"}
      containerClass={maximized() ? "!w-[calc(100vw-32px)]" : undefined}
    >
      <div class="flex min-h-0 flex-1 flex-col self-stretch overflow-hidden">
        <DialogHeader>
          <DialogTitleGroup title={language.t("dialog.tools.title")} />
          <Tooltip
            value={language.t("dialog.tools.maximize")}
            placement="bottom-end"
            class="session-tools-maximize"
          >
            <IconButton
              variant="ghost-muted"
              size="small"
              icon={<Icon name="outline-maximize" />}
              aria-label={language.t("dialog.tools.maximize")}
              aria-pressed={maximized()}
              state={maximized() ? "pressed" : undefined}
              onClick={() => setMaximized((value) => !value)}
            />
          </Tooltip>
        </DialogHeader>
        <DialogBody class="session-tools-body flex min-h-0 flex-col gap-4 px-5 py-4">
          <span class="shrink-0 text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.tools.description")}
          </span>
          <Show
            when={state.status === "ready"}
            fallback={
              <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4">
                {state.status === "loading" ? language.t("common.loading") : language.t("common.requestFailed")}
              </span>
            }
          >
            <div class="flex min-h-0 flex-1 flex-col gap-4">
              <div class="flex shrink-0 flex-col gap-3">
                <TextInput
                  type="text"
                  value={state.query}
                  onInput={(event) => setState({ query: event.currentTarget.value })}
                  placeholder={language.t("dialog.tools.search")}
                  aria-label={language.t("dialog.tools.search")}
                />
                <div class="flex flex-wrap items-center justify-end gap-2">
                  <Button type="button" variant="ghost-muted" size="small" onClick={() => setAll(true)}>
                    {language.t("dialog.tools.expandAll")}
                  </Button>
                  <Button type="button" variant="ghost-muted" size="small" onClick={() => setAll(false)}>
                    {language.t("dialog.tools.collapseAll")}
                  </Button>
                </div>
              </div>
              <Show
                when={visibleTree().length > 0}
                fallback={
                  <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4 text-center">
                    {language.t("dialog.tools.noMatches")}
                  </span>
                }
              >
                <MenuScroll class="session-tools-list min-h-0 flex-1" viewportClass="min-h-0 flex-1">
                  <div class="p-2">
                    <SettingsList variant="catalog">
                      <For each={visibleTree()}>
                        {([group, rows]) => {
                          // The group switch covers every action of the group; the search only narrows what shows.
                          const actions = () => (tree().find(([key]) => key === group)?.[1] ?? []).map((row) => row.action)
                          const on = () => actions().every((action) => !rulesDeny(state.permissions, action))

                          return (
                            <Collapsible
                              class="settings-tools-group"
                              open={searching() || (open[group] ?? false)}
                              onOpenChange={(value: boolean) => setOpen(group, value)}
                            >
                              <div class="flex items-center gap-2">
                                <Collapsible.Trigger class="settings-tools-group-trigger">
                                  <Collapsible.Arrow />
                                  <span class="settings-tools-group-label">
                                    {language.t(groupLabels[group] ?? "settings.tools.group.external")}
                                  </span>
                                  <span class="settings-tools-group-count">{rows.length}</span>
                                </Collapsible.Trigger>
                                <Switch
                                  checked={on()}
                                  disabled={state.pending !== ""}
                                  aria-label={language.t(groupLabels[group] ?? "settings.tools.group.external")}
                                  onChange={(checked) => setActions(actions(), checked)}
                                />
                              </div>
                              <Collapsible.Content>
                                <div class="flex flex-col pb-2">
                                  <For each={rows}>
                                    {(row) => {
                                      const entry = () => row.entries[0]!
                                      const names = () => row.entries.map((item) => item.name).join(", ")
                                      const disabled = () => row.entries.some((item) => item.disabled)
                                      const states = () => rowStates(row)

                                      const mcpChip = () => {
                                        const status = states().status

                                        // Non-MCP tools keep the dash so the column reads the same as the Information window.
                                        if (status === undefined) return { label: "—", tone: "neutral" as const }

                                        return {
                                          label: language.t(mcpStatusLabels[status]),
                                          tone: states().up ? ("active" as const) : ("blocked" as const),
                                        }
                                      }

                                      return (
                                        <ToolStateRow
                                          name={names()}
                                          description={
                                            entry().description ||
                                            (disabled() ? language.t("dialog.tools.disabled") : undefined)
                                          }
                                          settings={level(states().settings)}
                                          mcp={mcpChip()}
                                          session={level(states().session)}
                                          effective={level(states().effective)}
                                          switchChecked={states().session}
                                          switchDisabled={disabled() || state.pending !== ""}
                                          switchLabel={names()}
                                          onSwitch={(checked) => setActions([row.action], checked)}
                                          actions={
                                            <Button
                                              type="button"
                                              size="small"
                                              variant="ghost-muted"
                                              onClick={() =>
                                                dialog.push(() => <DialogToolDetails entries={row.entries} />)
                                              }
                                            >
                                              {language.t("settings.tools.details")}
                                            </Button>
                                          }
                                        />
                                      )
                                    }}
                                  </For>
                                </div>
                              </Collapsible.Content>
                            </Collapsible>
                          )
                        }}
                      </For>
                    </SettingsList>
                  </div>
                </MenuScroll>
              </Show>
            </div>
          </Show>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  )
}

/** The enhanced-prompt settings: the master switch, the run mode, and one described row per improvement pass. */
function DialogRefineSettings(props: { sessionID: string }) {
  const dialog = useDialog()
  const language = useLanguage()
  const sdk = useServerSDK()
  const settings = useSettings()

  const [state, setState] = createStore<RefineState>({
    session: undefined,
    settings: refineSettings(undefined, settings.refine.defaults()),
    pending: false,
  })

  createEffect(() => {
    void sdk.api.session
      .get({ sessionID: props.sessionID })
      .then((session) => setState({ session, settings: refineSettings(session.metadata, settings.refine.defaults()) }))
      .catch(() => undefined)
  })

  const write = (next: RefineSettings) => {
    setState({ pending: true, settings: next })
    void sdk.api.session
      .update({ sessionID: props.sessionID, metadata: refineMetadata(state.session?.metadata, next) })
      .then(() => setState({ settings: next }))
      .catch((cause: unknown) =>
        showToast({
          title: language.t("common.requestFailed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        }),
      )
      .finally(() => setState({ pending: false }))
  }

  const row = (label: string, description: string, checked: boolean, disabled: boolean, onChange: (checked: boolean) => void) => (
    <div class="flex items-start justify-between gap-4">
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-base">{label}</span>
        <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-muted">{description}</span>
      </div>
      <Switch checked={checked} disabled={disabled} aria-label={label} onChange={onChange} />
    </div>
  )

  const modeRow = (key: RefineMode, label: string, description: string) =>
    row(
      language.t(label),
      language.t(description),
      state.settings.modes[key],
      !state.settings.enabled || state.pending,
      (checked) => write({ ...state.settings, modes: { ...state.settings.modes, [key]: checked } }),
    )

  return (
    <Dialog class="refine-settings-dialog" fit>
      <div class="flex flex-col self-stretch">
        <DialogHeader>
          <DialogTitleGroup title={language.t("dialog.refine.title")} />
        </DialogHeader>
        <DialogBody class="flex flex-col gap-4 px-5">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.refine.description")}
          </span>
          <div class="flex flex-col gap-3">
            {row(
              language.t("dialog.refine.enable"),
              language.t("dialog.refine.enable.desc"),
              state.settings.enabled,
              state.pending,
              (checked) => write({ ...state.settings, enabled: checked }),
            )}
            {row(
              language.t("dialog.refine.combined"),
              language.t("dialog.refine.combined.desc"),
              state.settings.combined,
              !state.settings.enabled || state.pending,
              (checked) => write({ ...state.settings, combined: checked }),
            )}
            {modeRow("fix-language", "dialog.refine.fix", "dialog.refine.fix.desc")}
            {modeRow("rephrase-context", "dialog.refine.rephrase", "dialog.refine.rephrase.desc")}
            {modeRow("translate-en", "dialog.refine.translate", "dialog.refine.translate.desc")}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  )
}

/** The arrow-key recall scope: which sessions' prompts the composer's up and down arrows cycle through. */
function DialogPromptHistoryScope() {
  const dialog = useDialog()
  const language = useLanguage()
  const settings = useSettings()

  return (
    <Dialog class="prompt-history-scope-dialog" fit>
      <div class="flex flex-col self-stretch">
        <DialogHeader>
          <DialogTitleGroup title={language.t("dialog.history.title")} />
        </DialogHeader>
        <DialogBody class="flex flex-col gap-4 px-5">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.history.description")}
          </span>
          <div class="flex flex-col gap-2">
            {PROMPT_HISTORY_SCOPES.map((choice) => (
              <button
                type="button"
                data-action="prompt-history-scope-option"
                aria-pressed={settings.promptHistory.scope() === choice}
                class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                classList={{ "bg-v2-overlay-simple-overlay-hover": settings.promptHistory.scope() === choice }}
                onClick={() => settings.promptHistory.setScope(choice)}
              >
                <span class="min-w-0 truncate">{language.t(`dialog.history.${choice}`)}</span>
              </button>
            ))}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  )
}