import { useLocation } from "@solidjs/router"
import { toaster } from "@opencode/ui/toast"
import { createSignal, onCleanup, untrack } from "solid-js"
import { Option, Schema } from "effect"
import { useLanguage } from "@/runtime/i18n/language"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { usePlatform } from "@/runtime/platform/platform"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { getDirectory } from "@opencode/util/path"
import { errorMessage } from "@/shell/layout/helpers"
import { showToast } from "@/shell/notifications/toast"
import { createProjectSessionActions } from "@/shell/tabs/project-sessions"
import {
  INITIAL_PROJECT_IMPORT_STATE,
  selectProjectImporting,
  transitionProjectImport,
  type ProjectImportEffect,
  type ProjectImportEvent,
  type ProjectImportTarget,
} from "./import-machine"

/**
 * The import flow shared by every surface that offers it: the Home project menu, the session
 * command palette entry and a transcript dropped on a project row. One import runs at a time; an
 * upload the owner outlives (`disposed`) still lands, and reports, without taking over the window.
 */
export function useProjectImport() {
  const location = useLocation()
  const platform = usePlatform()
  const language = useLanguage()
  const global = useGlobal()
  const sessions = createProjectSessionActions()

  const currentPath = () => location.pathname + location.search
  const [importState, setImportState] = createSignal(INITIAL_PROJECT_IMPORT_STATE)

  // The picker reopens where the last import read from, so repeating an import skips the folder walk.
  const [lastDirectory, setLastDirectory] = persisted(
    Persist.global("session-import-directory"),
    Schema.Struct({ directory: Schema.String }),
    { directory: "" },
  )

  let pendingToast: number | undefined

  const dispatchImport = (event: ProjectImportEvent) => {
    const previous = untrack(importState)
    const next = transitionProjectImport(previous, event)

    if (next.state !== previous) setImportState(next.state)
    next.effects.forEach((effect) =>
      Promise.try(() => runImport(effect)).catch((cause: unknown) => console.error("[project.import]", cause)),
    )
  }

  function runImport(effect: ProjectImportEffect) {
    if (effect.type === "picker.open") {
      // Keep only the files: the picker releases its read access once the callback returns, not after the uploads.
      const picked: File[] = []

      if (!platform.openAttachmentPickerDialog)
        return dispatchImport({ type: "picker.closed", attempt: effect.attempt, files: [] })
      // No extension filter: the upload validates the transcript, so any file may be picked.
      void platform
        .openAttachmentPickerDialog(
          {
            title: language.t("command.session.import"),
            multiple: true,
            defaultPath: lastDirectory.directory === "" ? undefined : lastDirectory.directory,
          },
          async (file) => {
            picked.push(file)
          },
        )
        .then(
          () => {
            const directory = getDirectory(picked.at(0) ? platform.getPathForFile?.(picked[0]) : undefined)

            if (directory) setLastDirectory({ directory })
            dispatchImport({ type: "picker.closed", attempt: effect.attempt, files: picked })
          },
          (cause: unknown) => dispatchImport({ type: "picker.failed", attempt: effect.attempt, cause }),
        )

      return
    }

    if (effect.type === "upload.start") {
      void upload(effect.target, effect.file).then(
        (session) =>
          dispatchImport({
            type: "import.succeeded",
            attempt: effect.attempt,
            target: effect.target,
            session,
            currentPath: untrack(currentPath),
          }),
        (cause: unknown) => dispatchImport({ type: "import.failed", attempt: effect.attempt, cause }),
      )

      return
    }

    if (effect.type === "toast.pending.show") {
      pendingToast = showToast({
        variant: "loading",
        title: language.t("toast.session.import.pending"),
        persistent: true,
      })

      return
    }

    if (effect.type === "toast.pending.dismiss") {
      if (pendingToast !== undefined) toaster.dismiss(pendingToast)
      pendingToast = undefined

      return
    }

    if (effect.type === "toast.failed")
      return showToast({
        title: language.t("common.requestFailed"),
        description: errorMessage(effect.cause, language.t("common.requestFailed")),
      })

    if (effect.type === "toast.summary")
      return showToast({
        variant: "success",
        icon: "circle-check",
        title: language.t("toast.session.import.summary.title"),
        description: language.t("toast.session.import.summary.description", {
          success: effect.success,
          failed: effect.failed,
        }),
      })

    if (effect.type === "session.open")
      return sessions.openProjectSession(effect.target.conn, effect.target.worktree, effect.session)
    untrack(() => global.serverCtx(ServerConnection.key(effect.target.conn)))?.data.session.remember(effect.session)
  }

  async function upload(target: ProjectImportTarget, file: File) {
    const data = await Schema.decodeUnknownPromise(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))(
      await file.text(),
    )

    // The export carries { info, messages }; the endpoint validates the transcript deeper.
    const exported = Schema.decodeUnknownOption(
      Schema.Struct({ info: Schema.Record(Schema.String, Schema.Json), messages: Schema.Array(Schema.Json) }),
    )(data)

    if (Option.isNone(exported)) throw new Error(language.t("session.import.invalid"))

    const ctx = untrack(() => global.serverCtx(ServerConnection.key(target.conn)))

    if (!ctx) throw new Error(language.t("common.requestFailed"))
    const api = ctx.sdk.api.experimental.session

    // SAFETY: the import endpoint validates the transcript, including exports written by earlier releases.
    return api.import({ ...data, location: { directory: target.worktree } } as Parameters<typeof api.import>[0])
  }

  onCleanup(() => dispatchImport({ type: "disposed" }))

  return {
    canImportSession: !!platform.openAttachmentPickerDialog,
    importingSession: () => selectProjectImporting(importState()),
    importSession(conn: ServerConnection.Any, worktree: string) {
      dispatchImport({
        type: "import.requested",
        target: { conn, worktree, originPath: currentPath() },
      })
    },
    /** A transcript already in hand (dropped on a project row, imported from the shell menu): skip the picker, upload it. */
    importFile(conn: ServerConnection.Any, worktree: string, file: File) {
      dispatchImport({
        type: "import.files",
        target: { conn, worktree, originPath: currentPath() },
        files: [file],
      })
    },
  }
}