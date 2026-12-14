import { createMemo, createSignal, For, Show } from "solid-js"
import { usePlugin, type MountedSession } from "@opencode/plugin/gui"
import { showToast } from "@opencode/ui/toast"
import type { NotepadModel } from "./model"
import { noteSlug } from "./schema"
import { EmailDialog } from "./email-dialog"

export default function NotepadPanel(props: { notepad: NotepadModel; session: MountedSession }) {
  const ctx = usePlugin()
  const view = createMemo(() => props.notepad.view())

  const data = createMemo(() => {
    const current = view()

    return current.status === "ready" ? current.data : undefined
  })

  const tabs = createMemo(() => data()?.tabs ?? [])

  const notes = createMemo(() => {
    const current = data()

    if (!current) return []

    const tab = props.notepad.activeTab()

    return current.notes.filter((note) => (tab === undefined ? note.tabId === undefined : note.tabId === tab))
  })

  const note = createMemo(() => {
    const id = props.notepad.activeNote()

    return data()?.notes.find((item) => item.id === id)
  })

  const saveLabel = createMemo(() => {
    const current = view()

    if (current.status !== "ready") return ""

    if (current.save === "dirty") return ctx.t("save.status.dirty")

    if (current.save === "saving") return ctx.t("save.status.saving")

    if (current.save === "failed") return ctx.t("save.status.failed")

    return ctx.t("save.status.saved")
  })

  const [renaming, setRenaming] = createSignal<string | undefined>(undefined)
  const [renamed, setRenamed] = createSignal("")

  const commitRename = () => {
    const current = renaming()
    const name = renamed().trim()

    setRenaming(undefined)

    if (!current || name === "") return

    if (current.startsWith("note:")) {
      props.notepad.editNote(props.session, current.slice("note:".length), { title: name })

      return
    }

    props.notepad.renameCategory(props.session, current.slice("tab:".length), name)
  }

  const askDeleteNote = (id: string) => {
    ctx.dialogs.open((dialog) => (
      <ctx.ui.Dialog
        title={ctx.t("note.remove")}
        description={ctx.t("note.delete.confirm")}
        footer={
          <>
            <ctx.ui.Button variant="ghost-muted" onClick={dialog.close}>
              {ctx.t("common.cancel")}
            </ctx.ui.Button>
            <ctx.ui.Button
              variant="danger"
              onClick={() => {
                props.notepad.deleteNote(props.session, id)
                dialog.close()
              }}
            >
              {ctx.t("common.delete")}
            </ctx.ui.Button>
          </>
        }
      />
    ))
  }

  const saveToDisk = () => {
    const current = note()

    if (!current) return

    void ctx.system
      .save({ name: `${noteSlug(current.title)}.md`, content: current.markdown })
      .then((saved) => {
        if (saved) showToast({ variant: "success", icon: "circle-check", title: ctx.t("save.disk.saved") })
      })
  }

  const emailNote = () => {
    const current = note()

    if (!current) return

    ctx.dialogs.open((dialog) => (
      <EmailDialog session={props.session} title={current.title} markdown={current.markdown} onClose={dialog.close} />
    ))
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <Show when={view().status === "loading"}>
        <div class="flex flex-1 items-center justify-center">
          <ctx.ui.Loader size="large" />
        </div>
      </Show>
      <Show when={view().status === "failed"}>
        <div class="flex flex-1 items-center justify-center p-4 text-center text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
          {ctx.t("failed")}
        </div>
      </Show>
      <Show when={view().status === "ready"}>
        <div class="flex min-h-0 flex-1 flex-col gap-2 p-2">
          <div class="flex items-center gap-1">
            <ctx.ui.Button
              size="small"
              variant={props.notepad.mode() === "edit" ? "contrast" : "ghost-muted"}
              onClick={() => props.notepad.setMode("edit")}
            >
              {ctx.t("mode.edit")}
            </ctx.ui.Button>
            <ctx.ui.Button
              size="small"
              variant={props.notepad.mode() === "preview" ? "contrast" : "ghost-muted"}
              onClick={() => props.notepad.setMode("preview")}
            >
              {ctx.t("mode.preview")}
            </ctx.ui.Button>
            <ctx.ui.Button
              size="small"
              variant={props.notepad.mode() === "split" ? "contrast" : "ghost-muted"}
              onClick={() => props.notepad.setMode("split")}
            >
              {ctx.t("mode.split")}
            </ctx.ui.Button>
            <span class="min-w-0 flex-1 truncate text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
              {saveLabel()}
            </span>
            <ctx.ui.IconButton icon="download" size="small" label={ctx.t("save.disk")} onClick={saveToDisk} />
            <ctx.ui.IconButton icon="prompt" size="small" label={ctx.t("save.email")} onClick={emailNote} />
          </div>
          <div class="flex items-center gap-1">
            <ctx.ui.Button
              size="small"
              variant={props.notepad.activeTab() === undefined ? "contrast" : "ghost-muted"}
              onClick={() => props.notepad.setActiveTab(undefined)}
            >
              {ctx.t("category.uncategorized")}
            </ctx.ui.Button>
            <For each={tabs()}>
              {(tab) => (
                <Show
                  when={renaming() === `tab:${tab.id}`}
                  fallback={
                    <div class="flex items-center gap-0.5">
                      <ctx.ui.Button
                        size="small"
                        variant={props.notepad.activeTab() === tab.id ? "contrast" : "ghost-muted"}
                        onClick={() => props.notepad.setActiveTab(tab.id)}
                      >
                        {tab.name}
                      </ctx.ui.Button>
                      <Show when={props.notepad.activeTab() === tab.id}>
                        <ctx.ui.IconButton
                          icon="pencil-line"
                          size="small"
                          label={ctx.t("category.rename")}
                          onClick={() => {
                            setRenamed(tab.name)
                            setRenaming(`tab:${tab.id}`)
                          }}
                        />
                        <ctx.ui.IconButton
                          icon="trash"
                          size="small"
                          label={ctx.t("category.remove")}
                          onClick={() => props.notepad.removeCategory(props.session, tab.id)}
                        />
                      </Show>
                    </div>
                  }
                >
                  <ctx.ui.TextInput
                    value={renamed()}
                    label={ctx.t("category.rename")}
                    onInput={setRenamed}
                    onSubmit={commitRename}
                    class="w-24"
                  />
                </Show>
              )}
            </For>
            <ctx.ui.IconButton
              icon="plus"
              size="small"
              label={ctx.t("category.add")}
              onClick={() => {
                const id = props.notepad.addCategory(props.session, ctx.t("category.new"))

                if (!id) return
                props.notepad.setActiveTab(id)
                setRenamed(ctx.t("category.new"))
                setRenaming(`tab:${id}`)
              }}
            />
          </div>
          <div class="flex items-center justify-end">
            <ctx.ui.IconButton icon="plus" size="small" label={ctx.t("note.add")} onClick={() => props.notepad.newNote(props.session)} />
          </div>
          <div class="flex min-h-0 max-h-[30%] flex-col gap-0.5 overflow-y-auto" data-scrollable>
            <Show when={notes().length === 0}>
              <span class="px-1 py-1 text-[12px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                {ctx.t("note.empty")}
              </span>
            </Show>
            <For each={notes()}>
              {(item) => (
                <div class="group flex items-center gap-0.5 rounded-[4px] px-1 hover:bg-v2-overlay-simple-overlay-hover">
                  <Show
                    when={renaming() === `note:${item.id}`}
                    fallback={
                      <button
                        type="button"
                        class="min-w-0 flex-1 truncate py-1 text-left text-[13px] leading-[var(--line-height-compact)]"
                        onClick={() => props.notepad.setActiveNote(item.id)}
                      >
                        {item.title || ctx.t("note.untitled")}
                      </button>
                    }
                  >
                    <ctx.ui.TextInput
                      value={renamed()}
                      label={ctx.t("note.rename")}
                      onInput={setRenamed}
                      onSubmit={commitRename}
                      class="flex-1"
                    />
                  </Show>
                  <ctx.ui.IconButton
                    icon="pencil-line"
                    size="small"
                    label={ctx.t("note.rename")}
                    class="opacity-0 group-hover:opacity-100"
                    onClick={() => {
                      setRenamed(item.title)
                      setRenaming(`note:${item.id}`)
                    }}
                  />
                  <ctx.ui.IconButton
                    icon="trash"
                    size="small"
                    label={ctx.t("note.remove")}
                    class="opacity-0 group-hover:opacity-100"
                    onClick={() => askDeleteNote(item.id)}
                  />
                </div>
              )}
            </For>
          </div>
          <Show
            when={note()}
            fallback={
              <div class="flex min-h-0 flex-1 items-center justify-center text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-faint">
                {ctx.t("note.select")}
              </div>
            }
          >
            {(current) => (
              <div class="flex min-h-0 flex-1 gap-2">
                <Show when={props.notepad.mode() !== "preview"}>
                  <textarea
                    class="min-h-0 flex-1 resize-none rounded-[6px] border border-v2-border-border-base bg-transparent p-2 font-mono text-[13px] leading-[var(--line-height-base)] outline-none"
                    value={current().markdown}
                    placeholder={ctx.t("note.placeholder")}
                    onInput={(event) => props.notepad.editNote(props.session, current().id, { markdown: event.currentTarget.value })}
                  />
                </Show>
                <Show when={props.notepad.mode() !== "edit"}>
                  <ctx.ui.Markdown text={current().markdown} class="min-h-0 flex-1 overflow-y-auto" />
                </Show>
              </div>
            )}
          </Show>
        </div>
      </Show>
    </div>
  )
}