import type { NotepadData } from "./schema"

/** What the panel observes: loading the session's notepad, ready with its data and save phase, or failed. */
export type NotepadView =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; data: NotepadData; save: "idle" | "dirty" | "saving" | "saved" | "failed" }

export type NotepadEvent =
  | { type: "loaded"; data: NotepadData }
  | { type: "load-failed" }
  | { type: "edited"; data: NotepadData }
  | { type: "saving" }
  | { type: "saved" }
  | { type: "save-failed" }

export const initialNotepad = (): NotepadView => ({ status: "loading" })

export function transitionNotepad(state: NotepadView, event: NotepadEvent): NotepadView {
  switch (event.type) {
    case "loaded":
      return { status: "ready", data: event.data, save: "idle" }
    case "load-failed":
      return { status: "failed" }
    case "edited":
      return state.status === "ready" ? { ...state, data: event.data, save: "dirty" } : state
    case "saving":
      return state.status === "ready" && state.save !== "saving" ? { ...state, save: "saving" } : state
    case "saved":
      return state.status === "ready" ? { ...state, save: "saved" } : state
    case "save-failed":
      return state.status === "ready" ? { ...state, save: "failed" } : state
  }
}