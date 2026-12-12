import { createSignal } from "solid-js"
import { api } from "../api"

const [alwaysOnTop, setAlwaysOnTopSignal] = createSignal(false)

// A renderer reload keeps the pin, so seed it from main unless something newer already set it.
void api
  .getAlwaysOnTop()
  .then((pinned) => setAlwaysOnTopSignal(pinned), () => undefined)

const setAlwaysOnTop = (pinned: boolean) => {
  setAlwaysOnTopSignal(pinned)

  return api.setAlwaysOnTop(pinned)
}

const captureToClipboard = () => api.captureToClipboard()

export { alwaysOnTop, captureToClipboard, setAlwaysOnTop }