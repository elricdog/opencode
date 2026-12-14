import { For, Show, createEffect, createMemo, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import type { Accessor } from "solid-js"
import { Menu } from "@opencode/ui/menu"
import { Button } from "@opencode/ui/button"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { Switch } from "@opencode/ui/switch"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { useDialog } from "@opencode/ui/context/dialog"
import type { SessionInfo, ToolCatalogEntry } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { refineMetadata, refineSettings, type RefineMode, type RefineSettings } from "./refine"

type Permissions = NonNullable<SessionInfo["permissions"]>

type ToolsState = {
  status: "loading" | "ready" | "failed"
  entries: ToolCatalogEntry[]
  permissions: Permissions
  pending: string
}

type RefineState = {
  session: SessionInfo | undefined
  settings: RefineSettings
  pending: boolean
}

const denyRules = (permissions: Permissions, action: string) =>
  permissions.filter((rule) => rule.action !== action || rule.resource !== "*" || rule.effect !== "deny")

/** The composer's Utilities menu: per-session tools and the enhanced-prompt settings. */
export function ComposerUtilities(props: { sessionID: Accessor<string | undefined>; disabled: Accessor<boolean> }) {
  const dialog = useDialog()
  const language = useLanguage()

  const open = (render: (sessionID: string) => JSX.Element) => {
    const sessionID = props.sessionID()

    if (!sessionID) return
    dialog.show(() => render(sessionID))
  }

  return (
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
          <Menu.Item onSelect={() => open((sessionID) => <DialogRefineSettings sessionID={sessionID} />)}>
            {language.t("composer.utilities.refine")}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu>
  )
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
  })

  createEffect(() => {
    void Promise.all([sdk.api.tool.list(), sdk.api.session.get({ sessionID: props.sessionID })]).then(
      ([tools, session]) => setState({ status: "ready", entries: tools.data, permissions: session.permissions ?? [] }),
      () => setState({ status: "failed", entries: [], permissions: [] }),
    )
  })

  const denied = createMemo(() =>
    new Set(
      state.permissions
        .filter((rule) => rule.effect === "deny" && rule.resource === "*")
        .map((rule) => rule.action),
    ),
  )

  const toggle = (entry: ToolCatalogEntry, enabled: boolean) => {
    if (state.pending) return

    setState({ pending: entry.permissionAction })
    const rules = denyRules(state.permissions, entry.permissionAction)
    const next = enabled ? rules : [...rules, { action: entry.permissionAction, resource: "*", effect: "deny" as const }]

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
    <Dialog class="session-tools-dialog">
      <DialogTitle>{language.t("dialog.tools.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3 px-4 pb-4">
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
          <MenuScroll class="max-h-[40vh] min-h-0 rounded-[6px] border border-v2-border-border-base">
            <div class="flex flex-col p-1" data-slot="menu-scroll-content">
              <For each={state.entries}>
                {(entry) => {
                  const on = () => !denied().has(entry.permissionAction)

                  return (
                    <div class="flex items-center gap-3 rounded-[4px] px-2 py-1">
                      <div class="flex min-w-0 flex-1 flex-col">
                        <span class="text-[13px] leading-[var(--line-height-compact)] truncate">{entry.name}</span>
                        <Show when={entry.disabled}>
                          <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint truncate">
                            {language.t("dialog.tools.disabled")}
                          </span>
                        </Show>
                      </div>
                      <Switch
                        checked={on()}
                        disabled={entry.disabled || state.pending !== ""}
                        aria-label={entry.name}
                        onChange={(checked) => toggle(entry, checked)}
                      />
                    </div>
                  )
                }}
              </For>
            </div>
          </MenuScroll>
        </Show>
        <div class="flex items-center justify-end">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}

/** The enhanced-prompt settings: one master switch and one per improvement pass, all on by default. */
function DialogRefineSettings(props: { sessionID: string }) {
  const dialog = useDialog()
  const language = useLanguage()
  const sdk = useServerSDK()

  const [state, setState] = createStore<RefineState>({
    session: undefined,
    settings: refineSettings(undefined),
    pending: false,
  })

  createEffect(() => {
    void sdk.api.session
      .get({ sessionID: props.sessionID })
      .then((session) => setState({ session, settings: refineSettings(session.metadata) }))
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

  const row = (key: RefineMode, label: string) => (
    <div class="flex items-center justify-between gap-3">
      <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-base">{label}</span>
      <Switch
        checked={state.settings.modes[key]}
        disabled={!state.settings.enabled || state.pending}
        aria-label={label}
        onChange={(checked) => write({ ...state.settings, modes: { ...state.settings.modes, [key]: checked } })}
      />
    </div>
  )

  return (
    <Dialog class="refine-settings-dialog">
      <DialogTitle>{language.t("dialog.refine.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3 px-4 pb-4">
        <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
          {language.t("dialog.refine.description")}
        </span>
        <div class="flex items-center justify-between gap-3">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-base">
            {language.t("dialog.refine.enable")}
          </span>
          <Switch
            checked={state.settings.enabled}
            disabled={state.pending}
            aria-label={language.t("dialog.refine.enable")}
            onChange={(checked) => write({ ...state.settings, enabled: checked })}
          />
        </div>
        {row("fix-language", language.t("dialog.refine.fix"))}
        {row("rephrase-context", language.t("dialog.refine.rephrase"))}
        {row("translate-en", language.t("dialog.refine.translate"))}
        <div class="flex items-center justify-end">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}