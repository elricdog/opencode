import { createSignal } from "solid-js"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { Switch } from "@opencode/ui/switch"
import { TextInput } from "@opencode/ui/text-input"
import { useDialog } from "@opencode/ui/context/dialog"
import { formatSessionTranscript } from "@opencode/session-ui/export/transcript"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { showToast } from "@/shell/notifications/toast"
import { errorMessage } from "@/shell/layout/helpers"
import { fetchSessionExport, sessionExportFilename } from "./export"

const base64 = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let out = ""

  for (let index = 0; index < bytes.length; index += 0x8000) out += String.fromCharCode(...bytes.subarray(index, index + 0x8000))

  return btoa(out)
}

export function DialogEmailSession(props: { sessionID: string; title: string }) {
  const dialog = useDialog()
  const language = useLanguage()
  const serverSDK = useServerSDK()

  const [to, setTo] = createSignal("")
  const [subject, setSubject] = createSignal(props.title)
  const [attach, setAttach] = createSignal(true)
  const [sending, setSending] = createSignal(false)

  const loadTranscript = () =>
    fetchSessionExport({ sessionID: props.sessionID, api: serverSDK.api }).then((data) =>
      formatSessionTranscript(data.info, data.messages),
    )

  const send = () => {
    const recipients = to()
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)

    if (recipients.length === 0) return

    setSending(true)
    void loadTranscript()
      .then(async (markdown) => {
        const filename = sessionExportFilename({ id: props.sessionID, title: props.title }, "md")

        await serverSDK.api.experimental.mail.send({
          to: recipients,
          subject: subject() || props.title,
          text: markdown,
          attachments: attach()
            ? [{ filename, content_type: "text/markdown", data_base64: base64(markdown) }]
            : undefined,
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
    <Dialog class="email-dialog">
      <DialogTitle>{language.t("dialog.email.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-4">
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
        <Switch hideLabel checked={attach()} onChange={setAttach}>
          {language.t("dialog.email.attach")}
        </Switch>
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" disabled={sending() || to().trim() === ""} onClick={send}>
            {language.t("dialog.email.send")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}