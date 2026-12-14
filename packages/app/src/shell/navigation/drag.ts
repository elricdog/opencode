import { createStore } from "solid-js/store"

/** Which row is dragged, its kind and title, the pointer and the section under it, shared by rows, sections and the ghost. */
export const [dragState, setDragState] = createStore<{
  key: string | undefined
  kind: DragKind | undefined
  title: string | undefined
  x: number
  y: number
  over: string | undefined
}>({ key: undefined, kind: undefined, title: undefined, x: 0, y: 0, over: undefined })

/** A session row dragged onto a group assigns it; a group header dragged onto another group reorders them. */
export type DragKind = "session" | "group"

/** Where a drag ended: the section under the pointer and, when it ended on one, the row. */
export type DragTarget = { section: Element | undefined; row: Element | undefined }

/**
 * Tracks the pointer from a row's pointerdown: past 4px of movement the row becomes the drag source and the
 * pointer's section the drop target; pointerup resolves with the section under the pointer, and Escape or a
 * plain click discards. A DOM change between two clicks can swallow the native dblclick, so drags start from
 * pointer events, not from a sensor library.
 */
export function beginDrag(
  key: string,
  kind: DragKind,
  title: string,
  x: number,
  y: number,
  resolve: (target: DragTarget) => void,
) {
  const start = { x, y }
  let active = false

  const sectionAt = (px: number, py: number) => document.elementFromPoint(px, py)?.closest("[data-section]") ?? undefined

  const rowAt = (px: number, py: number) => document.elementFromPoint(px, py)?.closest("[data-row]") ?? undefined

  const move = (event: PointerEvent) => {
    if (!active) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return
      active = true
      setDragState({ key, kind, title, x: event.clientX, y: event.clientY, over: undefined })
    }

    setDragState({
      x: event.clientX,
      y: event.clientY,
      over: sectionAt(event.clientX, event.clientY)?.getAttribute("data-section") ?? undefined,
    })
  }

  const up = (event: PointerEvent) => {
    cleanup()

    if (active)
      resolve({
        section: sectionAt(event.clientX, event.clientY),
        row: rowAt(event.clientX, event.clientY),
      })
  }

  const cancel = (event: KeyboardEvent) => {
    if (event.key === "Escape") cleanup()
  }

  const cleanup = () => {
    document.removeEventListener("pointermove", move)
    document.removeEventListener("pointerup", up)
    document.removeEventListener("keydown", cancel)
    setDragState({ key: undefined, kind: undefined, title: undefined, over: undefined })
  }

  document.addEventListener("pointermove", move)
  document.addEventListener("pointerup", up)
  document.addEventListener("keydown", cancel)
}