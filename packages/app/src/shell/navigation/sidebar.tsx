import { createEffect, createMemo, createSignal, onCleanup, Show, startTransition, type JSX } from "solid-js"
import { Schema } from "effect"
import { Button } from "@opencode/ui/button"
import { useDialog, useDialogLayer } from "@opencode/ui/context/dialog"
import { Dialog, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Menu } from "@opencode/ui/menu"
import { Tooltip } from "@opencode/ui/tooltip"
import { displayName } from "@opencode/ui/project-avatar"
import { uuid } from "@opencode/util/uuid"
import { useLanguage } from "@/runtime/i18n/language"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { usePlatform } from "@/runtime/platform/platform"
import { useGlobal } from "@/runtime/server/runtime"
import { useSettings } from "@/settings/model"
import { useSettingsSurface } from "@/settings/surface"
import { createProjectSessionActions } from "@/shell/tabs/project-sessions"
import { useTabs } from "@/shell/tabs/tabs"
import { useNewSessionSetup } from "@/new-session/setup"
import { useProjectImport } from "@/home/projects/import-session"
import { useRepository } from "@/repository/use-repository"
import { showToast } from "@/shell/notifications/toast"
import type { InboxEntry } from "@/shell/titlebar/inbox-model"
import { usePins } from "@/shell/titlebar/pinned-area"
import { nextManualGroupColor, nextManualGroupNumber } from "@/shell/titlebar/tab-groups"
import {
  draftKey,
  EMPTY_NAVIGATION_FILTERS,
  navigationKey,
  type NavigationFilters,
  type NavigationKey,
  type NavSession,
  type RowKey,
  type Section,
  type SessionRow,
} from "./model"
import { createAutoArchive, createNavigationArchive } from "./archive"
import type { NavigationGroupsStore } from "./groups"
import {
  createSidebarMultiSelectEnabled,
  setSidebarSelectionMode,
  sidebarSelectionMode,
} from "@/shell/titlebar/sidebar-selection"
import { NavigationList } from "./list"
import { DialogMoveSession } from "./move-session"
import { createNavigationContextUsage } from "./context-usage"
import { NavigationSearchField } from "./navigation-search"
import { NavigationViewMenu } from "./view-menu"
import { NavigationRowActionButtons, toggleRowAction } from "./row-actions"
import { layoutLines, shownLayout } from "./row-layout"
import { createNavigationSource } from "./source"
import { localeWeekStart, navigationView } from "./view"

const FiltersSchema = Persistence.struct({
  status: Persistence.array(Schema.String),
  server: Persistence.array(Schema.String),
  project: Persistence.array(Schema.String),
})

const SessionsViewSchema = Persistence.struct({
  collapsed: Persistence.record(Schema.Boolean),
  expanded: Persistence.record(Schema.Number),
  filters: FiltersSchema,
})

/**
 * What New navigation shares across one window in both modes: the source, the Inbox entry of each session, the
 * announcements' live region text, and auto-archive. Create it once per window while New navigation is on.
 */
export function createNavigationWindow() {
  const global = useGlobal()
  const servers = useServers()
  const source = createNavigationSource()

  const [announcement, setAnnouncement] = createSignal("")

  // Index rows already are Inbox entries; subagents and older pins are built from the loaded session.
  const entryOf = (key: NavigationKey): InboxEntry | undefined => {
    const indexed = source.inbox.byKey().get(key)

    if (indexed) return indexed

    const item = source.sessions().find((session) => session.key === key)

    const ctx = item && global.serverCtx(item.server)

    const session = item && ctx?.data.session.get(item.id)

    const conn = item && servers.visible.find((value) => ServerConnection.key(value) === item.server)

    if (!item || !ctx || !session || !conn) return

    return { key, conn, server: item.server, ctx, session, status: "ready", since: undefined }
  }

  // The same text twice in a row is announced again.
  const announce = (text: string) => {
    setAnnouncement("")
    queueMicrotask(() => setAnnouncement(text))
  }

  createAutoArchive({ source, entryOf, announce })

  return { source, entryOf, announce, announcement }
}

export type NavigationWindow = ReturnType<typeof createNavigationWindow>

/** The window's one live region for New navigation announcements. */
export function NavigationAnnouncer(props: { navigation: NavigationWindow }) {
  return (
    <span class="sr-only" role="status" aria-atomic="true" data-slot="navigation-announcer">
      {props.navigation.announcement()}
    </span>
  )
}

/**
 * New navigation's Sessions mode: the source and view feed the list, and its actions go to the
 * existing paths (tabs, pins, the shared manual groups, the Inbox's rename and delete). Collapsed sections and Show
 * more are kept per window. Runs under the Pins provider.
 */
export function NavigationSessions(props: {
  navigation: NavigationWindow
  groups: NavigationGroupsStore
  onNewSession: () => void
  /** The shell's own sidebar buttons, shown after New session. */
  actions?: JSX.Element
}) {
  const settings = useSettings()
  const language = useLanguage()
  const tabs = useTabs()
  const pins = usePins()
  const global = useGlobal()
  const platform = usePlatform()
  const settingsSurface = useSettingsSurface()
  const sidebarMultiSelect = createSidebarMultiSelectEnabled()
  const projectActions = createProjectSessionActions()
  const source = props.navigation.source
  const entryOf = props.navigation.entryOf
  const contextUsage = createNavigationContextUsage()

  const projectOf = (server: ServerConnection.Key, projectID: string) =>
    global
      .serverCtx(server)
      ?.projects.list()
      .find((project) => project.id === projectID)

  const [state, setState] = persisted(Persist.window("navigation.sessions"), SessionsViewSchema, {
    collapsed: {},
    expanded: {},
    filters: { status: [], server: [], project: [] },
  })

  // The search query is transient; the filters persist per window with the collapsed sections.
  const [query, setQuery] = createSignal("")

  const weekStart = localeWeekStart(navigator.language)

  const view = createMemo(() =>
    navigationView(
      {
        sessions: source.sessions(),
        drafts: source.drafts(),
        pins: source.pins(),
        groups: props.groups.state(),
        selected: source.selected(),
        open: source.open(),
        now: source.now(),
        weekStart,
        servers: source.servers(),
        projects: source.projects(),
        view: { collapsed: state.collapsed, expanded: state.expanded },
        hiddenUntilReply: source.hiddenUntilReply(),
        query: query(),
        filters: state.filters,
      },
      settings.navigation.get(),
    ),
  )

  // Git info is not stored on the session, so load it for every rendered row while the row layout shows a branch.
  createEffect(() => {
    const layout = shownLayout(settings.navigation.get())

    if (!layout) return

    const lines = layoutLines(layout)

    const entries = view().sections.flatMap((section) =>
      section.rows.flatMap((row) => {
        const entry = row.kind === "session" ? entryOf(row.session.key) : undefined

        return entry ? [entry] : []
      }),
    )

    if (lines.some((line) => line.includes("branch"))) source.inbox.loadBranches(entries)

    // The Context item's occupancy loads the same way: only for rendered rows, cached until a step moves it.
    if (lines.some((line) => line.includes("context"))) contextUsage.load(entries)
  })

  const refOf = (key: NavigationKey) => {
    const item = source.sessions().find((session) => session.key === key)

    return item && { server: item.server, sessionId: item.id }
  }

  const open = (key: RowKey) => {
    const draft = tabs.visible.find((tab) => tab.type === "draft" && draftKey(tab.draftID) === key)

    if (draft) return tabs.select(draft)

    const entry = entryOf(key)

    if (!entry) return

    void startTransition(() => {
      // Sessions mode lists sessions, not tabs: select the session as the inbox does, without adding a tab.
      tabs.select({ type: "session", server: entry.server, sessionId: entry.session.id })
      entry.ctx.projects.touch(
        entry.ctx.projects.forSession(entry.session)?.worktree ?? entry.session.location.directory,
      )
    })
  }

  const archive = createNavigationArchive({
    source,
    entryOf,
    view,
    select: (key) => open(key),
    announce: props.navigation.announce,
  })

  const titleOf = (key: NavigationKey) => source.sessions().find((session) => session.key === key)?.title ?? ""

  const pin = (key: NavigationKey, pinned: boolean) => {
    const ref = refOf(key)

    if (!ref) return

    if (pinned) pins.pin(ref)

    if (!pinned) pins.unpin(ref)
    props.navigation.announce(
      language.t(pinned ? "navigation.announce.pinned" : "navigation.announce.unpinned", { title: titleOf(key) }),
    )
  }

  const markRead = (key: NavigationKey, read: boolean) => {
    const entry = entryOf(key)

    if (!entry) return

    if (read) source.inbox.markViewed(entry)

    if (!read) entry.ctx.notification.session.markUnread(entry.session.id)
    props.navigation.announce(
      language.t(read ? "navigation.announce.markedRead" : "navigation.announce.markedUnread", {
        title: titleOf(key),
      }),
    )
  }

  const markSectionRead = (keys: NavigationKey[], read: boolean) => {
    const entries = keys.flatMap((key) => entryOf(key) ?? [])

    entries.forEach((entry) => {
      if (read) return source.inbox.markViewed(entry)

      entry.ctx.notification.session.markUnread(entry.session.id)
    })
    props.navigation.announce(
      language.plural(
        read ? "navigation.announce.markedAllRead" : "navigation.announce.markedAllUnread",
        entries.length,
      ),
    )
  }

  const newGroup = (key: NavigationKey) => {
    const existing = props.groups.groups()

    const number = nextManualGroupNumber(existing, (value) =>
      language.t("navigation.tabGroup.unnamed", { number: value }),
    )

    props.groups.create(
      {
        id: uuid(),
        name: language.t("navigation.tabGroup.unnamed", { number }),
        color: nextManualGroupColor(existing),
      },
      [key],
    )
  }

  // Every collapsible section of the tree, nested ones included, for the collapse-all toggle.
  const collapsibleIds = createMemo(() => {
    const ids: string[] = []

    const add = (section: Section) => {
      if (section.collapsible) ids.push(section.id)
      section.children?.forEach(add)
    }

    view().sections.forEach(add)

    return ids
  })

  const allCollapsed = createMemo(() => collapsibleIds().every((id) => state.collapsed[id] === true))

  const onFilter = (kind: keyof NavigationFilters, value: string, on: boolean) => {
    const current = state.filters[kind]

    setState("filters", kind, on ? [...current, value] : current.filter((item) => item !== value))
  }

  const onResetFilters = () => setState("filters", { ...EMPTY_NAVIGATION_FILTERS })

  const dialog = useDialog()

  const ungrouped = createMemo(() => source.sessions().filter((session) => !props.groups.groupOf(session.key)))

  const projectless = createMemo(() => source.sessions().filter((session) => session.projectID === undefined))

  const removeSessions = (sessions: readonly NavSession[]) =>
    sessions.forEach((session) => {
      const entry = entryOf(session.key)

      if (entry) void source.inbox.remove(entry)
    })

  const deleteUngrouped = () =>
    dialog.show(() => (
      <DeleteSessionsDialog
        title={language.t("navigation.deleteUngrouped.title")}
        description={language.plural("navigation.deleteUngrouped.confirm", ungrouped().length)}
        onConfirm={() => removeSessions(ungrouped())}
      />
    ))

  const deleteProjectless = () =>
    dialog.show(() => (
      <DeleteSessionsDialog
        title={language.t("navigation.deleteProjectless.title")}
        description={language.plural("navigation.deleteProjectless.confirm", projectless().length)}
        onConfirm={() => removeSessions(projectless())}
      />
    ))

  const setup = useNewSessionSetup()
  const importFlow = useProjectImport()
  const repository = useRepository()

  const connOf = (server: ServerConnection.Key) =>
    global.servers.list().find((conn) => ServerConnection.key(conn) === server)

  // A right-click on empty space aims at the first used project of the first visible server.
  const defaultTarget = () => {
    const server = source.servers()[0]

    if (!server) return

    const project = global.serverCtx(server.key)?.projects.used()[0]

    return { server: server.key, directory: project?.worktree ?? "" }
  }

  // Root rows only (the row menu guards it): the session changes project, its files stay where they are.
  const moveToProject = (key: NavigationKey) => {
    const entry = entryOf(key)

    if (!entry) return

    const ctx = entry.ctx
    const current = ctx.projects.forSession(entry.session)
    const used = ctx.projects.used()
    const ids = new Set(used.map((project) => project.id))

    const elsewhere = (project: (typeof used)[number]) =>
      project.id !== current?.id && project.worktree !== current?.worktree

    // Used projects first, then the rest, as the new-session dialog lists them; the session's own stays out.
    const projects = [
      ...used.filter(elsewhere).map((project) => ({ ...project, used: true })),
      ...ctx.projects
        .unique()
        .filter((project) => !ids.has(project.id) && elsewhere(project))
        .map((project) => ({ ...project, used: false })),
    ]

    dialog.show(() => (
      <DialogMoveSession
        projects={projects}
        onConfirm={(directory) => {
          const project = projects.find((item) => item.worktree === directory)

          const moved = language.t("navigation.session.moveToProject.moved", {
            name: project ? displayName(project) : directory,
          })

          void ctx.sdk.api.session
            .move({ sessionID: entry.session.id, directory })
            .then(() => ctx.data.session.sync(entry.session.id).catch(() => undefined))
            .then(() => {
              showToast({ variant: "success", title: moved })
              props.navigation.announce(moved)
            })
            .catch((error) =>
              showToast({
                variant: "error",
                title: language.t("session.location.moveFailed"),
                description: error instanceof Error ? error.message : language.t("common.requestFailed"),
              }),
            )
        }}
      />
    ))
  }

  // Desktop only: open a local folder in the system file manager; the row and project menus hide it on web.
  const openFolder = (directory: string) => {
    if (platform.platform !== "desktop" || !platform.openPath) return

    void platform.openPath(directory).catch(() =>
      showToast({
        variant: "error",
        title: language.t("navigation.session.openFolderFailed"),
        description: directory,
      }),
    )
  }

  return (
    <NavigationList
      view={view()}
      settings={settings.navigation.get()}
      now={source.now()}
      servers={source.servers()}
      groups={props.groups.groups()}
      loading={source.inbox.loading()}
      actions={props.actions}
      options={
        <>
          <Show when={sidebarMultiSelect()}>
            <SelectModeButton />
          </Show>
          <CollapseAllButton
            collapsedAll={allCollapsed()}
            onToggle={() =>
              setState("collapsed", Object.fromEntries(collapsibleIds().map((id) => [id, !allCollapsed()])))
            }
          />
          <NavigationViewMenu
            filters={state.filters}
            servers={source.servers()}
            projects={source.projects()}
            onFilter={onFilter}
            onResetFilters={onResetFilters}
            ungroupedCount={ungrouped().length}
            onDeleteUngrouped={deleteUngrouped}
            projectlessCount={projectless().length}
            onDeleteProjectless={deleteProjectless}
          />
        </>
      }
      search={<NavigationSearchField query={query()} onQuery={setQuery} />}
      contextUsage={contextUsage.value}
      onOpen={open}
      onToggleSection={(id) => setState("collapsed", id, !state.collapsed[id])}
      onShowMore={(id) => {
        const section = view().sections.find((item) => item.id === id)

        if (!section) return
        setState("expanded", id, (state.expanded[id] ?? 0) + 1)
      }}
      onNewSession={props.onNewSession}
      onMarkSectionRead={markSectionRead}
      onPin={pin}
      onArchive={(key, archived) => void (archived ? archive.archiveSession(key) : archive.restoreSession(key))}
      onHide={archive.hideSession}
      onMarkRead={markRead}
      rowActions={(row) => (
        <NavigationRowActionButtons
          row={row}
          // Pinned rows show no pin icon, so they always offer Unpin.
          actions={(row.pinned
            ? toggleRowAction(settings.navigation.get().rowActions, "pin", true)
            : settings.navigation.get().rowActions
          ).filter((action) => action !== "archive" || canArchive(row))}
          onArchive={(key, archived) => void (archived ? archive.archiveSession(key) : archive.restoreSession(key))}
          onPin={pin}
          onMarkRead={markRead}
          onHide={archive.hideSession}
        />
      )}
      rowMenu={(row, item) =>
        item === "archive" ? (
          <Show when={canArchive(row)}>
            <Menu.Item
              onSelect={() => void (away(row) ? archive.restoreSession(row.key) : archive.archiveSession(row.key))}
            >
              {language.t(away(row) ? "navigation.rowAction.undo.archive" : "navigation.rowAction.archive")}
            </Menu.Item>
          </Show>
        ) : (
          <Show when={!away(row) && !row.surfaced}>
            <Menu.Item onSelect={() => archive.hideSession(row.key)}>
              {language.t("navigation.rowAction.hideUntilReply")}
            </Menu.Item>
          </Show>
        )
      }
      onRenameGroup={(id, name) => props.groups.rename(id, name)}
      onRecolorGroup={(id, color) => props.groups.recolor(id, color)}
      onUngroup={(id) => props.groups.ungroup(id)}
      onEditProject={(server, projectID) => {
        const project = projectOf(server, projectID)

        if (project) settingsSurface.openProject({ server, project: project.worktree })
      }}
      onCloseProject={(server, projectID) => {
        const project = projectOf(server, projectID)

        if (project) projectActions.closeProject(server, project)
      }}
      onAssignGroup={(key, group) => props.groups.assign(key, group)}
      onReorderSession={(key, before) => props.groups.move(key, before)}
      onReorderGroup={(id, before) => props.groups.reorderGroup(id, before)}
      onNewSessionHere={(server, directory, groupId) => {
        const conn = connOf(server)

        if (conn) setup.open(conn, directory, undefined, groupId)
      }}
      onMoveToProject={moveToProject}
      onOpenFolder={openFolder}
      onImportSession={(server, worktree) => {
        const conn = connOf(server)

        if (conn) importFlow.importSession(conn, worktree)
      }}
      onImportRepository={(server, worktree, group) => {
        const conn = connOf(server)

        if (conn)
          repository.gallery(conn, worktree, {
            group,
            onImported: (session) => {
              // Opened from a group section: the imported session joins that group.
              if (group) props.groups.assign(navigationKey(server, session.id), group)
            },
          })
      }}
      defaultTarget={defaultTarget}
      onNewGroup={newGroup}
      onRename={(key, title) => {
        const entry = entryOf(key)

        if (entry) void source.inbox.rename(entry, title)
      }}
      onDelete={(key) => {
        const entry = entryOf(key)

        if (entry) void source.inbox.remove(entry)
      }}
      onCloseDraft={(key) => {
        const index = tabs.store.findIndex((tab) => tab.type === "draft" && draftKey(tab.draftID) === key)

        if (index !== -1) tabs.closeTab(index)
      }}
    />
  )
}

/** Collapses every section of the sessions tree, or expands them all again when they are all collapsed. */
function CollapseAllButton(props: { collapsedAll: boolean; onToggle: () => void }) {
  const language = useLanguage()

  return (
    <Tooltip value={language.t(props.collapsedAll ? "navigation.expandAll" : "navigation.collapseAll")} placement="bottom-end">
      <IconButton
        data-action="navigation-collapse-all"
        variant="ghost-muted"
        size="small"
        class="me-0.5"
        icon={<Icon name={props.collapsedAll ? "expand" : "collapse"} />}
        aria-label={language.t(props.collapsedAll ? "navigation.expandAll" : "navigation.collapseAll")}
        aria-pressed={props.collapsedAll}
        onClick={props.onToggle}
      />
    </Tooltip>
  )
}

/** Toggles selection mode: while on, clicking a row selects it instead of opening it. */
function SelectModeButton() {
  const language = useLanguage()

  return (
    <Tooltip value={language.t("navigation.selectMode")} placement="bottom-end">
      <IconButton
        data-action="navigation-select-mode"
        variant="ghost-muted"
        size="small"
        class="me-0.5 data-[state=pressed]:text-v2-icon-icon-accent"
        icon={<Icon name="checklist" />}
        aria-label={language.t("navigation.selectMode")}
        aria-pressed={sidebarSelectionMode()}
        state={sidebarSelectionMode() ? "pressed" : undefined}
        onClick={() => setSidebarSelectionMode((value) => !value)}
      />
    </Tooltip>
  )
}

/** Confirms deleting a set of sessions at once, with its count. */
function DeleteSessionsDialog(props: { title: string; description: string; onConfirm: () => void }) {
  const language = useLanguage()
  const dialog = useDialog()
  const layer = useDialogLayer()

  const close = () => dialog.close(layer?.id)

  const confirm = () => {
    if (dialog.closing) return
    close()
    props.onConfirm()
  }

  return (
    <Dialog fit>
      <DialogHeader hideClose>
        <DialogTitleGroup title={props.title} description={props.description} />
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" autofocus disabled={dialog.closing} onClick={close}>
          {language.t("common.cancel")}
        </Button>
        <Button variant="danger" disabled={dialog.closing} onClick={confirm}>
          {language.t("session.delete.button")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}

// Archived, or hidden in the Archived section: its archive action restores.
function away(row: SessionRow) {
  return row.session.archived || row.archived
}

// Only roots archive; a hidden subagent in Archived still restores.
function canArchive(row: SessionRow) {
  return row.session.parentID === undefined || (row.archived && !row.session.archived)
}

/** Drops deleted sessions from the manual groups: on `session.deleted`, and for sessions a server reports missing. */
export function createNavigationGroupsPrune(groups: NavigationGroupsStore) {
  const global = useGlobal()
  const servers = useServers()
  const settings = useSettings()

  createEffect(() => {
    if (!settings.general.newNavigation()) return

    servers.visible.forEach((conn) => {
      const server = ServerConnection.key(conn)

      const data = global.serverCtx(server)?.data

      if (!data) return
      onCleanup(
        data.on("session.deleted", (event) => {
          const deleted = navigationKey(server, event.data.sessionID)

          groups.prune((key) => key !== deleted)
        }),
      )
    })
  })

  createEffect(() => {
    if (!settings.general.newNavigation() || !groups.ready()) return

    groups.prune((key) => {
      const parts = key.split("\0")

      return !global.serverCtx(ServerConnection.Key.make(parts[0] ?? ""))?.data.session.missing(parts[1] ?? "")
    })
  })
}
