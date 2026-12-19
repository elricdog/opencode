import { For, Show, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { TextInput } from "@opencode/ui/text-input"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import { displayName } from "@opencode/ui/project-avatar"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { GROUP_COLORS } from "@/shell/navigation/model"
import type { TabGroupColor } from "@/shell/titlebar/tab-groups"
import type { PromptProject } from "./project/selector"

export type NewSessionGroupSelection =
  | { kind: "none" }
  | { kind: "existing"; id: string }
  | { kind: "new"; name: string; color: TabGroupColor }

export type NewSessionSelection = {
  title: string
  group: NewSessionGroupSelection
}

type DialogState = {
  title: string
  directory: string
  groupMode: "none" | "existing" | "new"
  groupId: string
  newGroupName: string
  newGroupColor: TabGroupColor
  projectPage: number
  groupPage: number
  projectQuery: string
  groupQuery: string
}

/** One page of the picker lists, so many projects or groups keep the dialog at a readable size. */
const PAGE_SIZE = 8

const pager = (page: number, pages: number) => ({
  page: Math.min(page, Math.max(0, pages - 1)),
  pages,
})

/** The floating window a new session starts in: a name, an optional project, an optional tab group. */
export function DialogNewSession(props: {
  projects: PromptProject[]
  groups: readonly { id: string; name: string; color: TabGroupColor }[]
  defaultDirectory: string
  /** The group the selected session is in, pre-selected so a new session continues it. */
  defaultGroup?: string
  /** Opens the directory picker, adds the chosen folder as a project, and resolves with its directory. */
  onAddProject: () => Promise<string | undefined>
  onConfirm: (selection: NewSessionSelection & { directory: string }) => void
}) {
  const dialog = useDialog()
  const language = useLanguage()
  const initialGroup = props.groups.some((group) => group.id === props.defaultGroup)
  const initialColor = GROUP_COLORS.find((color) => !props.groups.some((group) => group.color === color)) ?? GROUP_COLORS[0]

  const [state, setState] = createStore<DialogState>({
    title: "",
    directory: props.defaultDirectory,
    groupMode: initialGroup ? "existing" : "none",
    groupId: props.defaultGroup ?? "",
    newGroupName: "",
    newGroupColor: initialColor,
    projectPage: 0,
    groupPage: 0,
    projectQuery: "",
    groupQuery: "",
  })

  const selected = createMemo(() => props.projects.find((project) => project.worktree === state.directory))

  // The search fields narrow each list before it paginates, so a query never hides a match behind a page break.
  const filteredProjects = createMemo(() => {
    const query = state.projectQuery.trim().toLowerCase()

    return query ? props.projects.filter((project) => displayName(project).toLowerCase().includes(query)) : props.projects
  })

  const projectPage = createMemo(() => pager(state.projectPage, Math.ceil(filteredProjects().length / PAGE_SIZE)))

  const visibleProjects = createMemo(() =>
    filteredProjects().slice(projectPage().page * PAGE_SIZE, projectPage().page * PAGE_SIZE + PAGE_SIZE),
  )

  const filteredGroups = createMemo(() => {
    const query = state.groupQuery.trim().toLowerCase()

    return query ? props.groups.filter((group) => group.name.toLowerCase().includes(query)) : props.groups
  })

  const groupPage = createMemo(() => pager(state.groupPage, Math.ceil(filteredGroups().length / PAGE_SIZE)))

  const visibleGroups = createMemo(() =>
    filteredGroups().slice(groupPage().page * PAGE_SIZE, groupPage().page * PAGE_SIZE + PAGE_SIZE),
  )

  const addProject = async () => {
    const directory = await props.onAddProject()

    if (directory) setState("directory", directory)
  }

  const groupSelection = (): NewSessionGroupSelection => {
    if (state.groupMode === "existing") return { kind: "existing", id: state.groupId }

    if (state.groupMode === "new") {
      const name = state.newGroupName.trim() || language.t("tabs.groups.unnamed", { number: props.groups.length + 1 })

      return { kind: "new", name, color: state.newGroupColor }
    }

    return { kind: "none" }
  }

  const confirm = () => {
    dialog.close()
    props.onConfirm({ title: state.title.trim(), group: groupSelection(), directory: state.directory })
  }

  const pageControls = (page: { page: number; pages: number }, set: (value: number) => void) => (
    <Show when={page.pages > 1}>
      <div class="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost-muted"
          size="small"
          disabled={page.page === 0}
          aria-label={language.t("dialog.newSession.page.previous")}
          onClick={() => set(page.page - 1)}
        >
          <Icon name="chevron-left" />
        </Button>
        <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
          {page.page + 1} / {page.pages}
        </span>
        <Button
          type="button"
          variant="ghost-muted"
          size="small"
          disabled={page.page >= page.pages - 1}
          aria-label={language.t("dialog.newSession.page.next")}
          onClick={() => set(page.page + 1)}
        >
          <Icon name="chevron-right" />
        </Button>
      </div>
    </Show>
  )

  return (
    <Dialog class="new-session-dialog" size="x-large" fit>
      <DialogHeader>
        <DialogTitle>{language.t("dialog.newSession.title")}</DialogTitle>
      </DialogHeader>
      <DialogBody class="flex flex-col gap-4 px-5 pb-5">
        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.newSession.name")}
          </span>
          <TextInput
            class="w-full"
            type="text"
            value={state.title}
            onInput={(event) => setState("title", event.currentTarget.value)}
            placeholder={language.t("dialog.newSession.name.placeholder")}
            aria-label={language.t("dialog.newSession.name")}
            autofocus
          />
        </div>

        <div class="grid grid-cols-2 gap-4">
          <div class="flex min-w-0 flex-col gap-2">
            <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
              {language.t("dialog.newSession.project")}
            </span>
            <TextInput
              class="w-full"
              type="text"
              value={state.projectQuery}
              onInput={(event) => setState({ projectQuery: event.currentTarget.value, projectPage: 0 })}
              placeholder={language.t("dialog.newSession.project.search.placeholder")}
              aria-label={language.t("dialog.newSession.project.search.placeholder")}
              leadingIcon={<Icon name="magnifying-glass" />}
              showClearButton={state.projectQuery.length > 0}
              clearIcon="close"
              onClearClick={() => setState({ projectQuery: "", projectPage: 0 })}
            />
            <MenuScroll class="max-h-[240px] rounded-[6px] border border-v2-border-border-base">
              <div class="flex flex-col p-1" data-slot="menu-scroll-content">
                <For each={visibleProjects()}>
                  {(project) => {
                    const active = () => project.worktree === state.directory

                    return (
                      <button
                        type="button"
                        data-action="new-session-project"
                        aria-pressed={active()}
                        class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                        classList={{ "bg-v2-overlay-simple-overlay-hover": active() }}
                        onClick={() => setState("directory", project.worktree)}
                      >
                        <Icon name="folder" class="shrink-0 text-v2-icon-icon-muted" />
                        <span class="min-w-0 truncate">{displayName(project)}</span>
                      </button>
                    )
                  }}
                </For>
                <button
                  type="button"
                  data-action="new-session-project-add"
                  class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-faint hover:bg-v2-overlay-simple-overlay-hover"
                  onClick={addProject}
                >
                  <Icon name="folder-add-left" class="shrink-0 text-v2-icon-icon-muted" />
                  <span class="min-w-0 truncate">{language.t("dialog.newSession.project.add")}</span>
                </button>
              </div>
            </MenuScroll>
            {pageControls(projectPage(), (value) => setState("projectPage", value))}
            <Show when={selected()}>
              {(project) => (
                <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                  {language.t("dialog.newSession.project.selected", { name: displayName(project()) })}
                </span>
              )}
            </Show>
          </div>

          <div class="flex min-w-0 flex-col gap-2">
            <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
              {language.t("dialog.newSession.group")}
            </span>
            <TextInput
              class="w-full"
              type="text"
              value={state.groupQuery}
              onInput={(event) => setState({ groupQuery: event.currentTarget.value, groupPage: 0 })}
              placeholder={language.t("dialog.newSession.group.search.placeholder")}
              aria-label={language.t("dialog.newSession.group.search.placeholder")}
              leadingIcon={<Icon name="magnifying-glass" />}
              showClearButton={state.groupQuery.length > 0}
              clearIcon="close"
              onClearClick={() => setState({ groupQuery: "", groupPage: 0 })}
            />
            <MenuScroll class="max-h-[240px] rounded-[6px] border border-v2-border-border-base">
              <div class="flex flex-col p-1" data-slot="menu-scroll-content">
                <button
                  type="button"
                  aria-pressed={state.groupMode === "none"}
                  class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                  classList={{ "bg-v2-overlay-simple-overlay-hover": state.groupMode === "none" }}
                  onClick={() => setState("groupMode", "none")}
                >
                  <Icon name="outline-eye-slash" class="shrink-0 text-v2-icon-icon-muted" />
                  <span>{language.t("dialog.newSession.group.none")}</span>
                </button>
                <For each={visibleGroups()}>
                  {(group) => (
                    <button
                      type="button"
                      data-action="new-session-group"
                      aria-pressed={state.groupMode === "existing" && state.groupId === group.id}
                      class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                      classList={{ "bg-v2-overlay-simple-overlay-hover": state.groupMode === "existing" && state.groupId === group.id }}
                      onClick={() => setState({ groupMode: "existing", groupId: group.id })}
                    >
                      <span data-group-color={group.color} class="block size-3 shrink-0 rounded-full" style={{ background: "var(--tab-group-swatch)" }} />
                      <span class="min-w-0 truncate">{group.name}</span>
                    </button>
                  )}
                </For>
              </div>
            </MenuScroll>
            {pageControls(groupPage(), (value) => setState("groupPage", value))}
            <button
              type="button"
              aria-pressed={state.groupMode === "new"}
              class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-faint hover:bg-v2-overlay-simple-overlay-hover"
              classList={{ "bg-v2-overlay-simple-overlay-hover": state.groupMode === "new" }}
              onClick={() => setState("groupMode", "new")}
            >
              <Icon name="folder-add-left" class="shrink-0 text-v2-icon-icon-muted" />
              <span>{language.t("dialog.newSession.group.create")}</span>
            </button>
            <Show when={state.groupMode === "new"}>
              <div class="flex flex-col gap-2">
                <TextInput
                  class="w-full"
                  type="text"
                  value={state.newGroupName}
                  onInput={(event) => setState("newGroupName", event.currentTarget.value)}
                  placeholder={language.t("dialog.newSession.group.create.placeholder")}
                  aria-label={language.t("dialog.newSession.group.create")}
                />
                <div class="flex items-center gap-1" role="group" aria-label={language.t("dialog.newSession.group.color")}>
                  <For each={GROUP_COLORS}>
                    {(color) => (
                      <button
                        type="button"
                        data-action="new-session-group-color"
                        aria-pressed={state.newGroupColor === color}
                        aria-label={`${language.t("dialog.newSession.group.color")}: ${color}`}
                        class="flex size-5 items-center justify-center rounded-[4px] hover:bg-v2-overlay-simple-overlay-hover"
                        onClick={() => setState("newGroupColor", color)}
                      >
                        <span
                          data-group-color={color}
                          class="block size-3 rounded-full"
                          style={{ background: "var(--tab-group-swatch)" }}
                        />
                      </button>
                    )}
                  </For>
                </div>
              </div>
            </Show>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" onClick={confirm}>
            {language.t("dialog.newSession.confirm")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}