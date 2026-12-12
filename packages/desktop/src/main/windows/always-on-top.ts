import { BrowserWindow, clipboard, ClipboardItem } from "electron"
import { getStore } from "../storage/store"
import { ALWAYS_ON_TOP_KEY } from "../storage/keys"

export function storedAlwaysOnTop() {
  return getStore().get(ALWAYS_ON_TOP_KEY) === true
}

// Main saves the pin and applies it to every window, so a relaunch keeps the choice.
export function setAlwaysOnTop(pinned: boolean) {
  if (storedAlwaysOnTop() !== pinned) getStore().set(ALWAYS_ON_TOP_KEY, pinned)
  BrowserWindow.getAllWindows().forEach((win) => win.setAlwaysOnTop(pinned))
}

export async function captureToClipboard(win: BrowserWindow | null) {
  if (!win || win.isDestroyed()) return false

  const image = await win.webContents.capturePage()

  if (image.isEmpty()) return false

  // Electron 44 writes clipboard entries as MIME-typed items; a PNG blob is the image form.
  const png = new Uint8Array(image.toPNG())

  await clipboard.write([new ClipboardItem({ "image/png": new Blob([png], { type: "image/png" }) })])

  return true
}