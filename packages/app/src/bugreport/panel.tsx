import { createSignal, For, Show, createEffect } from "solid-js"
import { createStore } from "solid-js/store"
import { Button } from "@opencode/ui/button"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Loader } from "@opencode/ui/loader"
import { Menu } from "@opencode/ui/menu"
import { Textarea } from "@opencode/ui/textarea"
import { TextInput } from "@opencode/ui/text-input"
import { Tooltip } from "@opencode/ui/tooltip"
import { useDialog } from "@opencode/ui/context/dialog"
import type { ExperimentalBugreportListOutput, ExperimentalBugreportPublishInput } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import type { ServerApi } from "@/runtime/server/api"
import { errorMessage } from "@/shell/layout/helpers"
import { showToast } from "@/shell/notifications/toast"
import "./panel.css"

type Report = ExperimentalBugreportListOutput["reports"][number]

const STATUSES = ["applied", "done", "rejected", "resolved"] as const

// One page keeps the panel inside its 70vh box no matter how many reports accumulate.
const PAGE_SIZE = 20

// The moderation key, the last poster name and the last contact email survive restarts; the key is a
// shared fixed password, not a personal secret, so the renderer's local storage is the right home.
const ADMIN_STORE = "smio.bugreport.admin"

const AUTHOR_STORE = "smio.bugreport.author"

const EMAIL_STORE = "smio.bugreport.email"

type PanelState = {
  status: "loading" | "ready" | "failed"
  reports: Report[]
  total: number
  page: number
  message?: string
  text: string
  author: string
  email: string
  sending: boolean
  adminKey?: string
  busyId?: string
}

const initial = (): PanelState => ({
  status: "loading",
  reports: [],
  total: 0,
  page: 0,
  text: "",
  author: localStorage.getItem(AUTHOR_STORE) ?? "",
  email: localStorage.getItem(EMAIL_STORE) ?? "",
  sending: false,
  adminKey: localStorage.getItem(ADMIN_STORE) ?? undefined,
})

/** The floating bugs report panel: post a comment, read every instance's reports, and moderate after login. */
export function BugReportPanel(props: {
  api: ServerApi
  /** Viewport position of the panel's top-right corner, measured from the titlebar button. */
  position: () => { top: number; right: number }
  panelRef: (element: HTMLDivElement) => void
  /** Called after a successful load so the titlebar can stop blinking and remember this view. */
  onSeen: (latestAt: number, total: number) => void
}) {
  const dialog = useDialog()
  const language = useLanguage()
  const [state, setState] = createStore<PanelState>(initial())

  // One page in flight at a time; a late answer for an older page is dropped.
  const load = (page: number) => {
    setState({ page })
    void props.api.experimental.bugreport
      .list({ limit: PAGE_SIZE, offset: page * PAGE_SIZE })
      .then((data) => {
        if (state.page !== page) return
        setState({ status: "ready", reports: data.reports, total: data.total })
        props.onSeen(data.latestAt, data.total)
      })
      .catch((cause: unknown) => {
        if (state.page !== page) return
        setState({
          status: "failed",
          reports: [],
          total: 0,
          message: errorMessage(cause, language.t("bugreport.failed")),
        })
      })
  }

  createEffect(() => load(0))

  const pages = () => Math.max(1, Math.ceil(state.total / PAGE_SIZE))

  const send = () => {
    const text = state.text.trim()

    if (state.sending || !text) return

    const author = state.author.trim()
    const email = state.email.trim()
    // undefined keys are omitted on encode, so the schema's optional fields stay absent when empty.
    const payload: ExperimentalBugreportPublishInput = { text, author: author || undefined, email: email || undefined }

    setState({ sending: true })
    void props.api.experimental.bugreport
      .publish(payload)
      .then(() => {
        setState({ sending: false, text: "" })

        if (author) localStorage.setItem(AUTHOR_STORE, author)

        if (email) localStorage.setItem(EMAIL_STORE, email)

        showToast({ variant: "success", icon: "circle-check", title: language.t("bugreport.sent") })
        load(0)
      })
      .catch((cause: unknown) => {
        setState({ sending: false })
        showToast({
          title: language.t("bugreport.send.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        })
      })
  }

  const mark = (report: Report, status: (typeof STATUSES)[number]) => {
    const key = state.adminKey

    if (!key || state.busyId) return

    setState({ busyId: report.id })
    void props.api.experimental.bugreport
      .update({ id: report.id, status, adminKey: key })
      .then(() => {
        showToast({ variant: "success", icon: "circle-check", title: language.t("bugreport.updated") })
        load(state.page)
      })
      .catch((cause: unknown) =>
        showToast({
          title: language.t("bugreport.update.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        }),
      )
      .finally(() => setState({ busyId: undefined }))
  }

  const remove = (report: Report) => {
    const key = state.adminKey

    if (!key) return

    dialog.show(() => (
      <DialogDeleteReport
        api={props.api}
        report={report}
        adminKey={key}
        onDeleted={() => {
          showToast({ variant: "success", icon: "circle-check", title: language.t("bugreport.deleted") })
          load(state.page)
        }}
      />
    ))
  }

  const edit = (report: Report) => {
    const key = state.adminKey

    if (!key) return

    dialog.show(() => (
      <DialogEditReport
        api={props.api}
        report={report}
        adminKey={key}
        onSaved={() => {
          showToast({ variant: "success", icon: "circle-check", title: language.t("bugreport.edited") })
          load(state.page)
        }}
      />
    ))
  }

  return (
    <div
      ref={props.panelRef}
      class="bugreport-panel"
      data-floating-overlay=""
      style={{ top: `${props.position().top}px`, right: `${props.position().right}px` }}
    >
      <div class="bugreport-head">
        <span class="bugreport-title">{language.t("bugreport.title")}</span>
        <Show when={state.adminKey}>
          <span class="bugreport-moderating">{language.t("bugreport.moderating")}</span>
        </Show>
        <div class="bugreport-headactions">
          <Tooltip placement="bottom" value={language.t("bugreport.refresh")} class="shrink-0">
            <IconButton
              type="button"
              variant="ghost-muted"
              size="large"
              icon={<Icon name="refresh" />}
              onClick={() => load(state.page)}
              aria-label={language.t("bugreport.refresh")}
            />
          </Tooltip>
          <Show
            when={state.adminKey}
            fallback={
              <Button
                type="button"
                variant="ghost-muted"
                class="shrink-0"
                onClick={() =>
                  dialog.show(() => (
                    <DialogLogin
                      api={props.api}
                      onLogged={(key) => {
                        setState({ adminKey: key })
                        localStorage.setItem(ADMIN_STORE, key)
                      }}
                    />
                  ))
                }
              >
                {language.t("bugreport.login")}
              </Button>
            }
          >
            <Button
              type="button"
              variant="ghost-muted"
              class="shrink-0"
              onClick={() => {
                setState({ adminKey: undefined })
                localStorage.removeItem(ADMIN_STORE)
              }}
            >
              {language.t("bugreport.logout")}
            </Button>
          </Show>
        </div>
      </div>
      <div class="bugreport-compose">
        <Textarea
          value={state.text}
          onInput={(event) => setState({ text: event.currentTarget.value })}
          placeholder={language.t("bugreport.placeholder")}
          aria-label={language.t("bugreport.placeholder")}
          rows={3}
          disabled={state.sending}
        />
        <div class="bugreport-sendrow">
          <TextInput
            class="min-w-0 flex-1"
            type="text"
            value={state.author}
            onInput={(event) => setState({ author: event.currentTarget.value })}
            placeholder={language.t("bugreport.author")}
            aria-label={language.t("bugreport.author")}
            disabled={state.sending}
          />
          <TextInput
            class="min-w-0 flex-1"
            type="text"
            value={state.email}
            onInput={(event) => setState({ email: event.currentTarget.value })}
            placeholder={language.t("bugreport.email")}
            aria-label={language.t("bugreport.email")}
            disabled={state.sending}
          />
          <Button
            type="button"
            variant="contrast"
            class="shrink-0"
            disabled={state.sending || !state.text.trim()}
            onClick={send}
          >
            {state.sending ? language.t("bugreport.sending") : language.t("bugreport.send")}
          </Button>
        </div>
      </div>
      <Show when={pages() > 1}>
        <div class="bugreport-pager">
          <IconButton
            type="button"
            variant="ghost-muted"
            size="small"
            icon={<Icon name="arrow-left" />}
            disabled={state.page === 0 || state.status !== "ready"}
            onClick={() => load(state.page - 1)}
            aria-label={language.t("bugreport.page.prev")}
          />
          <span class="bugreport-pager-label">
            {language.t("bugreport.page", { page: state.page + 1, total: pages() })}
          </span>
          <IconButton
            type="button"
            variant="ghost-muted"
            size="small"
            icon={<Icon name="arrow-right" />}
            disabled={state.page + 1 >= pages() || state.status !== "ready"}
            onClick={() => load(state.page + 1)}
            aria-label={language.t("bugreport.page.next")}
          />
        </div>
      </Show>
      <div class="bugreport-list" data-scrollable>
        <Show
          when={state.status === "ready"}
          fallback={
            state.status === "loading" ? (
              <div class="bugreport-center">
                <Loader />
              </div>
            ) : (
              <div class="bugreport-center">
                <p class="bugreport-note">{state.message ?? language.t("bugreport.failed")}</p>
                <Button type="button" variant="ghost-muted" onClick={() => load(state.page)}>
                  {language.t("bugreport.retry")}
                </Button>
              </div>
            )
          }
        >
          <Show
            when={state.reports.length > 0}
            fallback={<p class="bugreport-note">{language.t("bugreport.empty")}</p>}
          >
            <For each={state.reports}>
              {(report) => (
                <div class="bugreport-row">
                  <p class="bugreport-text">{report.text}</p>
                  <div class="bugreport-meta">
                    <span class="bugreport-when">
                      {[report.author, new Date(report.createdAt).toLocaleString()].filter(Boolean).join(" · ")}
                    </span>
                    <span class={`bugreport-status bugreport-status-${report.status}`}>
                      {language.t(`bugreport.status.${report.status}`)}
                    </span>
                    <Show when={state.adminKey}>
                      <Menu gutter={4}>
                        <Menu.Trigger
                          as={Button}
                          type="button"
                          variant="ghost-muted"
                          class="shrink-0"
                          icon="check"
                          disabled={state.busyId !== undefined}
                          aria-label={language.t("bugreport.mark")}
                        />
                        <Menu.Portal>
                          <Menu.Content class="min-w-[140px]">
                            <Menu.Item onSelect={() => edit(report)}>{language.t("bugreport.edit")}</Menu.Item>
                            <For each={STATUSES}>
                              {(status) => (
                                <Menu.Item onSelect={() => mark(report, status)}>
                                  {language.t(`bugreport.status.${status}`)}
                                </Menu.Item>
                              )}
                            </For>
                            <Menu.Item onSelect={() => remove(report)}>{language.t("bugreport.delete")}</Menu.Item>
                          </Menu.Content>
                        </Menu.Portal>
                      </Menu>
                    </Show>
                  </div>
                </div>
              )}
            </For>
          </Show>
        </Show>
      </div>
    </div>
  )
}

function DialogLogin(props: { api: ServerApi; onLogged: (key: string) => void }) {
  const dialog = useDialog()
  const language = useLanguage()
  const [key, setKey] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()

  const submit = () => {
    const value = key().trim()

    if (!value || busy()) return

    setBusy(true)
    void props.api.experimental.bugreport
      .verify({ adminKey: value })
      .then(() => {
        dialog.close()
        props.onLogged(value)
      })
      .catch((cause: unknown) => {
        setBusy(false)
        setError(errorMessage(cause, language.t("bugreport.login.failed")))
      })
  }

  return (
    <Dialog fit>
      <DialogTitle>{language.t("bugreport.login.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3 px-4 pb-4">
        <TextInput
          type="password"
          value={key()}
          onInput={(event) => setKey(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit()
          }}
          placeholder={language.t("bugreport.login.key")}
          aria-label={language.t("bugreport.login.key")}
        />
        <Show when={error()}>
          <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">{error()}</p>
        </Show>
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" disabled={busy() || !key().trim()} onClick={submit}>
            {language.t("bugreport.login.submit")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}

function DialogDeleteReport(props: {
  api: ServerApi
  report: Report
  adminKey: string
  onDeleted: () => void
}) {
  const dialog = useDialog()
  const language = useLanguage()
  const [deleting, setDeleting] = createSignal(false)

  const del = () => {
    if (deleting()) return

    setDeleting(true)
    void props.api.experimental.bugreport
      .delete({ id: props.report.id, adminKey: props.adminKey })
      .then(() => {
        dialog.close()
        props.onDeleted()
      })
      .catch((cause: unknown) => {
        setDeleting(false)
        showToast({
          title: language.t("bugreport.delete.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        })
      })
  }

  return (
    <Dialog fit>
      <DialogTitle>{language.t("bugreport.delete")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3 px-4 pb-4">
        <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
          {language.t("bugreport.delete.confirm")}
        </p>
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="danger" disabled={deleting()} onClick={del}>
            {language.t("bugreport.delete")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}

function DialogEditReport(props: { api: ServerApi; report: Report; adminKey: string; onSaved: () => void }) {
  const dialog = useDialog()
  const language = useLanguage()
  const [text, setText] = createSignal(props.report.text)
  const [saving, setSaving] = createSignal(false)
  const [error, setError] = createSignal<string>()

  const save = () => {
    const value = text().trim()

    if (!value || saving()) return

    setSaving(true)
    void props.api.experimental.bugreport
      .update({ id: props.report.id, text: value, adminKey: props.adminKey })
      .then(() => {
        dialog.close()
        props.onSaved()
      })
      .catch((cause: unknown) => {
        setSaving(false)
        setError(errorMessage(cause, language.t("bugreport.edit.failed")))
      })
  }

  return (
    <Dialog fit>
      <DialogTitle>{language.t("bugreport.edit.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3 px-4 pb-4">
        <Textarea
          value={text()}
          onInput={(event) => setText(event.currentTarget.value)}
          aria-label={language.t("bugreport.edit.title")}
          rows={6}
          disabled={saving()}
        />
        <Show when={error()}>
          <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">{error()}</p>
        </Show>
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" disabled={saving() || !text().trim()} onClick={save}>
            {language.t("bugreport.edit.save")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}