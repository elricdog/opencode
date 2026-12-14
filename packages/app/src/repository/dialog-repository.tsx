import { For, Show, createEffect, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { Schema } from "effect"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { TextInput } from "@opencode/ui/text-input"
import { Loader } from "@opencode/ui/loader"
import { useDialog } from "@opencode/ui/context/dialog"
import type { ExperimentalRepositoryListOutput } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import type { ServerApi } from "@/runtime/server/api"
import { ServerConnection } from "@/runtime/server/registry"
import { createProjectSessionActions } from "@/shell/tabs/project-sessions"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"

type Entry = ExperimentalRepositoryListOutput["entries"][number]

type GalleryState = {
  status: "loading" | "ready" | "failed"
  entries: Entry[]
  message?: string
  search: string
  importing?: string
}

const initial = (): GalleryState => ({ status: "loading", entries: [], search: "" })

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

    if (!needle) return state.entries

    return state.entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(needle) ||
        entry.author?.toLowerCase().includes(needle) ||
        entry.tags?.some((tag) => tag.toLowerCase().includes(needle)),
    )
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
        Schema.decodeUnknownPromise(Schema.Record(Schema.String, Schema.Json))(JSON.stringify(full.export)).then(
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
        <TextInput
          type="text"
          value={state.search}
          onInput={(event) => setState({ search: event.currentTarget.value })}
          placeholder={language.t("dialog.repository.search")}
          aria-label={language.t("dialog.repository.search")}
        />
        <div class="flex flex-col gap-1 max-h-[40vh] min-h-0 overflow-y-auto" data-scrollable data-slot="repository-list">
          <Show
            when={state.status === "ready"}
            fallback={
              state.status === "loading" ? (
                <div class="flex items-center justify-center py-6">
                  <Loader />
                </div>
              ) : (
                <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4">
                  {state.message ?? language.t("dialog.repository.failed")}
                </p>
              )
            }
          >
            <Show
              when={visible().length > 0}
              fallback={
                <p class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted py-4">
                  {language.t("dialog.repository.empty")}
                </p>
              }
            >
              <For each={visible()}>
                {(entry) => (
                  <div class="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-v2-bg-surface-hover">
                    <div class="flex flex-col min-w-0 flex-1">
                      <span class="text-[13px] leading-[var(--line-height-compact)] truncate">
                        {entry.title}
                      </span>
                      <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-muted truncate">
                        {[entry.author, published(entry)].filter(Boolean).join(" · ")}
                      </span>
                    </div>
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