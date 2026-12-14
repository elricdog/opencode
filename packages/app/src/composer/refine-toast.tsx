import { Toast, toaster } from "@opencode/ui/toast"
import { createRoot } from "solid-js"
import { createStore } from "solid-js/store"
import type { useLanguage } from "@/runtime/i18n/language"
import type { RefineProgress } from "./refine"

const MODE_LABELS = {
  "fix-language": "dialog.refine.fix",
  "rephrase-context": "dialog.refine.rephrase",
  "translate-en": "dialog.refine.translate",
}

/** The progress toast of the enhanced-prompt chain: one persistent toast, updated as each request starts. */
export function createRefineToast(language: ReturnType<typeof useLanguage>) {
  const [progress, setProgress] = createStore<RefineProgress>({ index: 0, total: 0, mode: undefined })
  let toast: { id: number; dispose: () => void } | undefined

  const dismiss = () => {
    if (!toast) return
    toaster.dismiss(toast.id)
    toast.dispose()
    toast = undefined
  }

  return {
    show(next: RefineProgress) {
      setProgress(next)

      if (toast) return
      let root: (() => void) | undefined

      const id = toaster.show(
        (props) => {
          // Sonner renders the content again when the toast resizes; the previous root must not leak.
          root?.()

          return createRoot((dispose) => {
            root = dispose

            return <RefineToast toastId={props.toastId} progress={progress} language={language} />
          })
        },
        { persistent: true },
      )

      toast = {
        id,
        dispose: () => {
          root?.()
          root = undefined
        },
      }
    },
    hide: dismiss,
  }
}

function RefineToast(props: { toastId: number; progress: RefineProgress; language: ReturnType<typeof useLanguage> }) {
  const title = () => {
    const mode = props.progress.mode

    return mode === undefined
      ? props.language.t("toast.refine.combined")
      : props.language.t("toast.refine.progress", {
          index: props.progress.index,
          total: props.progress.total,
          mode: props.language.t(MODE_LABELS[mode]),
        })
  }

  return (
    <Toast toastId={props.toastId}>
      <Toast.Content>
        <Toast.Title>{title()}</Toast.Title>
      </Toast.Content>
    </Toast>
  )
}