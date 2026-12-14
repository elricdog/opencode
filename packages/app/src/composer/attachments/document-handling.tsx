import { createSignal } from "solid-js"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"

export type DocumentHandling = "extract" | "attach"

/** One question per document batch: extract now, or attach and let the server extract on send. */
export function useDocumentHandling() {
  const dialog = useDialog()

  return () =>
    new Promise<DocumentHandling | undefined>((resolve) => {
      dialog.show(() => (
        <DialogDocumentHandling
          onChoose={(handling) => {
            dialog.close()
            resolve(handling)
          }}
          onCancel={() => resolve(undefined)}
        />
      ))
    })
}

function DialogDocumentHandling(props: { onChoose: (handling: DocumentHandling) => void; onCancel: () => void }) {
  const dialog = useDialog()
  const language = useLanguage()
  const [handling, setHandling] = createSignal<DocumentHandling>("attach")

  return (
    <Dialog fit>
      <div class="flex flex-col self-stretch">
        <DialogHeader>
          <DialogTitleGroup title={language.t("dialog.document.title")} />
        </DialogHeader>
        <DialogBody class="flex flex-col gap-4 px-4">
          <div class="flex items-center gap-2">
            <Button
              type="button"
              variant={handling() === "extract" ? "contrast" : "ghost-muted"}
              aria-pressed={handling() === "extract"}
              onClick={() => setHandling("extract")}
            >
              {language.t("dialog.document.extract")}
            </Button>
            <Button
              type="button"
              variant={handling() === "attach" ? "contrast" : "ghost-muted"}
              aria-pressed={handling() === "attach"}
              onClick={() => setHandling("attach")}
            >
              {language.t("dialog.document.attach")}
            </Button>
          </div>
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t(handling() === "extract" ? "dialog.document.extractHint" : "dialog.document.attachHint")}
          </span>
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost-muted"
            onClick={() => {
              dialog.close()
              props.onCancel()
            }}
          >
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" onClick={() => props.onChoose(handling())}>
            {language.t("dialog.document.confirm")}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  )
}