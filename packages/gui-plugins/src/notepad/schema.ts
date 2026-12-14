import { Option, Schema } from "effect"
import type { SessionInfo } from "@opencode/client/promise"
import { uuid } from "@opencode/util/uuid"

/** One category tab of the notepad. */
export const NotepadTab = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
})

/** One annotation. An absent `tabId` places it under Uncategorized. */
export const NotepadNote = Schema.Struct({
  id: Schema.String,
  tabId: Schema.optional(Schema.String),
  title: Schema.String,
  markdown: Schema.String,
  created: Schema.Number,
  updated: Schema.Number,
})

/** The notepad as it lives in the session metadata under `notepad`. */
export const NotepadData = Schema.Struct({
  tabs: Schema.Array(NotepadTab),
  notes: Schema.Array(NotepadNote),
})

export type NotepadTab = typeof NotepadTab.Type

export type NotepadNote = typeof NotepadNote.Type

export type NotepadData = typeof NotepadData.Type

export const emptyNotepad = (): NotepadData => ({ tabs: [], notes: [] })

/** The notepad stored in the session metadata; absent or malformed reads as empty. */
export function notepadData(metadata: SessionInfo["metadata"]): NotepadData {
  const record = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json))(metadata ?? {})
  const raw = Option.getOrUndefined(record)?.notepad
  const decoded = Schema.decodeUnknownOption(NotepadData)(raw)

  return Option.getOrUndefined(decoded) ?? emptyNotepad()
}

/** The metadata to write back, keeping every other key the session carries. */
export function notepadMetadata(metadata: SessionInfo["metadata"], data: NotepadData): SessionInfo["metadata"] {
  return {
    ...(metadata ?? {}),
    notepad: {
      tabs: data.tabs.map((tab) => ({ id: tab.id, name: tab.name })),
      notes: data.notes.map((note) => ({ ...note })),
    },
  }
}

export function addTab(data: NotepadData, name: string) {
  const tab: NotepadTab = { id: uuid(), name }

  return { data: { ...data, tabs: [...data.tabs, tab] }, tab }
}

export function renameTab(data: NotepadData, id: string, name: string): NotepadData {
  return { ...data, tabs: data.tabs.map((tab) => (tab.id === id ? { ...tab, name } : tab)) }
}

/** Deletes a category; its notes move to Uncategorized rather than going away. */
export function removeTab(data: NotepadData, id: string): NotepadData {
  return {
    ...data,
    tabs: data.tabs.filter((tab) => tab.id !== id),
    notes: data.notes.map((note) => {
      if (note.tabId !== id) return note

      const { tabId: _tabId, ...rest } = note

      return rest
    }),
  }
}

export function addNote(data: NotepadData, tabId: string | undefined, now: number) {
  const note: NotepadNote =
    tabId === undefined
      ? { id: uuid(), title: "", markdown: "", created: now, updated: now }
      : { id: uuid(), title: "", markdown: "", created: now, updated: now, tabId }

  return { data: { ...data, notes: [...data.notes, note] }, note }
}

export function updateNote(
  data: NotepadData,
  id: string,
  patch: { title?: string; markdown?: string },
  now: number,
): NotepadData {
  return {
    ...data,
    notes: data.notes.map((note) => (note.id === id ? { ...note, ...patch, updated: now } : note)),
  }
}

export function removeNote(data: NotepadData, id: string): NotepadData {
  return { ...data, notes: data.notes.filter((note) => note.id !== id) }
}

/** A file-name-safe slug of a note title, as the session export names its files. */
export function noteSlug(title: string) {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gi, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "")

  return clean || "note"
}