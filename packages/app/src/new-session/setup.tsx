import { useDialog } from "@opencode/ui/context/dialog"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { useLanguage } from "@/runtime/i18n/language"
import { useTabs, type Tab } from "@/shell/tabs/tabs"
import { useTabGroups } from "@/shell/titlebar/tab-groups-ui"
import { useDirectoryPicker } from "@/workspaces/selection/picker"
import { DialogNewSession, type NewSessionSelection } from "./dialog"
import type { PromptProject } from "./project/selector"

/**
 * Opens the new-session dialog and applies its choice: a draft in the picked project carrying the typed name, and a
 * tab-group assignment that survives the draft's promotion. Used by every "New session" trigger.
 */
export function useNewSessionSetup() {
  const dialog = useDialog()
  const tabs = useTabs()
  const global = useGlobal()
  const tabGroups = useTabGroups()
  const language = useLanguage()
  const pickDirectory = useDirectoryPicker()

  return {
    open(conn: ServerConnection.Any, directory: string, activeTab?: Tab) {
      const server = ServerConnection.key(conn)
      const ctx = global.serverCtx(server)

      if (!ctx) return

      // The selected session's group becomes the default, so a new session continues where the reader is.
      const defaultGroup = activeTab ? tabGroups.manualGroupOf(activeTab) : undefined

      const projects = (): PromptProject[] => {
        const used = ctx.projects.used()
        const ids = new Set(used.map((project) => project.id))

        return [
          ...used.map((project) => ({ ...project, used: true })),
          ...ctx.projects.unique().filter((project) => !ids.has(project.id)).map((project) => ({ ...project, used: false })),
        ]
      }

      const addProject = () =>
        new Promise<string | undefined>((resolve) => {
          pickDirectory({
            server: conn,
            title: language.t("command.project.open"),
            onSelect: (result) => {
              const picked = Array.isArray(result) ? result[0] : result

              if (!picked) return resolve(undefined)
              void ctx.projects.add(picked).then(() => resolve(picked))
            },
          })
        })

      const confirm = async (selection: NewSessionSelection & { directory: string }) => {
        ctx.projects.touch(selection.directory)
        const tab = await tabs.newDraft({ server, directory: selection.directory, title: selection.title || undefined })

        if (selection.group.kind === "existing") tabGroups.assignTabToManualGroup(tab, selection.group.id)
        else if (selection.group.kind === "new") tabGroups.createManualGroup([tab], selection.group.name)
      }

      dialog.show(() => (
        <DialogNewSession
          projects={projects()}
          groups={tabGroups.manualGroups()}
          defaultDirectory={directory}
          defaultGroup={defaultGroup}
          onAddProject={addProject}
          onConfirm={confirm}
        />
      ))
    },
  }
}