import { For, Show, createEffect, createMemo, createSignal } from "solid-js"
import { createStore } from "solid-js/store"
import { Menu } from "@opencode/ui/menu"
import { Button } from "@opencode/ui/button"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { TextInput } from "@opencode/ui/text-input"
import { Textarea } from "@opencode/ui/textarea"
import { Tooltip } from "@opencode/ui/tooltip"
import { useDialog, useDialogLayer } from "@opencode/ui/context/dialog"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import { useLanguage } from "@/runtime/i18n/language"
import { folderPath, folderRows, promptSiblingIds, useSavedPrompts } from "./store"

/** The saved prompts manager: the folder tree on one side, the selected folder's prompts and their editor on the other. */
export function DialogSavedPromptsManager() {
  const language = useLanguage()
  const dialog = useDialog()
  const store = useSavedPrompts()

  // An empty id is the root: folder ids are uuids, so they never collide with it.
  const [view, setView] = createStore({ folderId: "", promptId: "" })

  const rows = createMemo(() => folderRows(store.folders()))

  const selectedPath = () =>
    view.folderId === "" ? language.t("composer.prompts.root") : folderPath(store.folders(), view.folderId)

  const folderPrompts = createMemo(() => promptSiblingIds(store.prompts(), store.folders(), view.folderId).map((id) => ({ id, entry: store.prompts()[id] })))

  const selectedPrompt = createMemo(() => (view.promptId === "" ? undefined : store.prompts()[view.promptId]))

  // The form mirrors the selected prompt; Save stays disabled until an edit diverges from what is stored.
  const [form, setForm] = createStore({ title: "", text: "" })
  let loadedId = ""
  createEffect(() => {
    const entry = selectedPrompt()

    if (entry === undefined || view.promptId === loadedId) return
    loadedId = view.promptId
    setForm("title", entry.title)
    setForm("text", entry.text)
  })

  const dirty = createMemo(() => {
    const entry = selectedPrompt()

    return entry !== undefined && (entry.title !== form.title || entry.text !== form.text)
  })

  const askFolderName = (title: string, initial: string, onSubmit: (name: string) => void) =>
    dialog.push(() => <DialogPromptName title={title} initial={initial} onSubmit={onSubmit} />)

  const confirmDeleteFolder = () => {
    const id = view.folderId

    if (id === "") return
    const name = store.folders()[id]?.name ?? ""
    dialog.push(() => (
      <DialogSavedPromptsConfirm
        title={language.t("dialog.savedPrompts.deleteFolder.title")}
        description={language.t("dialog.savedPrompts.deleteFolder.confirm", { name })}
        onConfirm={() => {
          store.deleteFolder(id)

          if (view.folderId === id) setView({ folderId: "", promptId: "" })
        }}
      />
    ))
  }

  const confirmDeletePrompt = () => {
    const id = view.promptId
    const entry = selectedPrompt()

    if (entry === undefined) return
    dialog.push(() => (
      <DialogSavedPromptsConfirm
        title={language.t("dialog.savedPrompts.deletePrompt.title")}
        description={language.t("dialog.savedPrompts.deletePrompt.confirm", {
          title: entry.title !== "" ? entry.title : language.t("dialog.savedPrompts.untitled"),
        })}
        onConfirm={() => {
          store.deletePrompt(id)

          if (view.promptId === id) setView("promptId", "")
        }}
      />
    ))
  }

  return (
    <Dialog class="saved-prompts-dialog" size="large">
      <DialogHeader>
        <DialogTitleGroup title={language.t("composer.prompts")} />
      </DialogHeader>
      <DialogBody class="saved-prompts-body">
        <div class="saved-prompts-tree-pane">
          <div class="saved-prompts-toolbar">
            <Tooltip value={language.t("dialog.savedPrompts.newFolder")} placement="bottom">
              <IconButton
                type="button"
                data-action="saved-prompts-new-folder"
                icon={<Icon name="plus" />}
                variant="ghost-muted"
                size="small"
                aria-label={language.t("dialog.savedPrompts.newFolder")}
                onClick={() =>
                  askFolderName(language.t("dialog.savedPrompts.newFolder"), "", (name) => {
                    const id = store.createFolder(name, view.folderId === "" ? undefined : view.folderId)
                    setView({ folderId: id, promptId: "" })
                  })
                }
              />
            </Tooltip>
            <Tooltip value={language.t("common.rename")} placement="bottom">
              <IconButton
                type="button"
                data-action="saved-prompts-rename-folder"
                icon={<Icon name="edit" />}
                variant="ghost-muted"
                size="small"
                disabled={view.folderId === ""}
                aria-label={language.t("common.rename")}
                onClick={() =>
                  askFolderName(language.t("common.rename"), store.folders()[view.folderId]?.name ?? "", (name) => {
                    store.renameFolder(view.folderId, name)
                  })
                }
              />
            </Tooltip>
            <Tooltip value={language.t("common.delete")} placement="bottom">
              <IconButton
                type="button"
                data-action="saved-prompts-delete-folder"
                icon={<Icon name="trash" />}
                variant="ghost-muted"
                size="small"
                disabled={view.folderId === ""}
                aria-label={language.t("common.delete")}
                onClick={confirmDeleteFolder}
              />
            </Tooltip>
          </div>
          <MenuScroll class="saved-prompts-tree min-h-0 flex-1" viewportClass="min-h-0 flex-1">
            <div class="p-1" data-slot="saved-prompts-folder-list">
              <div class="saved-prompts-folder-row" data-selected={view.folderId === "" ? "true" : undefined}>
                <button type="button" class="saved-prompts-row-select" onClick={() => setView({ folderId: "", promptId: "" })}>
                  <Icon name="folder" />
                  <span class="truncate">{language.t("composer.prompts.root")}</span>
                </button>
              </div>
              <For each={rows()}>
                {(row) => (
                  <div class="saved-prompts-folder-row" data-selected={view.folderId === row.id ? "true" : undefined}>
                    <button
                      type="button"
                      class="saved-prompts-row-select"
                      style={{ "padding-inline-start": `${8 + row.depth * 16}px` }}
                      onClick={() => setView({ folderId: row.id, promptId: "" })}
                    >
                      <Icon name="folder" />
                      <span class="truncate">{row.name}</span>
                    </button>
                    <OrderActions index={row.index} count={row.count} onMove={(delta) => store.moveFolderInTree(row.id, delta)} />
                  </div>
                )}
              </For>
            </div>
          </MenuScroll>
        </div>

        <div class="saved-prompts-detail-pane">
          <div class="saved-prompts-detail-header">
            <span class="min-w-0 truncate text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
              {selectedPath()}
            </span>
            <Button
              type="button"
              size="small"
              variant="ghost-muted"
              data-action="saved-prompts-new-prompt"
              onClick={() => {
                const id = store.createPrompt(view.folderId === "" ? undefined : view.folderId)
                setView("promptId", id)
              }}
            >
              <Icon name="plus" />
              {language.t("dialog.savedPrompts.newPrompt")}
            </Button>
          </div>
          <MenuScroll class="saved-prompts-list min-h-0 flex-1" viewportClass="min-h-0 flex-1">
            <div class="p-1" data-slot="saved-prompts-prompt-list">
              <For each={folderPrompts()}>
                {(row, index) => (
                  <div class="saved-prompts-prompt-row" data-selected={view.promptId === row.id ? "true" : undefined}>
                    <button type="button" class="saved-prompts-row-select" onClick={() => setView("promptId", row.id)}>
                      <span class="truncate">
                        {row.entry.title !== "" ? row.entry.title : language.t("dialog.savedPrompts.untitled")}
                      </span>
                    </button>
                    <OrderActions index={index()} count={folderPrompts().length} onMove={(delta) => store.movePromptInFolder(row.id, delta)} />
                  </div>
                )}
              </For>
              <Show when={folderPrompts().length === 0}>
                <div class="saved-prompts-empty">{language.t("composer.prompts.empty")}</div>
              </Show>
            </div>
          </MenuScroll>
          <Show when={selectedPrompt() !== undefined}>
            <div class="saved-prompts-editor">
              <TextInput
                type="text"
                value={form.title}
                onInput={(event) => setForm("title", event.currentTarget.value)}
                placeholder={language.t("dialog.savedPrompts.promptTitle")}
                aria-label={language.t("dialog.savedPrompts.promptTitle")}
              />
              <Textarea
                value={form.text}
                onInput={(event) => setForm("text", event.currentTarget.value)}
                placeholder={language.t("dialog.savedPrompts.promptText")}
                aria-label={language.t("dialog.savedPrompts.promptText")}
                rows={6}
              />
              <div class="saved-prompts-editor-actions">
                <Menu placement="top-start" gutter={6} modal={false}>
                  <Menu.Trigger as={Button} type="button" size="small" variant="ghost-muted">
                    {language.t("dialog.savedPrompts.moveTo")}
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Content style={{ "min-width": "160px" }}>
                      <Menu.Item onSelect={() => store.movePrompt(view.promptId, undefined)}>
                        {language.t("composer.prompts.root")}
                      </Menu.Item>
                      <For each={rows()}>
                        {(row) => (
                          <Menu.Item onSelect={() => store.movePrompt(view.promptId, row.id)}>
                            <span style={{ "padding-inline-start": `${row.depth * 12}px` }}>{row.name}</span>
                          </Menu.Item>
                        )}
                      </For>
                    </Menu.Content>
                  </Menu.Portal>
                </Menu>
                <div class="flex-1" />
                <Button type="button" size="small" variant="danger" onClick={confirmDeletePrompt}>
                  {language.t("common.delete")}
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="contrast"
                  disabled={!dirty()}
                  onClick={() => store.savePrompt(view.promptId, { title: form.title.trim(), text: form.text })}
                >
                  {language.t("common.save")}
                </Button>
              </div>
            </div>
          </Show>
        </div>
      </DialogBody>
    </Dialog>
  )
}

/** Up and down for one sibling row; each edge disables its button. */
function OrderActions(props: { index: number; count: number; onMove: (delta: -1 | 1) => void }) {
  const language = useLanguage()

  return (
    <span class="saved-prompts-row-actions">
      <IconButton
        type="button"
        variant="ghost-muted"
        size="small"
        icon={<Icon name="chevron-down" class="rotate-180" />}
        aria-label={language.t("dialog.savedPrompts.moveUp")}
        disabled={props.index === 0}
        onClick={() => props.onMove(-1)}
      />
      <IconButton
        type="button"
        variant="ghost-muted"
        size="small"
        icon={<Icon name="chevron-down" />}
        aria-label={language.t("dialog.savedPrompts.moveDown")}
        disabled={props.index === props.count - 1}
        onClick={() => props.onMove(1)}
      />
    </span>
  )
}

/** A small name field for creating or renaming a folder. */
function DialogPromptName(props: { title: string; initial: string; onSubmit: (name: string) => void }) {
  const language = useLanguage()
  const dialog = useDialog()
  const layer = useDialogLayer()
  const [name, setName] = createSignal(props.initial)

  const confirm = () => {
    const value = name().trim()

    if (value === "" || dialog.closing) return
    dialog.close(layer?.id)
    props.onSubmit(value)
  }

  return (
    <Dialog>
      <DialogHeader>
        <DialogTitleGroup title={props.title} />
      </DialogHeader>
      <DialogBody class="saved-prompts-name-body">
        <TextInput
          type="text"
          value={name()}
          onInput={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            confirm()
          }}
          placeholder={language.t("dialog.savedPrompts.folderName")}
          aria-label={language.t("dialog.savedPrompts.folderName")}
          autofocus
        />
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={dialog.closing} onClick={() => dialog.close(layer?.id)}>
          {language.t("common.cancel")}
        </Button>
        <Button type="button" variant="contrast" disabled={name().trim() === "" || dialog.closing} onClick={confirm}>
          {language.t("common.save")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}

function DialogSavedPromptsConfirm(props: { title: string; description: string; onConfirm: () => void }) {
  const language = useLanguage()
  const dialog = useDialog()
  const layer = useDialogLayer()

  const confirm = () => {
    if (dialog.closing) return
    dialog.close(layer?.id)
    props.onConfirm()
  }

  return (
    <Dialog>
      <DialogHeader hideClose>
        <DialogTitleGroup title={props.title} description={props.description} />
      </DialogHeader>
      <DialogFooter>
        <Button type="button" variant="ghost" autofocus disabled={dialog.closing} onClick={() => dialog.close(layer?.id)}>
          {language.t("common.cancel")}
        </Button>
        <Button type="button" variant="danger" disabled={dialog.closing} onClick={confirm}>
          {language.t("common.delete")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}