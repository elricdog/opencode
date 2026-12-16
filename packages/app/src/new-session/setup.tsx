import { useDialog } from "@opencode/ui/context/dialog"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"
import { useSettingsSurface } from "@/settings/surface"
import { useTabs, type Tab } from "@/shell/tabs/tabs"
import { useTabGroups } from "@/shell/titlebar/tab-groups-ui"
import { useNavigationGroups } from "@/shell/navigation/groups-provider"
import { navigationKey } from "@/shell/navigation/model"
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
  const navigationGroups = useNavigationGroups()
  const language = useLanguage()
  const settings = useSettings()
  const surface = useSettingsSurface()
  const pickDirectory = useDirectoryPicker()

  return {
    open(conn: ServerConnection.Any, directory: string, activeTab?: Tab, groupId?: string) {
      const server = ServerConnection.key(conn)
      const ctx = global.serverCtx(server)

      if (!ctx) return

      // The new navigation keeps its groups in its own store; the titlebar's manual groups serve the old layout.
      const modern = () => settings.general.newNavigation()
      const groups = () => (modern() ? navigationGroups.groups() : tabGroups.manualGroups())

      // An explicit group (a sidebar context menu) wins; otherwise the selected session's group becomes the
      // default, so a new session continues where the reader is.
      const defaultGroup =
        groupId ??
        (activeTab && activeTab.type === "session"
          ? navigationGroups.groupOf(navigationKey(server, activeTab.sessionId))?.id
          : undefined)

      const projects = (): PromptProject[] => {
        const used = ctx.projects.used()
        const ids = new Set(used.map((project) => project.id))

        return [
          ...used.map((project) => ({ ...project, used: true })),
          ...ctx.projects.unique().filter((project) => !ids.has(project.id)).map((project) => ({ ...project, used: false })),
        ]
      }

      // Adding a project opens its edit panel, where name, icon, color, permissions and startup script live.
      const addProject = () =>
        new Promise<string | undefined>((resolve) => {
          pickDirectory({
            server: conn,
            title: language.t("command.project.open"),
            onSelect: (result) => {
              const picked = Array.isArray(result) ? result[0] : result

              if (!picked) return resolve(undefined)
              void ctx.projects.add(picked).then(() => {
                dialog.close()
                surface.openProject({ server, project: picked })
                resolve(undefined)
              })
            },
          })
        })

      const confirm = async (selection: NewSessionSelection & { directory: string }) => {
        ctx.projects.touch(selection.directory)

        // The modern store keys groups by session, so the choice rides on the draft until it promotes.
        const group = modern() && selection.group.kind !== "none" ? selection.group : undefined

        const tab = await tabs.newDraft({
          server,
          directory: selection.directory,
          title: selection.title || undefined,
          group,
        })

        if (modern()) return

        if (selection.group.kind === "existing") tabGroups.assignTabToManualGroup(tab, selection.group.id)
        else if (selection.group.kind === "new") tabGroups.createManualGroup([tab], selection.group.name)
      }

      dialog.show(() => (
        <DialogNewSession
          projects={projects()}
          groups={groups()}
          defaultDirectory={directory}
          defaultGroup={defaultGroup}
          onAddProject={addProject}
          onConfirm={confirm}
        />
      ))
    },
  }
}