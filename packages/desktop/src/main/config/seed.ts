import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { Option, Schema } from "effect"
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
// Recipients add their own API keys in Settings > Providers; machine-specific plugins are deliberately
// not part of the seed. The bundled development MCP servers ship disabled (see BUNDLED_MCP).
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

// Development MCP servers shipped with the installer: listed in Settings > Extensions, disabled until
// the developer enables them, each with a one-line description of what it is for.
type BundledMcpEntry = {
  type: "local"
  command: string[]
  disabled: boolean
  description: string
  environment?: Record<string, string>
  protocol?: "auto" | "legacy" | "2026-07-28"
  timeout?: { startup: number }
}

// A fresh install has an empty npx/uvx cache: the first start downloads the package before the server can
// answer initialize, which the default 30 s startup timeout does not cover. The bundled servers get a
// generous first-run window; once connected the cache is warm and the default applies again.
const BUNDLED_STARTUP_TIMEOUT = { startup: 300_000 }

const bundledMcp = (
  description: string,
  command: readonly string[],
  extra?: { readonly environment?: Record<string, string>; readonly protocol?: "auto" | "legacy" | "2026-07-28" },
): BundledMcpEntry => {
  const entry: BundledMcpEntry = {
    type: "local",
    command: [...command],
    disabled: true,
    description,
    timeout: BUNDLED_STARTUP_TIMEOUT,
  }

  if (extra?.environment) entry.environment = extra.environment

  if (extra?.protocol) entry.protocol = extra.protocol

  return entry
}

const BUNDLED_MCP = {
  playwright: bundledMcp("Drive a real browser: navigate, click, type and screenshot to test web apps end to end", [
    "npx",
    "-y",
    "@playwright/mcp@latest",
  ]),
  "chrome-devtools": bundledMcp("Inspect and debug a live Chrome tab: console, network, DOM and traces", [
    "npx",
    "-y",
    "chrome-devtools-mcp@latest",
  ]),
  // The graph lives in the home directory: the server's default sits inside the npx cache, which
  // package updates and cache clears delete.
  memory: bundledMcp(
    "Keep a persistent knowledge graph of facts across sessions",
    ["npx", "-y", "@modelcontextprotocol/server-memory@latest"],
    { environment: { MEMORY_FILE_PATH: "~/opencode-memory.jsonl" } },
  ),
  "sequential-thinking": bundledMcp("Break complex problems into structured step-by-step reasoning", [
    "npx",
    "-y",
    "@modelcontextprotocol/server-sequential-thinking@latest",
  ]),
  context7: bundledMcp("Fetch up-to-date library and framework documentation on demand", [
    "npx",
    "-y",
    "@upstash/context7-mcp@latest",
  ]),
  filesystem: bundledMcp("Read, write and search files inside the workspace directory", [
    "npx",
    "-y",
    "@modelcontextprotocol/server-filesystem@latest",
    ".",
  ]),
  everything: bundledMcp("Reference server with one example tool per MCP feature, to test clients", [
    "npx",
    "-y",
    "@modelcontextprotocol/server-everything@latest",
  ]),
  shadcn: bundledMcp("Browse and add shadcn/ui components to the project", ["npx", "-y", "shadcn@latest", "mcp"]),
  fetch: bundledMcp("Fetch web pages and APIs over HTTP and return readable content", [
    "npx",
    "-y",
    "@kazuph/mcp-fetch@latest",
  ]),
  // `serve` runs the stdio server; the bare command only prints the CLI usage. The server rejects the
  // legacy initialize handshake, so the revision it serves is pinned instead of auto-negotiated.
  "windows-mcp": bundledMcp("Automate Windows: navigate files, control applications and interact with the UI", [
    "uvx",
    "windows-mcp",
    "serve",
  ], { protocol: "2026-07-28" }),
}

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
  // The native `servers` shape, so the config decoder keeps each entry's description, disabled flag and protocol
  // instead of routing them through the lossy legacy MCP schema.
  mcp: { servers: BUNDLED_MCP },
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

const decodeConfig = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json))

const decodeMcp = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Json))

// A legacy flat MCP entry is a server object: it carries a `type` discriminator, unlike `servers` and `timeout`.
const isLegacyServer = (value: Schema.Json): boolean => {
  if (value === null) return false
  // SAFETY: every mcp value is JSON; a primitive has no `type`, so it reads undefined and fails the discriminator.
  const type = (value as { type?: string }).type

  return type === "local" || type === "remote"
}

const ServerRecord = Schema.Record(Schema.String, Schema.Json)

// Existing installs keep their config; lift any legacy flat MCP entries into the native `servers` shape and add the
// bundled entries they lack, never dropping an entry the user configured.
export function mergeBundledMcp(directory: string) {
  for (const name of ["opencode.jsonc", "opencode.json"]) {
    const file = path.join(directory, name)

    if (!existsSync(file)) continue

    let current: Record<string, Schema.Json>

    try {
      const decoded = decodeConfig(JSON.parse(readFileSync(file, "utf8")))

      if (Option.isNone(decoded)) return

      current = decoded.value
    } catch {
      return // A commented config stays untouched rather than losing its comments.
    }

    const mcp = Option.getOrUndefined(decodeConfig(current.mcp)) ?? {}
    const servers: Record<string, Schema.Json> = Option.getOrUndefined(decodeMcp(mcp.servers)) ?? {}
    let changed = false

    // A legacy flat entry (mcp.<name>) is decoded through the lossy V1 schema, which drops description, disabled and
    // protocol. Lift it into the native `servers` shape, keeping every field, so those survive.
    for (const [key, value] of Object.entries(mcp)) {
      if (key === "servers" || key === "timeout" || !isLegacyServer(value)) continue

      if (servers[key] === undefined) {
        servers[key] = value
        changed = true
      }
    }

    for (const [key, value] of Object.entries(BUNDLED_MCP)) {
      const existing = servers[key]

      if (existing === undefined) {
        servers[key] = value
        changed = true
        continue
      }

      // An existing entry predating the first-run window would die on its cold npx/uvx download; give it
      // the bundled one unless the user configured a timeout of their own.
      const record = Option.getOrUndefined(Schema.decodeUnknownOption(ServerRecord)(existing))

      if (record !== undefined && record.timeout === undefined) {
        servers[key] = { ...record, timeout: BUNDLED_STARTUP_TIMEOUT }
        changed = true
      }
    }

    if (!changed) return

    const timeout = mcp.timeout

    current.mcp = timeout === undefined ? { servers } : { timeout, servers }
    writeFileSync(file, `${JSON.stringify(current, null, 2)}\n`)

    return
  }
}

export function seedGlobalConfig() {
  const store = getStore()
  const directory = globalConfigDirectory()

  if (store.get(GLOBAL_CONFIG_SEEDED_KEY) === true) {
    try {
      mergeBundledMcp(directory)
    } catch {
      // Merging must never block startup; the next launch retries.
    }

    return
  }

  try {
    seedConfigDirectory(directory)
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
