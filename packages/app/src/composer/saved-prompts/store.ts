import { createRoot } from "solid-js"
import { Schema } from "effect"
import { uuid } from "@opencode/util/uuid"
import { Persistence } from "@/runtime/persistence/schema"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { usePlatform, type Platform } from "@/runtime/platform/platform"
import {
  deleteFolderFrom,
  folderParentKey,
  folderSiblingIds,
  promptFolderKey,
  promptSiblingIds,
  shiftedSiblingIds,
  withFolderOrder,
  withPromptOrder,
  type SavedFolderEntry,
  type SavedPromptEntry,
} from "./tree"

export { folderAncestors, folderPath, promptGroups, promptSiblingIds, folderSiblingIds, shiftedSiblingIds, withFolderOrder, withPromptOrder, folderRows } from "./tree"

export type { FolderRow, PromptGroup, SavedFolderEntry, SavedPromptEntry } from "./tree"

export const SavedPromptsSchema = Persistence.struct({
  folders: Persistence.record(
    Persistence.struct({
      name: Schema.String,
      parentId: Persistence.optional(Schema.String),
      order: Persistence.optional(Schema.Number),
    }),
  ),
  prompts: Persistence.record(
    Persistence.struct({
      title: Schema.String,
      text: Schema.String,
      folderId: Persistence.optional(Schema.String),
      order: Persistence.optional(Schema.Number),
    }),
  ),
})

type Store = ReturnType<typeof open>

// One library for the window: the composer's menu and the manager edit and read the same prompts.
let shared: Store | undefined

/** The saved prompt library, shared by every composer and the manager dialog. */
export function useSavedPrompts() {
  const platform = usePlatform()

  return (shared ??= createRoot(() => open(platform)))
}

function open(platform: Platform) {
  const [store, setStore] = persisted(
    { ...Persist.global("saved-prompts"), sync: true },
    SavedPromptsSchema,
    { folders: {}, prompts: {} },
    platform,
  )

  return {
    folders: (): Record<string, SavedFolderEntry> => store.folders,
    prompts: (): Record<string, SavedPromptEntry> => store.prompts,

    createFolder(name: string, parentId?: string) {
      const id = uuid()

      setStore("folders", { ...store.folders, [id]: parentId === undefined ? { name } : { name, parentId } })

      return id
    },

    renameFolder(id: string, name: string) {
      const entry = store.folders[id]

      if (entry === undefined) return
      setStore("folders", { ...store.folders, [id]: { ...entry, name } })
    },

    deleteFolder(id: string) {
      const next = deleteFolderFrom(store.folders, store.prompts, id)
      setStore("folders", next.folders)
      setStore("prompts", next.prompts)
    },

    createPrompt(folderId?: string) {
      const id = uuid()

      setStore("prompts", { ...store.prompts, [id]: folderId === undefined ? { title: "", text: "" } : { title: "", text: "", folderId } })

      return id
    },

    // Merges the edited fields only: the prompt keeps the folder it was created in.
    savePrompt(id: string, patch: { title: string; text: string }) {
      const entry = store.prompts[id]

      if (entry === undefined) return
      setStore("prompts", { ...store.prompts, [id]: { ...entry, ...patch } })
    },

    deletePrompt(id: string) {
      const next = Object.fromEntries(Object.entries(store.prompts).filter(([promptId]) => promptId !== id))
      setStore("prompts", next)
    },

    movePrompt(id: string, folderId?: string) {
      const entry = store.prompts[id]

      if (entry === undefined) return
      const { folderId: _dropped, ...rest } = entry
      setStore("prompts", { ...store.prompts, [id]: folderId === undefined ? rest : { ...rest, folderId } })
    },

    // Both moves rewrite the whole sibling group with sequential orders, so display order has one source.
    movePromptInFolder(id: string, delta: -1 | 1) {
      const entry = store.prompts[id]

      if (entry === undefined) return
      const ids = promptSiblingIds(store.prompts, store.folders, promptFolderKey(entry, store.folders))
      const next = shiftedSiblingIds(ids, id, delta)

      if (next === null) return
      setStore("prompts", withPromptOrder(next, store.prompts))
    },

    moveFolderInTree(id: string, delta: -1 | 1) {
      const entry = store.folders[id]

      if (entry === undefined) return
      const ids = folderSiblingIds(store.folders, folderParentKey(entry, store.folders))
      const next = shiftedSiblingIds(ids, id, delta)

      if (next === null) return
      setStore("folders", withFolderOrder(next, store.folders))
    },
  }
}