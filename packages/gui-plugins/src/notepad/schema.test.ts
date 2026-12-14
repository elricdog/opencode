import { describe, expect, test } from "bun:test"
import {
  addNote,
  addTab,
  emptyNotepad,
  noteSlug,
  notepadData,
  notepadMetadata,
  removeNote,
  removeTab,
  renameTab,
  updateNote,
} from "./schema"

describe("notepad schema", () => {
  test("notepadData reads the metadata notepad and falls back to empty", () => {
    expect(notepadData(undefined)).toEqual(emptyNotepad())
    expect(notepadData({})).toEqual(emptyNotepad())

    const data = { tabs: [{ id: "t1", name: "Work" }], notes: [] }

    expect(notepadData({ notepad: data })).toEqual(data)
    expect(notepadData({ notepad: "broken" })).toEqual(emptyNotepad())
  })

  test("notepadMetadata keeps the other metadata keys", () => {
    const written = notepadMetadata({ utilities: { refine: { enabled: true } } }, emptyNotepad())

    expect(written).toEqual({
      utilities: { refine: { enabled: true } },
      notepad: { tabs: [], notes: [] },
    })
  })

  test("deleting a category moves its notes to uncategorized", () => {
    const { data, tab } = addTab(emptyNotepad(), "Work")
    const withNote = addNote(data, tab.id, 1).data
    const renamed = renameTab(withNote, tab.id, "Jobs")

    expect(renamed.tabs[0]?.name).toBe("Jobs")

    const removed = removeTab(renamed, tab.id)

    expect(removed.tabs).toEqual([])
    expect(removed.notes[0]?.tabId).toBeUndefined()
  })

  test("note CRUD updates and removes", () => {
    const { data, note } = addNote(emptyNotepad(), undefined, 5)

    expect(data.notes).toHaveLength(1)

    const updated = updateNote(data, note.id, { title: "Idea", markdown: "# x" }, 9)

    expect(updated.notes[0]).toMatchObject({ title: "Idea", markdown: "# x", updated: 9, created: 5 })
    expect(removeNote(updated, note.id).notes).toEqual([])
  })

  test("noteSlug mirrors the session export naming", () => {
    expect(noteSlug("My Idea!")).toBe("my-idea")
    expect(noteSlug("")).toBe("note")
  })
})