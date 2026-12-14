import { For, Show, createEffect, createMemo, type JSX } from "solid-js"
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
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { useDialog } from "@opencode/ui/context/dialog"
import type { SessionInfo, ToolCatalogEntry } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { toolTree, type ToolTree } from "@/settings/tools/groups"
import { useSettings } from "@/settings/model"
import { useCommand } from "@/shell/commands/command"
import { refineMetadata, refineSettings, type RefineMode, type RefineSettings } from "./refine"
import { PROMPT_HISTORY_SCOPES } from "./history/scope"

type Permissions = NonNullable<SessionInfo["permissions"]>

type ToolsState = {
  status: "loading" | "ready" | "failed"
  entries: ToolCatalogEntry[]
  permissions: Permissions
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

  const open = (render: (sessionID: string) => JSX.Element) => {
    const sessionID = props.sessionID()

    if (!sessionID) return
    dialog.show(() => render(sessionID))
  }

  return (
    <Show when={roles.enabled("composer.utilities")}>
      <Menu placement="top-end" gutter={6} modal={false}>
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

/** The session's active tools: Settings stays the baseline, and a switch here redefines the session only. */
function DialogSessionTools(props: { sessionID: string }) {
  const dialog = useDialog()
  const language = useLanguage()
  const sdk = useServerSDK()

  const [state, setState] = createStore<ToolsState>({
    status: "loading",
    entries: [],
    permissions: [],
    pending: "",
    query: "",
  })

  const [open, setOpen] = createStore<Record<string, boolean>>({})

  createEffect(() => {
    void Promise.all([sdk.api.tool.list(), sdk.api.session.get({ sessionID: props.sessionID })]).then(
      ([tools, session]) => setState({ status: "ready", entries: tools.data, permissions: session.permissions ?? [] }),
      () => setState({ status: "failed", entries: [], permissions: [] }),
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

  const denied = createMemo(() =>
    new Set(
      state.permissions
        .filter((rule) => rule.effect === "deny" && rule.resource === "*")
        .map((rule) => rule.action),
    ),
  )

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
    <Dialog class="session-tools-dialog" size="tall" fit>
      <div class="flex flex-col self-stretch">
        <DialogHeader>
          <DialogTitleGroup title={language.t("dialog.tools.title")} />
        </DialogHeader>
        <DialogBody class="flex flex-col gap-4 px-5">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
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
            <TextInput
              type="text"
              value={state.query}
              onInput={(event) => setState({ query: event.currentTarget.value })}
              placeholder={language.t("dialog.tools.search")}
              aria-label={language.t("dialog.tools.search")}
            />
            <div class="flex items-center justify-end gap-2">
              <Button type="button" variant="ghost-muted" size="small" onClick={() => setAll(true)}>
                {language.t("dialog.tools.expandAll")}
              </Button>
              <Button type="button" variant="ghost-muted" size="small" onClick={() => setAll(false)}>
                {language.t("dialog.tools.collapseAll")}
              </Button>
            </div>
            <Show
              when={visibleTree().length > 0}
              fallback={
                <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4 text-center">
                  {language.t("dialog.tools.noMatches")}
                </span>
              }
            >
              <MenuScroll class="max-h-[46vh] min-h-0 rounded-[6px] border border-v2-border-border-base">
                <div class="flex flex-col gap-1 p-2" data-slot="menu-scroll-content">
                  <For each={visibleTree()}>
                    {([group, rows]) => {
                      // The group switch covers every action of the group; the search only narrows what shows.
                      const actions = () => (tree().find(([key]) => key === group)?.[1] ?? []).map((row) => row.action)
                      const on = () => !actions().some((action) => denied().has(action))

                      return (
                        <Collapsible
                          open={searching() || (open[group] ?? false)}
                          onOpenChange={(value: boolean) => setOpen(group, value)}
                        >
                          <div class="flex items-center gap-2">
                            <Collapsible.Trigger class="flex min-w-0 flex-1 items-center gap-2 rounded-[4px] px-2 py-1 text-left hover:bg-v2-overlay-simple-overlay-hover">
                              <Collapsible.Arrow />
                              <span class="text-[13px] leading-[var(--line-height-compact)] truncate">
                                {language.t(groupLabels[group] ?? "settings.tools.group.external")}
                              </span>
                              <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                                {rows.length}
                              </span>
                            </Collapsible.Trigger>
                            <Switch
                              checked={on()}
                              disabled={state.pending !== ""}
                              aria-label={language.t(groupLabels[group] ?? "settings.tools.group.external")}
                              onChange={(checked) => setActions(actions(), checked)}
                            />
                          </div>
                          <Collapsible.Content>
                            <div class="flex flex-col gap-1 ps-7 pe-2 pb-1">
                              <For each={rows}>
                                {(row) => {
                                  const names = () => row.entries.map((item) => item.name).join(", ")
                                  const disabled = () => row.entries.some((entry) => entry.disabled)

                                  return (
                                    <div class="flex items-start gap-3 rounded-[4px] px-2 py-1">
                                      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                                        <For each={row.entries}>
                                          {(entry) => (
                                            <span class="text-[13px] leading-[var(--line-height-compact)] font-mono truncate">
                                              {entry.name}
                                            </span>
                                          )}
                                        </For>
                                        <Show when={disabled()}>
                                          <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint truncate">
                                            {language.t("dialog.tools.disabled")}
                                          </span>
                                        </Show>
                                      </div>
                                      <Switch
                                        checked={!denied().has(row.action)}
                                        disabled={disabled() || state.pending !== ""}
                                        aria-label={names()}
                                        onChange={(checked) => setActions([row.action], checked)}
                                      />
                                    </div>
                                  )
                                }}
                              </For>
                            </div>
                          </Collapsible.Content>
                        </Collapsible>
                      )
                    }}
                  </For>
                </div>
              </MenuScroll>
            </Show>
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