import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { getStore, type SettingsStore } from "../storage/store"
import {
  BACKGROUND_COLOR_KEY,
  BACKGROUND_NOTICE_SHOWN_KEY,
  FIRST_LAUNCH_ONBOARDING_COMPLETE_KEY,
  GLOBAL_CONFIG_SEEDED_KEY,
  PINCH_ZOOM_ENABLED_KEY,
} from "../storage/keys"

// SMIOpenCode defaults: the SMI OpenAI-compatible providers and the default model, without credentials.
// Recipients add their own API keys in Settings > Providers; machine-specific plugins and MCP servers
// are deliberately not part of the seed.
const qwen = (name: string, context: number) => ({
  name,
  modelID: "qwen",
  capabilities: {
    tools: true,
    input: ["text", "image"],
    output: ["text"],
    temperature: true,
    reasoning: { supported: true, toggle: true, effort: ["none", "low", "medium", "high", "xhigh"] },
  },
  compatibility: { reasoningField: "reasoning_content", maxTokensField: "max_tokens" },
  limit: { context, output: 32768 },
})

const provider = (name: string, baseURL: string, label: string) => ({
  name,
  package: "@opencode/ai/providers/openai-compatible",
  settings: { baseURL },
  models: {
    qwen: qwen(`${label} Qwen (512K)`, 524288),
    "qwen-768k": qwen(`${label} Qwen (768K)`, 786432),
    "qwen-1m": qwen(`${label} Qwen (1M)`, 1048576),
  },
})

const SMI_DEFAULTS = {
  $schema: "https://opencode.ai/config.json",
  model: "serveria/qwen",
  providers: {
    serveria: provider("SERVERIA-1", "https://serveria.smi2000.net:9090/v1", "SERVERIA-1"),
    oribell: provider("ORIBELL", "https://smi2000.smi2000.net:8090/v1", "ORIBELL"),
  },
  agents: { title: { model: "serveria/qwen-768k" } },
  // The fork's self-hosted OpenTunnel relay, so remote access pairs through SMI2000's server, not the hosted default.
  experimental: { opentunnel_api: "https://serveriatunnel.smi2000.net:9091" },
}

export function globalConfigDirectory() {
  return (
    process.env.OPENCODE_CONFIG_DIR ??
    path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "opencode")
  )
}

// Returns true when the seed was written. An existing opencode.json or opencode.jsonc always wins.
export function seedConfigDirectory(directory: string) {
  const names = ["opencode.json", "opencode.jsonc"]

  if (names.some((name) => existsSync(path.join(directory, name)))) return false
  mkdirSync(directory, { recursive: true })
  writeFileSync(path.join(directory, "opencode.jsonc"), `${JSON.stringify(SMI_DEFAULTS, null, 2)}\n`)

  return true
}

export function seedGlobalConfig() {
  const store = getStore()

  if (store.get(GLOBAL_CONFIG_SEEDED_KEY) === true) return

  try {
    seedConfigDirectory(globalConfigDirectory())
    store.set(GLOBAL_CONFIG_SEEDED_KEY, true)
  } catch {
    // Seeding must never block startup; the flag stays unset so the next launch retries.
  }
}

// The fork's factory settings: the configured reference machine's appearance and first-run state, so
// a fresh install opens the way SMIOpenCode ships. The theme itself is seeded in the renderer HTML
// (localStorage), which this store cannot reach.
const FACTORY_SETTINGS = {
  [BACKGROUND_COLOR_KEY]: "rgb(0, 10, 22)",
  [PINCH_ZOOM_ENABLED_KEY]: true,
  [BACKGROUND_NOTICE_SHOWN_KEY]: true,
  [FIRST_LAUNCH_ONBOARDING_COMPLETE_KEY]: true,
}

export function applyFactorySettings(store: SettingsStore) {
  for (const [key, value] of Object.entries(FACTORY_SETTINGS)) {
    if (store.get(key) === undefined) store.set(key, value)
  }
}

export function seedFactorySettings() {
  try {
    applyFactorySettings(getStore())
  } catch {
    // Seeding must never block startup; the missing keys stay absent so the next launch retries.
  }
}
