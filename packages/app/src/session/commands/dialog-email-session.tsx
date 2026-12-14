import { createSignal } from "solid-js"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { TextInput } from "@opencode/ui/text-input"
import { useDialog } from "@opencode/ui/context/dialog"
import { formatSessionTranscript } from "@opencode/session-ui/export/transcript"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { fetchSessionExport, sessionExportFilename, transcriptHtml } from "./export"

type Attachment = "none" | "markdown" | "pdf"

const base64 = (bytes: Uint8Array) => {
  let out = ""

  for (let index = 0; index < bytes.length; index += 0x8000) out += String.fromCharCode(...bytes.subarray(index, index + 0x8000))

  return btoa(out)
}

export function DialogEmailSession(props: { sessionID: string; title: string }) {
  const dialog = useDialog()
  const language = useLanguage()
  const platform = usePlatform()
  const serverSDK = useServerSDK()

  const [to, setTo] = createSignal("")
  const [subject, setSubject] = createSignal(props.title)
  const [attachment, setAttachment] = createSignal<Attachment>("markdown")
  const [sending, setSending] = createSignal(false)

  const loadTranscript = () =>
    fetchSessionExport({ sessionID: props.sessionID, api: serverSDK.api }).then((data) =>
      formatSessionTranscript(data.info, data.messages),
    )

  const attachmentsFor = async (kind: Attachment, markdown: string) => {
    if (kind === "none") return undefined

    if (kind === "markdown")
      return [
        {
          filename: sessionExportFilename({ id: props.sessionID, title: props.title }, "md"),
          content_type: "text/markdown",
          data_base64: base64(new TextEncoder().encode(markdown)),
        },
      ]

    return pdfAttachment(markdown)
  }

  // The SMI2000 gateway trims attachments that are not application/octet-stream; the filename keeps the extension.
  const pdfAttachment = async (markdown: string) => {
    if (!platform.printToPdf) throw new Error(language.t("dialog.email.pdf.unavailable"))

    const bytes = await platform.printToPdf(transcriptHtml(markdown, props.title))

    return [
      {
        filename: sessionExportFilename({ id: props.sessionID, title: props.title }, "pdf"),
        content_type: "application/octet-stream",
        data_base64: base64(bytes),
      },
    ]
  }

  const send = () => {
    const recipients = to()
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)

    if (recipients.length === 0) return

    setSending(true)
    void loadTranscript()
      .then(async (markdown) => {
        const attachments = await attachmentsFor(attachment(), markdown)

        await serverSDK.api.experimental.mail.send({
          to: recipients,
          subject: subject() || props.title,
          text: markdown,
          attachments,
          tag: "smiopencode",
        })
        dialog.close()
        showToast({
          variant: "success",
          icon: "circle-check",
          title: language.t("toast.session.email.sent.title"),
          description: language.t("toast.session.email.sent.description", { to: recipients.join(", ") }),
        })
      })
      .catch((cause: unknown) =>
        showToast({
          title: language.t("toast.session.email.failed.title"),
          description: errorMessage(cause, language.t("common.requestFailed")),
        }),
      )
      .finally(() => setSending(false))
  }

  return (
    <Dialog fit>
      <div class="flex flex-col self-stretch">
        <DialogHeader>
          <DialogTitleGroup title={language.t("dialog.email.title")} />
        </DialogHeader>
        <DialogBody class="flex flex-col gap-4 px-4">
          <div class="flex flex-col gap-2">
            <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
              {language.t("dialog.email.to")}
            </span>
            <TextInput
              type="text"
              value={to()}
              onInput={(event) => setTo(event.currentTarget.value)}
              placeholder={language.t("dialog.email.to.placeholder")}
              aria-label={language.t("dialog.email.to")}
            />
          </div>
          <div class="flex flex-col gap-2">
            <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
              {language.t("dialog.email.subject")}
            </span>
            <TextInput
              type="text"
              value={subject()}
              onInput={(event) => setSubject(event.currentTarget.value)}
              aria-label={language.t("dialog.email.subject")}
            />
          </div>
          <div class="flex flex-col gap-2">
            <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
              {language.t("dialog.email.attachment")}
            </span>
            <div class="flex items-center gap-2">
              {(["none", "markdown", "pdf"] as const).map((kind) => (
                <Button
                  type="button"
                  variant={attachment() === kind ? "contrast" : "ghost-muted"}
                  aria-pressed={attachment() === kind}
                  disabled={kind === "pdf" && !platform.printToPdf}
                  onClick={() => setAttachment(kind)}
                >
                  {language.t(`dialog.email.attach.${kind}`)}
                </Button>
              ))}
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" disabled={sending() || to().trim() === ""} onClick={send}>
            {language.t("dialog.email.send")}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  )
}