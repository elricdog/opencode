import { For, Show, createMemo } from "solid-js"
import { Menu } from "@opencode/ui/menu"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"
import type { ComposerEditorModel } from "../editor/interaction"
import { promptGroups, useSavedPrompts } from "./store"
import { DialogSavedPromptsManager } from "./manager"
import "./saved-prompts.css"

/** The saved prompts menu beside Utilities: an entry inserts its text into the composer at the caret. */
export function ComposerSavedPrompts(props: { controller: ComposerEditorModel; disabled?: boolean }) {
  const language = useLanguage()
  const dialog = useDialog()
  const roles = useSettings().roles
  const store = useSavedPrompts()

  const groups = createMemo(() => promptGroups(store.folders(), store.prompts()))
  const hasPrompts = createMemo(() => groups().some((group) => group.prompts.length > 0))

  return (
    <Show when={roles.enabled("composer.prompts")}>
      <Menu placement="top-end" gutter={6} modal={false}>
        <Menu.Trigger
          as={IconButton}
          type="button"
          data-action="composer-prompts"
          icon={<Icon name="prompt" />}
          variant="ghost-muted"
          size="large"
          disabled={props.disabled}
          aria-label={language.t("composer.prompts")}
        />
        <Menu.Portal>
          <Menu.Content class="saved-prompts-menu">
            <Show when={hasPrompts()} fallback={<div class="saved-prompts-empty">{language.t("composer.prompts.empty")}</div>}>
              <For each={groups()}>
                {(group) => (
                  <Menu.Group>
                    <Menu.GroupLabel>
                      {group.folderId === undefined ? language.t("composer.prompts.root") : group.path}
                    </Menu.GroupLabel>
                    <For each={group.prompts}>
                      {(row) => (
                        <Menu.Item title={row.entry.text} onSelect={() => props.controller.insertText(row.entry.text)}>
                          {row.entry.title !== "" ? row.entry.title : firstLine(row.entry.text)}
                        </Menu.Item>
                      )}
                    </For>
                  </Menu.Group>
                )}
              </For>
            </Show>
            <Menu.Separator />
            <Menu.Item onSelect={() => dialog.show(() => <DialogSavedPromptsManager />)}>
              {language.t("composer.prompts.manager")}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu>
    </Show>
  )
}

function firstLine(text: string) {
  return text.split("\n").find((line) => line.trim() !== "") ?? text
}