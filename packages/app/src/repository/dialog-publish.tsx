import { createSignal } from "solid-js"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { TextInput } from "@opencode/ui/text-input"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import type { ServerApi } from "@/runtime/server/api"
import { getFilename } from "@opencode/util/path"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { fetchSessionExport } from "@/session/commands/export"

/** Publishes one session export to the repository: title, optional author and tags, then the export itself. */
export function DialogPublish(props: { api: ServerApi; sessionID: string; title: string }) {
  const dialog = useDialog()
  const language = useLanguage()

  const [title, setTitle] = createSignal(props.title)
  const [author, setAuthor] = createSignal("")
  const [tags, setTags] = createSignal("")
  const [publishing, setPublishing] = createSignal(false)

  const publish = () => {
    const name = title().trim()

    if (!name) return

    setPublishing(true)
    void fetchSessionExport({ sessionID: props.sessionID, api: props.api })
      .then((data) =>
        props.api.experimental.repository.publish({
          title: name,
          author: author().trim() || undefined,
          tags: tags()
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
          project: getFilename(data.info.location.directory),
          size: new TextEncoder().encode(JSON.stringify(data)).length,
          export: data,
        }),
      )
      .then(() => {
        dialog.close()
        showToast({
          variant: "success",
          icon: "circle-check",
          title: language.t("dialog.publish.published"),
          description: name,
        })
      })
      .catch((cause: unknown) =>
        showToast({
          title: language.t("dialog.publish.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        }),
      )
      .finally(() => setPublishing(false))
  }

  return (
    <Dialog class="publish-dialog">
      <DialogTitle>{language.t("dialog.publish.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.publish.name")}
          </span>
          <TextInput
            type="text"
            value={title()}
            onInput={(event) => setTitle(event.currentTarget.value)}
            aria-label={language.t("dialog.publish.name")}
          />
        </div>
        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.publish.author")}
          </span>
          <TextInput
            type="text"
            value={author()}
            onInput={(event) => setAuthor(event.currentTarget.value)}
            aria-label={language.t("dialog.publish.author")}
          />
        </div>
        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.publish.tags")}
          </span>
          <TextInput
            type="text"
            value={tags()}
            onInput={(event) => setTags(event.currentTarget.value)}
            aria-label={language.t("dialog.publish.tags")}
          />
        </div>
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" disabled={publishing() || title().trim() === ""} onClick={publish}>
            {language.t("dialog.publish.publish")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}