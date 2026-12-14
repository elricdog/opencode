import { createSignal } from "solid-js"
import { usePlugin, type MountedSession } from "@opencode/plugin/gui"
import { showToast } from "@opencode/ui/toast"
import { noteSlug } from "./schema"

const base64 = (bytes: Uint8Array) => {
  let out = ""

  for (let index = 0; index < bytes.length; index += 0x8000) out += String.fromCharCode(...bytes.subarray(index, index + 0x8000))

  return btoa(out)
}

export function EmailDialog(props: { session: MountedSession; title: string; markdown: string; onClose: () => void }) {
  const ctx = usePlugin()
  const [to, setTo] = createSignal("")
  const [subject, setSubject] = createSignal(props.title)
  const [sending, setSending] = createSignal(false)

  const send = () => {
    const recipients = to()
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)

    if (recipients.length === 0) return

    setSending(true)

    void props.session.server.client.experimental.mail
      .send({
        to: recipients,
        subject: subject() || props.title,
        text: props.markdown,
        attachments: [
          {
            filename: `${noteSlug(props.title)}.md`,
            content_type: "text/markdown",
            data_base64: base64(new TextEncoder().encode(props.markdown)),
          },
        ],
        tag: "smiopencode",
      })
      .then(
        () => {
          showToast({ variant: "success", icon: "circle-check", title: ctx.t("email.sent") })
          props.onClose()
        },
        () => {
          setSending(false)
          showToast({ title: ctx.t("email.failed") })
        },
      )
  }

  return (
    <ctx.ui.Dialog
      title={ctx.t("email.title")}
      footer={
        <>
          <ctx.ui.Button variant="ghost-muted" onClick={props.onClose}>
            {ctx.t("email.cancel")}
          </ctx.ui.Button>
          <ctx.ui.Button variant="contrast" busy={sending()} disabled={to().trim() === ""} onClick={send}>
            {ctx.t("email.send")}
          </ctx.ui.Button>
        </>
      }
    >
      <div class="flex flex-col gap-3">
        <ctx.ui.TextInput
          label={ctx.t("email.to")}
          placeholder={ctx.t("email.to.placeholder")}
          value={to()}
          onInput={setTo}
          size="large"
        />
        <ctx.ui.TextInput label={ctx.t("email.subject")} value={subject()} onInput={setSubject} size="large" />
      </div>
    </ctx.ui.Dialog>
  )
}