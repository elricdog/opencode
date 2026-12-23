import { BrowserWindow } from "electron"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Effect, Option, Schema } from "effect"
import { StorageRpcs } from "../../shared/ipc-rpc"
import { StorageChanged } from "../../shared/ipc-rpc/events"
import { emitIpcEvent } from "../ipc-events"
import { IpcPortHandoff } from "../ipc-transport"
import { applyDebugRemote, stopDebugRemote } from "../native/debug-remote"
import { configDirectory } from "../service/service-options"
import { DesktopStorage } from "../storage"

const ServeriaKeySettings = Schema.Struct({
  general: Schema.Struct({ serveriaApiKey: Schema.optional(Schema.String) }),
})

// The background service outlives the app, so a key entered after its spawn never reaches its
// environment; the service reads this file as a fallback on every request instead.
function writeServeriaKeyFile(stored: string | undefined) {
  if (stored === undefined) return

  const key = Option.getOrUndefined(
    Schema.decodeUnknownOption(Schema.fromJsonString(ServeriaKeySettings))(stored),
  )?.general?.serveriaApiKey?.trim()

  const file = path.join(configDirectory(), "serveria-api-key")

  if (key) {
    // A fresh machine may not have the config directory yet; the service creates it at spawn, the
    // first settings save can precede that.
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, key, "utf8")
  } else rmSync(file, { force: true })
}

export const storageHandlers = StorageRpcs.toLayer(
  Effect.gen(function* () {
    const storage = yield* DesktopStorage.Service
    const handoff = yield* IpcPortHandoff

    // The remote debug listener follows the same settings blob as the key file, from startup on.
    applyDebugRemote(storage.state.items("default.dat").items["settings.v3"])
    yield* Effect.addFinalizer(() => Effect.sync(stopDebugRemote))

    return StorageRpcs.of({
      StorageItems: ({ name }) => Effect.sync(() => storage.state.items(name)),
      StorageUpdate: ({ name, insert, remove }, context) =>
        Effect.sync(() => {
          const revision = storage.state.update(name, insert, remove)

          // The renderer persists settings in the `default.dat` namespace (the desktop platform
          // storage default); watching any other name would never fire and the key file would stay
          // missing while the service reports no key.
          if (name === "default.dat") {
            writeServeriaKeyFile(insert["settings.v3"])
            applyDebugRemote(insert["settings.v3"])
          }

          // Other windows hold their own copy of this namespace; tell them what moved. A reloading
          // window's new document is another copy too: an unloading document's flush reaches it.
          const event = new StorageChanged({ name, insert, remove, revision })

          for (const win of BrowserWindow.getAllWindows()) {
            if (!handoff.isCurrentClient(win.webContents, context.client.id)) emitIpcEvent(win.webContents, event)
          }

          return revision
        }),
      StorageClear: ({ name }) => Effect.sync(() => storage.state.clear(name)),
      DraftsGet: ({ key }) => Effect.sync(() => storage.drafts.get(key)),
      DraftsSet: ({ key, value, strict }) => Effect.sync(() => storage.drafts.set(key, value, strict)),
      DraftsDelete: ({ key }) => Effect.sync(() => void storage.drafts.set(key, null)),
      DraftsPutBlob: ({ data }) => Effect.sync(() => storage.drafts.putBlob(data)),
      DraftsGetBlob: ({ id }) => Effect.sync(() => storage.drafts.getBlob(id)),
    })
  }),
)
