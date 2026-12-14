import { For, Show, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { TextInput } from "@opencode/ui/text-input"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import { displayName } from "@opencode/ui/project-avatar"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import type { ManualTabGroup } from "@/shell/titlebar/tab-groups"
import type { PromptProject } from "./project/selector"

export type NewSessionGroupSelection = { kind: "none" } | { kind: "existing"; id: string } | { kind: "new"; name: string }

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
}

/** The floating window a new session starts in: a name, an optional project, an optional tab group. */
export function DialogNewSession(props: {
  projects: PromptProject[]
  groups: readonly ManualTabGroup[]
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

  const [state, setState] = createStore<DialogState>({
    title: "",
    directory: props.defaultDirectory,
    groupMode: initialGroup ? "existing" : "none",
    groupId: props.defaultGroup ?? "",
    newGroupName: "",
  })

  const selected = createMemo(() => props.projects.find((project) => project.worktree === state.directory))

  const addProject = async () => {
    const directory = await props.onAddProject()

    if (directory) setState("directory", directory)
  }

  const groupSelection = (): NewSessionGroupSelection => {
    if (state.groupMode === "existing") return { kind: "existing", id: state.groupId }

    if (state.groupMode === "new") {
      const name = state.newGroupName.trim() || language.t("tabs.groups.unnamed", { number: props.groups.length + 1 })

      return { kind: "new", name }
    }

    return { kind: "none" }
  }

  const confirm = () => {
    dialog.close()
    props.onConfirm({ title: state.title.trim(), group: groupSelection(), directory: state.directory })
  }

  return (
    <Dialog class="new-session-dialog">
      <DialogTitle>{language.t("dialog.newSession.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.newSession.name")}
          </span>
          <TextInput
            type="text"
            value={state.title}
            onInput={(event) => setState("title", event.currentTarget.value)}
            placeholder={language.t("dialog.newSession.name.placeholder")}
            aria-label={language.t("dialog.newSession.name")}
            autofocus
          />
        </div>

        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.newSession.project")}
          </span>
          <MenuScroll class="max-h-[180px] rounded-[6px] border border-v2-border-border-base">
            <div class="flex flex-col p-1" data-slot="menu-scroll-content">
              <For each={props.projects}>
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
          <Show when={selected()}>
            {(project) => (
              <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                {language.t("dialog.newSession.project.selected", { name: displayName(project()) })}
              </span>
            )}
          </Show>
        </div>

        <div class="flex flex-col gap-2">
          <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
            {language.t("dialog.newSession.group")}
          </span>
          <div class="flex flex-col gap-1">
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
            <For each={props.groups}>
              {(group) => (
                <button
                  type="button"
                  data-action="new-session-group"
                  aria-pressed={state.groupMode === "existing" && state.groupId === group.id}
                  class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                  classList={{ "bg-v2-overlay-simple-overlay-hover": state.groupMode === "existing" && state.groupId === group.id }}
                  onClick={() => setState({ groupMode: "existing", groupId: group.id })}
                >
                  <span data-group-color={group.color} class="block size-3 shrink-0 rounded-full" style={{ background: "var(--tab-group-pill-bg)" }} />
                  <span class="min-w-0 truncate">{group.name}</span>
                </button>
              )}
            </For>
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
              <TextInput
                type="text"
                value={state.newGroupName}
                onInput={(event) => setState("newGroupName", event.currentTarget.value)}
                placeholder={language.t("dialog.newSession.group.create.placeholder")}
                aria-label={language.t("dialog.newSession.group.create")}
              />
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