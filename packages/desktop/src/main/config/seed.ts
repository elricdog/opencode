import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { getStore } from "../storage/store"
import { GLOBAL_CONFIG_SEEDED_KEY } from "../storage/keys"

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
