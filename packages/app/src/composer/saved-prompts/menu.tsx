import { For, Show, createMemo, type JSX } from "solid-js"
import { Menu } from "@opencode/ui/menu"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"
import type { ComposerEditorModel } from "../editor/interaction"
import { folderSiblingIds, promptGroups, promptSiblingIds, useSavedPrompts, type SavedPromptEntry } from "./store"
import { DialogSavedPromptsManager } from "./manager"
import "./saved-prompts.css"

/** Beyond this many prompts the flat group list turns into a tree of submenus. */
const TREE_MODE_PROMPTS = 10

/** The saved prompts menu beside Utilities: an entry inserts its text into the composer at the caret. */
export function ComposerSavedPrompts(props: { controller: ComposerEditorModel; disabled?: boolean }) {
  const language = useLanguage()
  const dialog = useDialog()
  const roles = useSettings().roles
  const store = useSavedPrompts()

  const groups = createMemo(() => promptGroups(store.folders(), store.prompts()))
  const rootRows = createMemo(() => promptSiblingIds(store.prompts(), store.folders(), "").map((id) => ({ id, entry: store.prompts()[id] })))
  const treeMode = createMemo(() => Object.keys(store.prompts()).length > TREE_MODE_PROMPTS)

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
          {/* The scroll lives on an inner wrapper: Kobalte places submenu panels against the content, and a scrolling
              content box clips and restacks them. */}
          <Menu.Content class="saved-prompts-menu">
            <div class="saved-prompts-menu-scroll">
              <Show when={Object.keys(store.prompts()).length > 0} fallback={<div class="saved-prompts-empty">{language.t("composer.prompts.empty")}</div>}>
                <Show when={treeMode()} fallback={<FlatGroups groups={groups()} controller={props.controller} />}>
                  {/* Root prompts stay at the first level; folders open as submenus down the tree. */}
                  <For each={rootRows()}>
                    {(row) => <PromptMenuItem row={row} controller={props.controller} />}
                  </For>
                  <FolderLevel parentId="" controller={props.controller} />
                </Show>
              </Show>
            </div>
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

function FlatGroups(props: { groups: ReturnType<typeof promptGroups>; controller: ComposerEditorModel }): JSX.Element {
  const language = useLanguage()

  return (
    <For each={props.groups}>
      {(group) => (
        <Menu.Group>
          <Menu.GroupLabel>{group.folderId === undefined ? language.t("composer.prompts.root") : group.path}</Menu.GroupLabel>
          <For each={group.prompts}>{(row) => <PromptMenuItem row={row} controller={props.controller} />}</For>
        </Menu.Group>
      )}
    </For>
  )
}

/** The folders under `parentId` as submenus, each holding its prompts and its own child folders. */
function FolderLevel(props: { parentId: string; controller: ComposerEditorModel }): JSX.Element {
  const store = useSavedPrompts()
  const ids = createMemo(() => folderSiblingIds(store.folders(), props.parentId))

  return (
    <For each={ids()}>
      {(id) => (
        <Menu.Sub>
          <Menu.SubTrigger>{store.folders()[id]?.name ?? ""}</Menu.SubTrigger>
          <Menu.SubContent class="saved-prompts-menu-sub">
            <FolderPrompts folderId={id} controller={props.controller} />
            <FolderLevel parentId={id} controller={props.controller} />
          </Menu.SubContent>
        </Menu.Sub>
      )}
    </For>
  )
}

function FolderPrompts(props: { folderId: string; controller: ComposerEditorModel }): JSX.Element {
  const store = useSavedPrompts()
  const rows = createMemo(() => promptSiblingIds(store.prompts(), store.folders(), props.folderId).map((id) => ({ id, entry: store.prompts()[id] })))

  return <For each={rows()}>{(row) => <PromptMenuItem row={row} controller={props.controller} />}</For>
}

function PromptMenuItem(props: { row: { id: string; entry: SavedPromptEntry }; controller: ComposerEditorModel }): JSX.Element {
  return (
    <Menu.Item title={props.row.entry.text} onSelect={() => props.controller.insertText(props.row.entry.text)}>
      {props.row.entry.title !== "" ? props.row.entry.title : firstLine(props.row.entry.text)}
    </Menu.Item>
  )
}

function firstLine(text: string) {
  return text.split("\n").find((line) => line.trim() !== "") ?? text
}