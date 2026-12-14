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
  let metadata: SessionInfo["metadata"]
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0

  onCleanup(() => {
    if (saveTimer !== undefined) clearTimeout(saveTimer)
  })

  const dispatch = (event: NotepadEvent) => setView((previous) => transitionNotepad(previous, event))

  const load = (session: MountedSession) => {
    const current = ++attempt

    if (saveTimer !== undefined) clearTimeout(saveTimer)
    setView(initialNotepad())
    setActiveTab(undefined)
    setActiveNote(undefined)

    void session.server.client.session
      .get({ sessionID: session.id })
      .then(
        (info) => {
          if (current !== attempt) return
          metadata = info.metadata
          dispatch({ type: "loaded", data: notepadData(info.metadata) })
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

  return {
    view,
    activeTab,
    activeNote,
    mode,
    setMode,
    setActiveTab,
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

      if (activeTab() === id) setActiveTab(undefined)
    },
    newNote: (session: MountedSession) => {
      const data = ready()

      if (!data) return undefined

      const added = addNote(data, activeTab(), Date.now())
      commit(session, added.data)
      setActiveNote(added.note.id)

      return added.note.id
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
    },
  }
}