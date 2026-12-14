import { createSignal, onCleanup } from "solid-js"
import type { MountedSession } from "@opencode/plugin/gui"
import type { SessionInfo } from "@opencode/client/promise"
import {
  addNote,
  addTab,
  notepadData,
  notepadMetadata,
  removeNote,
  removeTab,
  renameTab,
  updateNote,
  type NotepadData,
} from "./schema"
import { initialNotepad, transitionNotepad, type NotepadEvent, type NotepadView } from "./machine"

const SAVE_DEBOUNCE_MS = 600

export type NotepadModel = ReturnType<typeof createNotepad>

/** One routed session's notepad: load, edit with debounced autosave into the session metadata, and selection. */
export function createNotepad() {
  const [view, setView] = createSignal<NotepadView>(initialNotepad())
  const [activeTab, setActiveTab] = createSignal<string | undefined>(undefined)
  const [activeNote, setActiveNote] = createSignal<string | undefined>(undefined)
  const [mode, setMode] = createSignal<"edit" | "preview" | "split">("split")
  // The note each category tab last showed, so switching tabs brings its note back.
  const [tabNotes, setTabNotes] = createSignal<Record<string, string | undefined>>({})
  let metadata: SessionInfo["metadata"]
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0

  onCleanup(() => {
    if (saveTimer !== undefined) clearTimeout(saveTimer)
  })

  const dispatch = (event: NotepadEvent) => setView((previous) => transitionNotepad(previous, event))

  const tabKey = (tab: string | undefined) => tab ?? "none"

  const startNote = (session: MountedSession, data: NotepadData) => {
    const added = addNote(data, activeTab(), Date.now())
    commit(session, added.data)
    setActiveNote(added.note.id)

    return added.note.id
  }

  const load = (session: MountedSession) => {
    const current = ++attempt

    if (saveTimer !== undefined) clearTimeout(saveTimer)
    setView(initialNotepad())
    setActiveTab(undefined)
    setActiveNote(undefined)
    setTabNotes({})

    void session.server.client.session
      .get({ sessionID: session.id })
      .then(
        (info) => {
          if (current !== attempt) return
          metadata = info.metadata
          const data = notepadData(info.metadata)

          dispatch({ type: "loaded", data })

          // Opening a session whose notepad holds no notes starts its first one.
          if (data.notes.length === 0) startNote(session, data)
        },
        () => {
          if (current === attempt) dispatch({ type: "load-failed" })
        },
      )
  }

  const flush = (session: MountedSession) => {
    const current = view()

    if (current.status !== "ready" || current.save === "saving") return

    dispatch({ type: "saving" })
    const written = notepadMetadata(metadata, current.data)

    void session.server.client.session
      .update({ sessionID: session.id, metadata: written })
      .then(
        () => {
          metadata = written
          dispatch({ type: "saved" })
        },
        () => dispatch({ type: "save-failed" }),
      )
  }

  const commit = (session: MountedSession, data: NotepadData) => {
    dispatch({ type: "edited", data })

    if (saveTimer !== undefined) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => flush(session), SAVE_DEBOUNCE_MS)
  }

  const ready = () => {
    const current = view()

    return current.status === "ready" ? current.data : undefined
  }

  const selectTab = (tab: string | undefined) => {
    setTabNotes((previous) => ({ ...previous, [tabKey(activeTab())]: activeNote() }))
    setActiveTab(tab)

    const current = view()
    const remembered = tabNotes()[tabKey(tab)]

    setActiveNote(
      current.status === "ready" && remembered !== undefined && current.data.notes.some((note) => note.id === remembered)
        ? remembered
        : undefined,
    )
  }

  return {
    view,
    activeTab,
    activeNote,
    mode,
    setMode,
    selectTab,
    setActiveNote,
    load,
    flush,
    addCategory: (session: MountedSession, name: string) => {
      const data = ready()

      if (!data) return undefined

      const added = addTab(data, name)
      commit(session, added.data)

      return added.tab.id
    },
    renameCategory: (session: MountedSession, id: string, name: string) => {
      const data = ready()

      if (data) commit(session, renameTab(data, id, name))
    },
    removeCategory: (session: MountedSession, id: string) => {
      const data = ready()

      if (!data) return
      commit(session, removeTab(data, id))

      if (activeTab() === id) selectTab(undefined)
    },
    newNote: (session: MountedSession) => {
      const data = ready()

      return data ? startNote(session, data) : undefined
    },
    editNote: (session: MountedSession, id: string, patch: { title?: string; markdown?: string }) => {
      const data = ready()

      if (data) commit(session, updateNote(data, id, patch, Date.now()))
    },
    deleteNote: (session: MountedSession, id: string) => {
      const data = ready()

      if (!data) return
      commit(session, removeNote(data, id))

      if (activeNote() === id) setActiveNote(undefined)
      setTabNotes((previous) => {
        const kept: Record<string, string | undefined> = {}

        for (const [key, value] of Object.entries(previous)) {
          if (value !== id) kept[key] = value
        }

        return kept
      })
    },
  }
}