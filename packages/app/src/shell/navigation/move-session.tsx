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
import type { PromptProject } from "@/new-session/project/selector"

/**
 * Moves a session to another project's main checkout. Only the session's location changes: its files stay where they
 * are, and the reader adds them at the destination when they want.
 */
export function DialogMoveSession(props: {
  /** The server's projects except the session's own, used ones first. */
  projects: PromptProject[]
  onConfirm: (directory: string) => void
}) {
  const dialog = useDialog()
  const language = useLanguage()
  const [state, setState] = createStore({ query: "", directory: "" })

  const filtered = createMemo(() => {
    const query = state.query.trim().toLowerCase()

    return query
      ? props.projects.filter((project) => displayName(project).toLowerCase().includes(query))
      : props.projects
  })

  const confirm = () => {
    if (!state.directory || dialog.closing) return
    dialog.close()
    props.onConfirm(state.directory)
  }

  return (
    <Dialog class="move-session-dialog" size="large" fit>
      <DialogHeader>
        <DialogTitle>{language.t("navigation.session.moveToProject.title")}</DialogTitle>
      </DialogHeader>
      <DialogBody class="flex flex-col gap-4 px-5 pb-5">
        <TextInput
          type="text"
          value={state.query}
          onInput={(event) => setState("query", event.currentTarget.value)}
          placeholder={language.t("navigation.session.moveToProject.search.placeholder")}
          aria-label={language.t("navigation.session.moveToProject.search.placeholder")}
          leadingIcon={<Icon name="magnifying-glass" />}
          showClearButton={state.query.length > 0}
          clearIcon="close"
          onClearClick={() => setState("query", "")}
        />
        <MenuScroll class="max-h-[280px] rounded-[6px] border border-v2-border-border-base">
          <div class="flex flex-col p-1" data-slot="menu-scroll-content">
            <For each={filtered()}>
              {(project) => {
                const active = () => project.worktree === state.directory

                return (
                  <button
                    type="button"
                    data-action="move-session-project"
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
            <Show when={filtered().length === 0}>
              <span class="px-2 py-1 text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                {language.t("session.search.noResults")}
              </span>
            </Show>
          </div>
        </MenuScroll>
        <span class="text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
          {language.t("navigation.session.moveToProject.hint")}
        </span>
        <div class="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" disabled={!state.directory} onClick={confirm}>
            {language.t("navigation.session.moveToProject.confirm")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}
