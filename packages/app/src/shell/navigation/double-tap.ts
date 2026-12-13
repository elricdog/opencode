/**
 * Two clicks on the same element within half a second call `onDouble`. The native dblclick is unreliable here:
 * a DOM change between the two clicks (a collapse, a navigation) suppresses it, so surfaces that rename in
 * place detect the second tap themselves.
 */
export function useDoubleTap(onDouble: () => void) {
  let last: { el: Element; at: number } | undefined

  return (event: Event) => {
    // SAFETY: the handler runs on the element it was attached to, so currentTarget is that element.
    const el = event.currentTarget as Element
    const now = Date.now()

    if (last?.el === el && now - last.at < 500) {
      last = undefined
      onDouble()

      return
    }

    last = { el, at: now }
  }
}