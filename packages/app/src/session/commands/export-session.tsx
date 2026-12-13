import { createSimpleContext } from "@opencode/ui/context"
import { useDialog } from "@opencode/ui/context/dialog"
import { createSignal, onCleanup, untrack } from "solid-js"
import { formatSessionTranscript } from "@opencode/session-ui/export/transcript"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useGlobal } from "@/runtime/server/runtime"
import { showToast } from "@/shell/notifications/toast"
import { DialogExportOptions } from "./dialog-export-options"
import { fetchSessionExport, saveSessionExport, saveSessionText, sessionExportFilename, transcriptHtml } from "./export"
import {
  createSessionExportState,
  selectSessionExporting,
  transitionSessionExport,
  type SessionExportEffect,
  type SessionExportEvent,
  type SessionExportTarget,
} from "./export-machine"

const EXTENSIONS = { json: "json", markdown: "md", pdf: "pdf" } as const

/** Runs session exports for its owner's lifetime; leaving the owner aborts the fetches still paging. */
export function createSessionExporter() {
  const global = useGlobal()
  const language = useLanguage()
  const platform = usePlatform()
  const dialog = useDialog()
  const [exportState, setExportState] = createSignal(createSessionExportState())
  const fetches = new Map<number, AbortController>()

  const dispatch = (event: SessionExportEvent) => {
    const previous = untrack(exportState)
    const next = transitionSessionExport(previous, event)

    if (next.state !== previous) setExportState(next.state)
    next.effects.forEach((effect) =>
      Promise.try(() => run(effect)).catch((cause: unknown) => console.error("[session.export]", cause)),
    )
  }

  const failed = (attempt: number, target: SessionExportTarget) => (cause: unknown) =>
    dispatch({
      type: "export.failed",
      attempt,
      target,
      message: cause instanceof Error ? cause.message : undefined,
    })

  function run(effect: SessionExportEffect) {
    if (effect.type === "export.fetch") {
      const api = untrack(() => global.serverCtx(effect.target.server))?.sdk.api

      if (!api) return dispatch({ type: "export.failed", attempt: effect.attempt, target: effect.target })

      const controller = new AbortController()
      fetches.set(effect.attempt, controller)

      const load = effect.options.sanitize
        ? api.experimental.session.export({ sessionID: effect.target.sessionID, sanitize: true })
        : fetchSessionExport({ sessionID: effect.target.sessionID, api, signal: controller.signal })

      void load
        .finally(() => fetches.delete(effect.attempt))
        .then(
          (data) =>
            dispatch({
              type: "export.fetched",
              attempt: effect.attempt,
              target: effect.target,
              options: effect.options,
              data,
            }),
          failed(effect.attempt, effect.target),
        )

      return
    }

    if (effect.type === "export.abort") {
      fetches.get(effect.attempt)?.abort()
      fetches.delete(effect.attempt)

      return
    }

    if (effect.type === "export.save") {
      const options = effect.options
      const filename = sessionExportFilename(effect.data.info, EXTENSIONS[options.format])

      const markdown = () =>
        formatSessionTranscript(effect.data.info, effect.data.messages, options.thinking, options.tools)

      void Promise.try(() => {
        if (options.format === "json") return saveSessionExport(filename, effect.data, platform)

        if (options.format === "markdown") return saveSessionText(filename, markdown(), platform)

        if (!platform.exportPdf) throw new Error(language.t("dialog.export.pdf.unavailable"))

        return platform.exportPdf(
          { defaultPath: filename },
          transcriptHtml(markdown(), effect.data.info.title ?? effect.data.info.id),
        )
      }).then(
        (saved) => dispatch({ type: "export.saved", attempt: effect.attempt, target: effect.target, filename, saved }),
        failed(effect.attempt, effect.target),
      )

      return
    }

    if (effect.type === "toast.exported") {
      showToast({
        variant: "success",
        icon: "circle-check",
        title: language.t("toast.session.export.success.title"),
        description: language.t("toast.session.export.success.description", { filename: effect.filename }),
      })

      return
    }

    if (effect.type === "toast.summary") {
      showToast({
        variant: "success",
        icon: "circle-check",
        title: language.t("toast.session.export.summary.title"),
        description: language.t("toast.session.export.summary.description", {
          success: effect.success,
          failed: effect.failed,
        }),
      })

      return
    }

    showToast({
      variant: "error",
      title: language.t("toast.session.export.failed.title"),
      description: effect.message ?? language.t("toast.session.export.failed.description"),
    })
  }

  onCleanup(() => dispatch({ type: "disposed" }))

  return {
    export: (target: SessionExportTarget) => {
      dialog.show(() => (
        <DialogExportOptions
          onConfirm={(options) => {
            dialog.close()
            dispatch({ type: "export.requested", target, options })
          }}
        />
      ))
    },
    /** One options dialog for the whole batch, then one file per session in order. */
    exportMany: (targets: SessionExportTarget[]) => {
      if (targets.length === 0) return

      dialog.show(() => (
        <DialogExportOptions
          onConfirm={(options) => {
            dialog.close()
            dispatch({ type: "export.bulk-requested", targets, options })
          }}
        />
      ))
    },
    exporting: (target: SessionExportTarget) => selectSessionExporting(exportState(), target),
  }
}

/** One exporter for the session screen, so /export and the header menu share each session's export. */
export const { use: useSessionExporter, provider: SessionExportProvider } = createSimpleContext({
  name: "SessionExport",
  gate: false,
  init: createSessionExporter,
})
