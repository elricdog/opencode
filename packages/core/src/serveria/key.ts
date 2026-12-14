export * as ServeriaKey from "./key.js"

import { existsSync, readFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { Effect } from "effect"

const KEY_FILE = "serveria-api-key"

export function configDir() {
  return (
    process.env.OPENCODE_CONFIG_DIR ??
    path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "opencode")
  )
}

export function keyFile() {
  return path.join(configDir(), KEY_FILE)
}

// Synchronous on purpose: the resolver stays context-free so every caller, tests included, keeps
// its own service set.
function readKeyFile(): string | undefined {
  const file = keyFile()

  if (!existsSync(file)) return undefined

  return readFileSync(file, "utf8").trim() || undefined
}

/**
 * The ServerIA key in priority order: the environment variable, then the file the Desktop writes
 * when the settings field changes. A running service outlives its spawn environment, so the file
 * is the live source until the service respawns.
 */
export const resolve = Effect.fn("ServeriaKey.resolve")(function* () {
  return process.env.SERVERIA_API_KEY ?? readKeyFile()
})