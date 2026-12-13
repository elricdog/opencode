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

// ServerIA media models share the chat provider; each declares its own AI package entrypoint.
type MediaModel = {
  readonly name: string
  readonly modelID: string
  readonly type: "image" | "transcription" | "speech"
  readonly package: string
  readonly capabilities?: { readonly input: readonly string[]; readonly output: readonly string[] }
}

const provider = (name: string, baseURL: string, label: string, extra: Record<string, MediaModel> = {}) => ({
  name,
  package: "@opencode/ai/providers/openai-compatible",
  settings: { baseURL },
  models: {
    qwen: qwen(`${label} Qwen (512K)`, 524288),
    "qwen-768k": qwen(`${label} Qwen (768K)`, 786432),
    "qwen-1m": qwen(`${label} Qwen (1M)`, 1048576),
    ...extra,
  },
})

// ServerIA media models: the self-hosted server's OpenAI-compatible image, STT and TTS endpoints.
const imageModel = (modelID: string, name: string): MediaModel => ({
  name,
  modelID,
  type: "image",
  package: "@opencode/ai/providers/openai-compatible/images",
  capabilities: { input: ["text"], output: ["image"] },
})

const SMI_DEFAULTS = {
  $schema: "https://opencode.ai/config.json",
  model: "serveria/qwen",
  providers: {
    serveria: provider("SERVERIA-1", "https://serveria.smi2000.net:9090/v1", "SERVERIA-1", {
      "image-9b": imageModel("flux2-klein-9b", "SERVERIA-1 Image (Flux 2 Klein 9B)"),
      "image-4b": imageModel("flux2-klein-4b", "SERVERIA-1 Image (Flux 2 Klein 4B)"),
      stt: {
        name: "SERVERIA-1 Speech to Text",
        modelID: "whisper-large-v3-turbo",
        type: "transcription",
        package: "@opencode/ai/providers/openai-compatible/transcriptions",
      },
      tts: {
        name: "SERVERIA-1 Text to Speech",
        modelID: "omnivoice",
        type: "speech",
        package: "@opencode/ai/providers/openai-compatible/speech",
      },
    }),
    oribell: provider("ORIBELL", "https://smi2000.smi2000.net:8090/v1", "ORIBELL"),
  },
  agents: { title: { model: "serveria/qwen-768k" } },
  // ServerIA is the default web search provider; Settings > Preferences switches it.
  websearch: { provider: "serveria" },
  // The fork's self-hosted OpenTunnel relay, so remote access pairs through SMI2000's server, not the hosted default.
  experimental: {
    opentunnel_api: "https://serveriatunnel.smi2000.net:9091",
    image_generate: { model: "serveria/image-9b" },
  },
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
