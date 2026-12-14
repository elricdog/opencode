import { For, Show, createEffect, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { Schema } from "effect"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { TextInput } from "@opencode/ui/text-input"
import { Loader } from "@opencode/ui/loader"
import { Menu } from "@opencode/ui/menu"
import { useDialog } from "@opencode/ui/context/dialog"
import type { ExperimentalRepositoryListOutput } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import type { ServerApi } from "@/runtime/server/api"
import { ServerConnection } from "@/runtime/server/registry"
import { createProjectSessionActions } from "@/shell/tabs/project-sessions"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"

type Entry = ExperimentalRepositoryListOutput["entries"][number]

type SortKey = "date" | "title" | "author" | "project" | "size"

const SORTS: SortKey[] = ["date", "title", "author", "project", "size"]

const sizeLabel = (size: number | undefined) => {
  if (size === undefined) return undefined

  if (size < 1024) return `${size} B`

  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`

  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

type GalleryState = {
  status: "loading" | "ready" | "failed"
  entries: Entry[]
  message?: string
  search: string
  sort: SortKey
  importing?: string
}

const initial = (): GalleryState => ({ status: "loading", entries: [], search: "", sort: "date" })

/** The session repository gallery: every session published by any user, with a search and one-click import. */
export function DialogRepository(props: {
  api: ServerApi
  conn: ServerConnection.Any
  directory: string
}) {
  const dialog = useDialog()
  const language = useLanguage()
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

  createEffect(() => {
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
  })

  const importEntry = (entry: Entry) => {
    if (state.importing) return

    setState({ importing: entry.id })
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
        dialog.close()
        sessions.openProjectSession(props.conn, props.directory, session)
        showToast({
          variant: "success",
          icon: "circle-check",
          title: language.t("dialog.repository.imported"),
          description: entry.title,
        })
      })
      .catch((cause: unknown) => {
        setState({ importing: undefined })
        showToast({
          title: language.t("dialog.repository.import.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        })
      })
  }

  return (
    <Dialog class="repository-dialog">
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
        </div>
        <div
          class="grid grid-cols-1 gap-2 md:grid-cols-2 max-h-[40vh] min-h-0 overflow-y-auto content-start"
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
                  <div class="flex min-w-0 flex-col gap-1 rounded-md border border-v2-border-border-base p-2.5">
                    <span class="truncate text-[13px] font-medium leading-[var(--line-height-compact)]">
                      {entry.title}
                    </span>
                    <span class="truncate text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
                      {[entry.author, published(entry), entry.project, sizeLabel(entry.size)].filter(Boolean).join(" · ")}
                    </span>
                    <Show when={entry.tags && entry.tags.length > 0}>
                      <span class="truncate text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                        {entry.tags?.join(", ")}
                      </span>
                    </Show>
                    <div class="flex justify-end pt-0.5">
                      <Button
                        type="button"
                        variant="ghost-muted"
                        disabled={state.importing !== undefined}
                        onClick={() => importEntry(entry)}
                      >
                        {state.importing === entry.id
                          ? language.t("dialog.repository.importing")
                          : language.t("dialog.repository.import")}
                      </Button>
                    </div>
                  </div>
                )}
              </For>
            </Show>
          </Show>
        </div>
        <div class="flex items-center justify-end">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}