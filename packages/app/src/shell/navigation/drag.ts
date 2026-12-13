import { createStore } from "solid-js/store"

/** Which row is dragged, its title, the pointer and the section under it, shared by rows, sections and the ghost. */
export const [dragState, setDragState] = createStore<{
  key: string | undefined
  title: string | undefined
  x: number
  y: number
  over: string | undefined
}>({ key: undefined, title: undefined, x: 0, y: 0, over: undefined })

/**
 * Tracks the pointer from a row's pointerdown: past 4px of movement the row becomes the drag source and the
 * pointer's section the drop target; pointerup resolves with the section under the pointer, and Escape or a
 * plain click discards. A DOM change between two clicks can swallow the native dblclick, so drags start from
 * pointer events, not from a sensor library.
 */
export function beginDrag(
  key: string,
  title: string,
  x: number,
  y: number,
  resolve: (section: Element | undefined) => void,
) {
  const start = { x, y }
  let active = false

  const sectionAt = (px: number, py: number) => document.elementFromPoint(px, py)?.closest("[data-section]") ?? undefined

  const move = (event: PointerEvent) => {
    if (!active) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return
      active = true
      setDragState({ key, title, x: event.clientX, y: event.clientY, over: undefined })
    }

    setDragState({
      x: event.clientX,
      y: event.clientY,
      over: sectionAt(event.clientX, event.clientY)?.getAttribute("data-section") ?? undefined,
    })
  }

  const up = (event: PointerEvent) => {
    cleanup()

    if (active) resolve(sectionAt(event.clientX, event.clientY))
  }

  const cancel = (event: KeyboardEvent) => {
    if (event.key === "Escape") cleanup()
  }

  const cleanup = () => {
    document.removeEventListener("pointermove", move)
    document.removeEventListener("pointerup", up)
    document.removeEventListener("keydown", cancel)
    setDragState({ key: undefined, title: undefined, over: undefined })
  }

  document.addEventListener("pointermove", move)
  document.addEventListener("pointerup", up)
  document.addEventListener("keydown", cancel)
}