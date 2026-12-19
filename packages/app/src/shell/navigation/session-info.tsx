import { createSignal, Show } from "solid-js"
import { Button } from "@opencode/ui/button"
import { useDialog, useDialogLayer } from "@opencode/ui/context/dialog"
import { Dialog, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Tooltip } from "@opencode/ui/tooltip"
import type { SessionInfo } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import type { NavigationGroup, Status } from "./model"
import { SessionInfoTools } from "./session-info-tools"

/**
 * The floating window the session menus' Information item opens: everything the client knows about one session.
 * `row` carries what only the sidebar list knows (status, pin, group); the session header opens it without one.
 */
export function SessionInfoDialog(props: {
  session: SessionInfo
  server: ServerConnection.Key
  row?: { status: Status; pinned: boolean; group?: NavigationGroup }
}) {
  const language = useLanguage()
  const global = useGlobal()
  const servers = useServers()
  const dialog = useDialog()
  const layer = useDialogLayer()

  const session = () => props.session
  const close = () => dialog.close(layer?.id)

  const [tab, setTab] = createSignal<"info" | "tools">("info")
  const [maximized, setMaximized] = createSignal(false)

  const serverKey = () => props.server

  const ctx = () => global.serverCtx(serverKey())

  const serverName = () => {
    const conn = servers.list.find((entry) => ServerConnection.key(entry) === serverKey())

    return conn ? servers.label(conn) : serverKey()
  }

  const projectName = () =>
    ctx()?.projects.list().find((project) => project.id === session().projectID)?.name ?? session().projectID

  const branch = () => ctx()?.data.location.vcs.info({ directory: session().location.directory })?.branch.current

  const date = (at: number | undefined) =>
    at === undefined ? undefined : new Intl.DateTimeFormat(language.intl(), { dateStyle: "medium", timeStyle: "short" }).format(at)

  const number = (value: number) => new Intl.NumberFormat(language.intl()).format(value)

  const money = (value: number) =>
    new Intl.NumberFormat(language.intl(), { style: "currency", currency: "USD" }).format(value)

  const yes = () => language.t("navigation.session.info.yes")
  const no = () => language.t("navigation.session.info.no")

  const model = () => session().model

  const modelLabel = () => {
    const ref = model()

    return ref ? `${ref.providerID}/${ref.id}` : undefined
  }

  const rows: { label: string; value: string | undefined; mono?: boolean }[] = [
    { label: language.t("navigation.session.info.id"), value: session().id, mono: true },
    { label: language.t("navigation.session.info.name"), value: session().title ?? "" },
    ...(props.row
      ? [{ label: language.t("navigation.session.info.status"), value: language.t(`navigation.status.${props.row.status}`) }]
      : []),
    { label: language.t("navigation.session.info.server"), value: serverName() },
    { label: language.t("navigation.session.info.project"), value: projectName() },
    { label: language.t("navigation.session.info.directory"), value: session().location.directory, mono: true },
    { label: language.t("navigation.session.info.created"), value: date(session().time.created) },
    { label: language.t("navigation.session.info.updated"), value: date(session().time.updated) },
    { label: language.t("navigation.session.info.cost"), value: money(session().cost) },
    { label: language.t("navigation.session.info.tokensInput"), value: number(session().tokens.input) },
    { label: language.t("navigation.session.info.tokensOutput"), value: number(session().tokens.output) },
    { label: language.t("navigation.session.info.tokensReasoning"), value: number(session().tokens.reasoning) },
    { label: language.t("navigation.session.info.tokensCacheRead"), value: number(session().tokens.cache.read) },
    { label: language.t("navigation.session.info.tokensCacheWrite"), value: number(session().tokens.cache.write) },
    ...(props.row
      ? [
          { label: language.t("navigation.session.info.pinned"), value: props.row.pinned ? yes() : no() },
          {
            label: language.t("navigation.session.info.muted"),
            value: global.sessionPreferences.muted(serverKey(), session().id) ? yes() : no(),
          },
          {
            label: language.t("navigation.session.info.group"),
            value: props.row.group?.name ?? language.t("navigation.session.info.none"),
          },
        ]
      : [
          {
            label: language.t("navigation.session.info.muted"),
            value: global.sessionPreferences.muted(serverKey(), session().id) ? yes() : no(),
          },
        ]),
    { label: language.t("navigation.session.info.parent"), value: session().parentID, mono: true },
    { label: language.t("navigation.session.info.outcome"), value: session().outcome },
    { label: language.t("navigation.session.info.branch"), value: branch(), mono: true },
    { label: language.t("navigation.session.info.model"), value: modelLabel(), mono: true },
    { label: language.t("navigation.session.info.archived"), value: date(session().time.archived) },
  ]

  return (
    <Dialog
      size={maximized() ? "x-large" : "large"}
      fit
      containerClass={maximized() ? "!w-[calc(100vw-32px)]" : undefined}
    >
      <DialogHeader>
        <DialogTitleGroup title={language.t("navigation.session.info.title")} description={session().title} />
      </DialogHeader>
      <div class="flex items-center gap-1 px-4 pt-2">
        <Button
          variant="ghost-muted"
          size="small"
          data-state={tab() === "info" ? "pressed" : undefined}
          aria-pressed={tab() === "info"}
          class="data-[state=pressed]:bg-v2-overlay-simple-overlay-pressed data-[state=pressed]:text-v2-text-text-base"
          onClick={() => setTab("info")}
        >
          {language.t("navigation.session.info.tab.info")}
        </Button>
        <Button
          variant="ghost-muted"
          size="small"
          data-state={tab() === "tools" ? "pressed" : undefined}
          aria-pressed={tab() === "tools"}
          class="data-[state=pressed]:bg-v2-overlay-simple-overlay-pressed data-[state=pressed]:text-v2-text-text-base"
          onClick={() => setTab("tools")}
        >
          {language.t("navigation.session.info.tab.tools")}
        </Button>
        <Tooltip value={language.t("navigation.session.info.maximize")} placement="bottom-end">
          <IconButton
            variant="ghost-muted"
            size="small"
            class="ms-auto"
            icon={<Icon name="outline-maximize" />}
            aria-label={language.t("navigation.session.info.maximize")}
            aria-pressed={maximized()}
            state={maximized() ? "pressed" : undefined}
            onClick={() => setMaximized((value) => !value)}
          />
        </Tooltip>
      </div>
      <Show when={tab() === "info"}>
        <div class="flex min-h-0 flex-col gap-1.5 overflow-y-auto px-4 py-2 text-[13px] leading-[var(--line-height-compact)]" data-scrollable>
          {rows.flatMap((row) => (row.value ? [<InfoRow label={row.label} value={row.value} mono={row.mono} />] : []))}
        </div>
      </Show>
      <Show when={tab() === "tools"}>
        <div class="min-h-0 self-stretch overflow-y-auto px-2 py-2" data-scrollable>
          <SessionInfoTools server={serverKey()} session={session()} />
        </div>
      </Show>
      <DialogFooter>
        <Button variant="ghost" autofocus onClick={close}>
          {language.t("common.close")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}

function InfoRow(props: { label: string; value: string; mono?: boolean }) {
  return (
    <div class="flex items-baseline gap-3">
      <span class="w-28 shrink-0 text-v2-text-text-muted">{props.label}</span>
      <span
        dir="auto"
        class="min-w-0 flex-1 break-all text-v2-text-text-base"
        classList={{ "[font-family:var(--v2-font-family-mono)]": !!props.mono }}
      >
        {props.value}
      </span>
    </div>
  )
}