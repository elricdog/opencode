import { createSignal, onMount } from "solid-js"
import { Schema } from "effect"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { TextInput } from "@opencode/ui/text-input"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import type { ServerApi } from "@/runtime/server/api"
import { getFilename } from "@opencode/util/path"
import { showProgressToast } from "@/shell/notifications/progress-toast"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { fetchSessionExport, type SessionExportData } from "@/session/commands/export"

// The tag suggestion reads the transcript, which the export types describe as a union; a loose
// shape over user text and assistant text parts covers every message type worth prompting on.
const LoosePart = Schema.Struct({
  type: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
})

const LooseMessage = Schema.Struct({
  type: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  content: Schema.optional(Schema.Array(LoosePart)),
})

const tagPrompt = (data: SessionExportData, prompt: string) => {
  const messages = Schema.decodeUnknownSync(Schema.Array(LooseMessage))(data.messages)
  const lines: string[] = []

  for (const message of messages) {
    if (message.type === "user") lines.push(`User: ${message.text ?? ""}`)

    if (message.type === "assistant")
      for (const part of message.content ?? []) if (part.type === "text") lines.push(`Assistant: ${part.text ?? ""}`)
  }

  return `${prompt}\n\n${lines.join("\n").slice(0, 4000)}`
}

/** Publishes one session export to the repository: title, optional author and tags, then the export itself. */
export function DialogPublish(props: { api: ServerApi; sessionID: string; title: string }) {
  const dialog = useDialog()
  const language = useLanguage()
  const platform = usePlatform()

  const [title, setTitle] = createSignal(props.title)
  const [author, setAuthor] = createSignal("")
  const [tags, setTags] = createSignal("")
  const [publishing, setPublishing] = createSignal(false)
  const [suggesting, setSuggesting] = createSignal(false)

  // The machine name defaults the author; a typed author is never overwritten.
  onMount(() => {
    const machineName = platform.machineName

    if (!machineName) return

    void machineName().then((name) => {
      if (!author()) setAuthor(name)
    })
  })

  const publish = () => {
    const name = title().trim()

    if (!name) return

    setPublishing(true)
    const progress = showProgressToast(language.t("toast.repository.publishing.single"))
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
      .catch((cause: unknown) => {
        showToast({
          title: language.t("dialog.publish.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        })
      })
      .finally(() => {
        progress.finish()
        setPublishing(false)
      })
  }

  const suggestTags = () => {
    setSuggesting(true)
    void fetchSessionExport({ sessionID: props.sessionID, api: props.api })
      .then((data) =>
        props.api.experimental.generate.text({
          prompt: tagPrompt(data, language.t("dialog.publish.suggest.prompt")),
          model: data.info.model,
        }),
      )
      .then((result) => {
        const suggested = result.text
          .split(/[,\n]/)
          .map((tag) => tag.trim().replace(/^[-*#\s]+/, ""))
          .filter(Boolean)
          .slice(0, 6)
          .join(", ")

        if (suggested) setTags(suggested)
      })
      .catch((cause: unknown) => {
        showToast({
          title: language.t("dialog.publish.suggest.failed"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        })
      })
      .finally(() => setSuggesting(false))
  }

  return (
    <Dialog class="publish-dialog" fit>
      <DialogTitle>{language.t("dialog.publish.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.publish.name")}
          </span>
          <TextInput
            type="text"
            class="w-full"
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
            class="w-full"
            value={author()}
            onInput={(event) => setAuthor(event.currentTarget.value)}
            aria-label={language.t("dialog.publish.author")}
          />
        </div>
        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.publish.tags")}
          </span>
          <div class="flex items-center gap-2">
            <TextInput
              type="text"
              class="w-full min-w-0 flex-1"
              value={tags()}
              onInput={(event) => setTags(event.currentTarget.value)}
              aria-label={language.t("dialog.publish.tags")}
            />
            <Button
              type="button"
              variant="ghost-muted"
              class="shrink-0"
              disabled={suggesting()}
              onClick={suggestTags}
            >
              {language.t("dialog.publish.suggest")}
            </Button>
          </div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-1">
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