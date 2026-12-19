import { For, Show, createEffect, createMemo, createSignal } from "solid-js"
import { createStore } from "solid-js/store"
import { Schema } from "effect"
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { TextInput } from "@opencode/ui/text-input"
import { Loader } from "@opencode/ui/loader"
import { Menu } from "@opencode/ui/menu"
import { useDialog } from "@opencode/ui/context/dialog"
import type { ExperimentalRepositoryListOutput, SessionInfo } from "@opencode/client/promise"
import { useQueryClient } from "@tanstack/solid-query"
import { useLanguage } from "@/runtime/i18n/language"
import type { ServerApi } from "@/runtime/server/api"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { createProjectSessionActions } from "@/shell/tabs/project-sessions"
import { showProgressToast } from "@/shell/notifications/progress-toast"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"

type Entry = ExperimentalRepositoryListOutput["entries"][number]

type SortKey = "date" | "title" | "author" | "project" | "size"

const SORTS: SortKey[] = ["date", "title", "author", "project", "size"]

type ViewKey = "list" | "grid"

const VIEWS: ViewKey[] = ["list", "grid"]

const sizeLabel = (size: number | undefined) => {
  if (size === undefined) return undefined

  if (size < 1024) return `${size} B`

  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`

  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

// The preview reads the stored export, which the list never carries: a loose shape over the message
// transcript, tolerant of every message type the transfer format has produced.
const PreviewPart = Schema.Struct({
  type: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
})

const PreviewMessage = Schema.Struct({
  type: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  command: Schema.optional(Schema.String),
  content: Schema.optional(Schema.Array(PreviewPart)),
})

const PreviewExport = Schema.Struct({ messages: Schema.optional(Schema.Array(PreviewMessage)) })

type PreviewMessage = typeof PreviewMessage.Type

const messageLines = (message: PreviewMessage): string[] => {
  if (message.type === "shell") return [message.command ?? ""]

  // User, system and skill messages carry their text directly; assistant steps carry parts.
  if (message.type === "user" || message.type === "system" || message.type === "skill") return [message.text ?? ""]

  return (message.content ?? [])
    .map((part) => (part.type === "tool" ? `[${part.name ?? "tool"}]` : part.text ?? ""))
    .filter(Boolean)
}

const roleLabel = (type: string, language: ReturnType<typeof useLanguage>) =>
  language.t(`dialog.repository.preview.role.${type === "assistant" || type === "user" || type === "system" || type === "shell" || type === "skill" ? type : "other"}`)

type GalleryState = {
  status: "loading" | "ready" | "failed"
  entries: Entry[]
  message?: string
  search: string
  sort: SortKey
  view: ViewKey
  maximized: boolean
  importing?: string
}

const initial = (): GalleryState => ({
  status: "loading",
  entries: [],
  search: "",
  sort: "date",
  view: "grid",
  maximized: false,
})

/** The session repository gallery: every session published by any user, with a search and one-click import. */
export type RepositoryImportOptions = {
  /** Assigns imported sessions to this navigation group. */
  group?: string
  /** Runs after a successful import, once the gallery closes. */
  onImported?: (session: SessionInfo) => void
}

export function DialogRepository(props: {
  api: ServerApi
  conn: ServerConnection.Any
  directory: string
  options?: RepositoryImportOptions
}) {
  const dialog = useDialog()
  const language = useLanguage()
  const global = useGlobal()
  const queryClient = useQueryClient()
  const sessions = createProjectSessionActions()
  const [state, setState] = createStore(initial())

  const visible = createMemo(() => {
    const needle = state.search.trim().toLowerCase()

    const filtered = needle
      ? state.entries.filter(
          (entry) =>
            entry.title.toLowerCase().includes(needle) ||
            entry.author?.toLowerCase().includes(needle) ||
            entry.tags?.some((tag) => tag.toLowerCase().includes(needle)),
        )
      : state.entries

    const sort = state.sort

    return [...filtered].sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title)

      if (sort === "author") return (a.author ?? "").localeCompare(b.author ?? "") || a.title.localeCompare(b.title)

      if (sort === "project") return (a.project ?? "").localeCompare(b.project ?? "") || a.title.localeCompare(b.title)

      if (sort === "size") return (b.size ?? 0) - (a.size ?? 0)

      return b.publishedAt - a.publishedAt
    })
  })

  const published = (entry: Entry) => new Date(entry.publishedAt).toLocaleDateString()

  const load = () =>
    void props.api.experimental.repository
      .list()
      .then((data) => setState({ status: "ready", entries: data.entries }))
      .catch((cause: unknown) =>
        setState({
          status: "failed",
          entries: [],
          message: errorMessage(cause, language.t("dialog.repository.failed")),
        }),
      )

  createEffect(load)

  const deleteEntry = (entry: Entry) =>
    dialog.show(() => (
      <DialogDelete
        api={props.api}
        entry={entry}
        onDeleted={() => {
          load()
          showToast({
            variant: "success",
            icon: "circle-check",
            title: language.t("dialog.repository.deleted"),
            description: entry.title,
          })
        }}
      />
    ))

  const previewEntry = (entry: Entry) =>
    dialog.show(() => <DialogPreview api={props.api} entry={entry} />)

  const entryButtons = (entry: Entry) => (
    <div class="flex shrink-0 items-center gap-1">
      <Button type="button" variant="ghost-muted" onClick={() => previewEntry(entry)}>
        {language.t("dialog.repository.preview")}
      </Button>
      <Button
        type="button"
        variant="ghost-muted"
        disabled={state.importing !== undefined}
        onClick={() => importEntry(entry)}
      >
        {state.importing === entry.id ? language.t("dialog.repository.importing") : language.t("dialog.repository.import")}
      </Button>
      <Button type="button" variant="ghost-muted" onClick={() => deleteEntry(entry)}>
        {language.t("dialog.repository.delete")}
      </Button>
    </div>
  )

  const importEntry = (entry: Entry) => {
    if (state.importing) return

    setState({ importing: entry.id })
    const progress = showProgressToast(language.t("toast.repository.importing"))
    void props.api.experimental.repository
      .get({ id: entry.id })
      .then((full) =>
        // SAFETY: the import endpoint validates the transcript, including exports written by earlier releases.
        Schema.decodeUnknownPromise(Schema.Record(Schema.String, Schema.Json))(full.export).then(
          (payload) =>
            props.api.experimental.session.import({ ...payload, location: { directory: props.directory } } as Parameters<
              typeof props.api.experimental.session.import
            >[0]),
        ),
      )
      .then((session) => {
        progress.finish()
        dialog.close()
        sessions.openProjectSession(props.conn, props.directory, session)
        // The created event can miss this window; syncing and invalidating make the row appear
        // without a restart, and the caller places it where the gallery was opened from.
        const key = ServerConnection.key(props.conn)
        void global.serverCtx(key)?.data.session.sync(session.id)
        queryClient.invalidateQueries({ queryKey: ["home-sessions", key], exact: true })
        props.options?.onImported?.(session)
        showToast({
          variant: "success",
          icon: "circle-check",
          title: language.t("dialog.repository.imported"),
          description: entry.title,
        })
      })
      .catch((cause: unknown) => {
        progress.finish()
        setState({ importing: undefined })
        showToast({
          title: language.t("dialog.repository.import.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        })
      })
  }

  return (
    <Dialog
      class="repository-dialog"
      containerClass={state.maximized ? "repository-dialog--max" : undefined}
      size="large"
      fit
    >
      <DialogTitle>{language.t("dialog.repository.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3">
        <div class="flex items-center gap-2">
          <div class="min-w-0 flex-1">
            <TextInput
              type="text"
              value={state.search}
              onInput={(event) => setState({ search: event.currentTarget.value })}
              placeholder={language.t("dialog.repository.search")}
              aria-label={language.t("dialog.repository.search")}
            />
          </div>
          <Menu gutter={4}>
            <Menu.Trigger
              as={Button}
              type="button"
              variant="ghost-muted"
              class="shrink-0"
              icon="sliders"
              aria-label={language.t("dialog.repository.sort")}
            >
              {language.t(`dialog.repository.sort.${state.sort}`)}
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content class="min-w-[140px]">
                <Menu.RadioGroup
                  value={state.sort}
                  onChange={(value) => {
                    const sort = SORTS.find((item) => item === value)

                    if (sort) setState({ sort })
                  }}
                >
                  <For each={SORTS}>
                    {(key) => (
                      <Menu.RadioItem value={key}>{language.t(`dialog.repository.sort.${key}`)}</Menu.RadioItem>
                    )}
                  </For>
                </Menu.RadioGroup>
              </Menu.Content>
            </Menu.Portal>
          </Menu>
          <Menu gutter={4}>
            <Menu.Trigger
              as={Button}
              type="button"
              variant="ghost-muted"
              class="shrink-0"
              aria-label={language.t("dialog.repository.view")}
            >
              {language.t(`dialog.repository.view.${state.view}`)}
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content class="min-w-[120px]">
                <Menu.RadioGroup
                  value={state.view}
                  onChange={(value) => {
                    const view = VIEWS.find((item) => item === value)

                    if (view) setState({ view })
                  }}
                >
                  <For each={VIEWS}>
                    {(key) => (
                      <Menu.RadioItem value={key}>{language.t(`dialog.repository.view.${key}`)}</Menu.RadioItem>
                    )}
                  </For>
                </Menu.RadioGroup>
              </Menu.Content>
            </Menu.Portal>
          </Menu>
          <Button
            type="button"
            variant="ghost-muted"
            class="shrink-0"
            onClick={() => setState({ maximized: !state.maximized })}
          >
            {language.t(state.maximized ? "dialog.repository.restore" : "dialog.repository.maximize")}
          </Button>
        </div>
        <div
          class={
            state.maximized
              ? state.view === "grid"
                ? "grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3 min-h-0 flex-1 overflow-y-auto content-start"
                : "flex flex-col gap-1 min-h-0 flex-1 overflow-y-auto"
              : state.view === "grid"
                ? "grid grid-cols-1 gap-2 md:grid-cols-2 max-h-[40vh] min-h-0 overflow-y-auto content-start"
                : "flex flex-col gap-1 max-h-[40vh] min-h-0 overflow-y-auto"
          }
          data-scrollable
          data-slot="repository-list"
        >
          <Show
            when={state.status === "ready"}
            fallback={
              state.status === "loading" ? (
                <div class="flex items-center justify-center py-6 md:col-span-2">
                  <Loader />
                </div>
              ) : (
                <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4 md:col-span-2">
                  {state.message ?? language.t("dialog.repository.failed")}
                </p>
              )
            }
          >
            <Show
              when={visible().length > 0}
              fallback={
                <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4 md:col-span-2">
                  {language.t("dialog.repository.empty")}
                </p>
              }
            >
              <For each={visible()}>
                {(entry) => (
                  <Show
                    when={state.view === "grid"}
                    fallback={
                      <div class="flex min-w-0 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-v2-bg-surface-hover">
                        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span class="truncate text-[13px] font-medium leading-[var(--line-height-compact)]">
                            {entry.title}
                          </span>
                          <span class="truncate text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
                            {[entry.author, published(entry), entry.project, sizeLabel(entry.size)]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>
                        {entryButtons(entry)}
                      </div>
                    }
                  >
                    <div class="flex min-w-0 flex-col gap-1 rounded-md border border-v2-border-border-base p-2.5">
                      <span class="truncate text-[13px] font-medium leading-[var(--line-height-compact)]">
                        {entry.title}
                      </span>
                      <span class="truncate text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
                        {[entry.author, published(entry), entry.project, sizeLabel(entry.size)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <Show when={entry.tags && entry.tags.length > 0}>
                        <span class="truncate text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                          {entry.tags?.join(", ")}
                        </span>
                      </Show>
                      <div class="flex items-center justify-end gap-1 pt-0.5">{entryButtons(entry)}</div>
                    </div>
                  </Show>
                )}
              </For>
            </Show>
          </Show>
        </div>
        <div class="flex items-center justify-end pt-1">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}

function DialogDelete(props: { api: ServerApi; entry: Entry; onDeleted: () => void }) {
  const dialog = useDialog()
  const language = useLanguage()
  const [deleting, setDeleting] = createSignal(false)

  const del = () => {
    setDeleting(true)
    void props.api.experimental.repository
      .delete({ id: props.entry.id })
      .then(() => {
        dialog.close()
        props.onDeleted()
      })
      .catch((cause: unknown) => {
        setDeleting(false)
        showToast({
          title: language.t("dialog.repository.delete.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        })
      })
  }

  return (
    <Dialog fit>
      <DialogTitle>{language.t("dialog.repository.delete.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3">
        <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
          {language.t("dialog.repository.delete.confirm", { title: props.entry.title })}
        </p>
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="danger" disabled={deleting()} onClick={del}>
            {language.t("dialog.repository.delete")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}

type PreviewState = {
  status: "loading" | "ready" | "failed"
  view: "prompts" | "full"
  messages: readonly PreviewMessage[]
  message?: string
}

function DialogPreview(props: { api: ServerApi; entry: Entry }) {
  const language = useLanguage()

  const [state, setState] = createStore<PreviewState>({
    status: "loading",
    view: "prompts",
    messages: [],
    message: undefined,
  })

  createEffect(() => {
    void props.api.experimental.repository
      .get({ id: props.entry.id })
      .then((full) => setState({ status: "ready", messages: Schema.decodeUnknownSync(PreviewExport)(full.export).messages ?? [] }))
      .catch((cause: unknown) =>
        setState({ status: "failed", message: errorMessage(cause, language.t("dialog.repository.preview.failed")) }),
      )
  })

  const blocks = createMemo(() => {
    if (state.status !== "ready") return []

    const picked = state.view === "prompts" ? state.messages.filter((message) => message.type === "user") : state.messages

    return picked
      .map((message) => ({ type: message.type ?? "other", lines: messageLines(message) }))
      .filter((block) => block.lines.length > 0)
  })

  return (
    <Dialog size="x-large">
      <DialogHeader>
        <DialogTitle>{props.entry.title}</DialogTitle>
      </DialogHeader>
      <DialogBody class="flex min-h-0 flex-col gap-3">
        <div class="flex shrink-0 gap-1">
          <Button
            type="button"
            variant={state.view === "prompts" ? "contrast" : "ghost-muted"}
            onClick={() => setState({ view: "prompts" })}
          >
            {language.t("dialog.repository.preview.prompts")}
          </Button>
          <Button
            type="button"
            variant={state.view === "full" ? "contrast" : "ghost-muted"}
            onClick={() => setState({ view: "full" })}
          >
            {language.t("dialog.repository.preview.full")}
          </Button>
        </div>
        <Show
          when={state.status === "ready"}
          fallback={
            state.status === "loading" ? (
              <div class="flex items-center justify-center py-6">
                <Loader />
              </div>
            ) : (
              <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4">
                {state.message ?? language.t("dialog.repository.preview.failed")}
              </p>
            )
          }
        >
          <Show
            when={blocks().length > 0}
            fallback={
              <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4">
                {language.t("dialog.repository.preview.empty")}
              </p>
            }
          >
            <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1" data-scrollable>
              <For each={blocks()}>
                {(block) => (
                  <div class="flex flex-col gap-1">
                    <Show when={state.view === "full"}>
                      <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                        {roleLabel(block.type, language)}
                      </span>
                    </Show>
                    <span class="whitespace-pre-wrap text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-base">
                      {block.lines.join("\n")}
                    </span>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </DialogBody>
    </Dialog>
  )
}