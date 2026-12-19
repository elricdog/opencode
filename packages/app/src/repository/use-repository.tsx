import { useDialog } from "@opencode/ui/context/dialog"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { DialogPublish } from "./dialog-publish"
import { DialogRepository, type RepositoryImportOptions } from "./dialog-repository"

/**
 * The session repository surfaces: the gallery, opened from a project row so imports land in that project, and the
 * publish dialog, opened from the session menu for the open session.
 */
export function useRepository() {
  const dialog = useDialog()
  const global = useGlobal()

  return {
    gallery(conn: ServerConnection.Any, directory: string, options?: RepositoryImportOptions) {
      const api = global.serverCtx(ServerConnection.key(conn))?.sdk.api

      if (!api) return

      dialog.show(() => <DialogRepository api={api} conn={conn} directory={directory} options={options} />)
    },
    publish(server: ServerConnection.Key, sessionID: string, title: string) {
      const api = global.serverCtx(server)?.sdk.api

      if (!api) return

      dialog.show(() => <DialogPublish api={api} sessionID={sessionID} title={title} />)
    },
  }
}