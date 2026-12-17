import { describe, expect, test } from "bun:test"
import { Option, Predicate, Schema } from "effect"
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { globalConfigDirectory, seedConfigDirectory, mergeBundledMcp, applyFactorySettings } from "./seed"
import { createSettingsStore } from "../storage/store"
import {
  BACKGROUND_COLOR_KEY,
  BACKGROUND_NOTICE_SHOWN_KEY,
  FIRST_LAUNCH_ONBOARDING_COMPLETE_KEY,
  PINCH_ZOOM_ENABLED_KEY,
} from "../storage/keys"

const dir = () => mkdtempSync(path.join(tmpdir(), "smiopencode-seed-"))

describe("seedConfigDirectory", () => {
  test("writes the SMIOpenCode defaults when no global config exists", () => {
    const directory = path.join(dir(), "nested", "opencode")
    expect(seedConfigDirectory(directory)).toBe(true)
    const written = JSON.parse(readFileSync(path.join(directory, "opencode.jsonc"), "utf8"))
    expect(written.model).toBe("serveria/qwen")
    expect(Object.keys(written.providers)).toEqual(["serveria", "oribell"])
    expect(written.providers.serveria.models["qwen-768k"].limit.context).toBe(786432)
    expect(written.agents.title.model).toBe("serveria/qwen-768k")
    expect(written.websearch.provider).toBe("serveria")
    expect(written.experimental.image_generate.model).toBe("serveria/image-9b")
    expect(written.providers.serveria.models["image-9b"].modelID).toBe("flux2-klein-9b")
    expect(written.providers.serveria.models["image-4b"].modelID).toBe("flux2-klein-4b")
    expect(written.providers.serveria.models.stt.type).toBe("transcription")
    expect(written.providers.serveria.models.tts.type).toBe("speech")
  })

  test("never carries credentials into the seed", () => {
    const directory = dir()
    seedConfigDirectory(directory)
    const text = readFileSync(path.join(directory, "opencode.jsonc"), "utf8")
    expect(text).not.toContain("apiKey")
    expect(text).not.toContain("SERVERIA_API_KEY")
    // The provider credential key, not any field whose name merely starts with "env".
    expect(text).not.toContain('"env"')
  })

  test("leaves an existing opencode.json alone", () => {
    const directory = dir()
    writeFileSync(path.join(directory, "opencode.json"), '{"model":"mine"}')
    expect(seedConfigDirectory(directory)).toBe(false)
    expect(existsSync(path.join(directory, "opencode.jsonc"))).toBe(false)
    expect(readFileSync(path.join(directory, "opencode.json"), "utf8")).toBe('{"model":"mine"}')
  })

  test("honors OPENCODE_CONFIG_DIR so the prod seed lands in the app's userData", () => {
    const isolated = dir()
    const previous = process.env.OPENCODE_CONFIG_DIR
    process.env.OPENCODE_CONFIG_DIR = isolated

    try {
      expect(globalConfigDirectory()).toBe(isolated)
    } finally {
      if (previous === undefined) delete process.env.OPENCODE_CONFIG_DIR
      else process.env.OPENCODE_CONFIG_DIR = previous
    }
  })

  test("leaves an existing opencode.jsonc alone", () => {
    const directory = dir()
    writeFileSync(path.join(directory, "opencode.jsonc"), "// mine\n{}")
    expect(seedConfigDirectory(directory)).toBe(false)
    expect(readFileSync(path.join(directory, "opencode.jsonc"), "utf8")).toBe("// mine\n{}")
  })
})

describe("bundled MCP servers", () => {
  const decodeEntry = Schema.decodeUnknownOption(
    Schema.Struct({
      disabled: Schema.Boolean,
      description: Schema.String,
      command: Schema.Array(Schema.String),
      protocol: Schema.optional(Schema.String),
      environment: Schema.optional(Schema.Record(Schema.String, Schema.String)),
      timeout: Schema.optional(Schema.Struct({ startup: Schema.Number })),
    }),
  )

  // The seed writes the native `mcp.servers` shape; read the server record back out of a written config.
  const serversOf = (raw: string) => {
    // SAFETY: the seed and merge both write a JSON object whose mcp.servers is a record of server entries.
    const written = JSON.parse(raw) as { mcp?: { servers?: Record<string, Schema.Json> } }

    return written.mcp?.servers ?? {}
  }

  test("the seed ships them disabled, each with a description", () => {
    const directory = dir()
    seedConfigDirectory(directory)
    const mcp = serversOf(readFileSync(path.join(directory, "opencode.jsonc"), "utf8"))

    expect(Object.keys(mcp).length).toBeGreaterThanOrEqual(9)

    for (const entry of Object.values(mcp)) {
      const decoded = decodeEntry(entry)

      expect(Option.isSome(decoded)).toBe(true)
      expect(Option.getOrThrow(decoded).disabled).toBe(true)
      expect(Option.getOrThrow(decoded).description.length).toBeGreaterThan(0)
    }
  })

  test("the bundled commands carry the fixes verified against the servers", () => {
    const directory = dir()
    seedConfigDirectory(directory)
    const mcp = serversOf(readFileSync(path.join(directory, "opencode.jsonc"), "utf8"))
    // The bare windows-mcp command only prints CLI usage, and the server rejects the legacy handshake.
    const windows = Option.getOrThrow(decodeEntry(mcp["windows-mcp"]))
    expect(windows.command).toEqual(["uvx", "windows-mcp", "serve"])
    expect(windows.protocol).toBe("2026-07-28")
    // The memory default file sits inside the npx cache, which updates and clears delete.
    const memory = Option.getOrThrow(decodeEntry(mcp.memory))
    expect(memory.environment?.MEMORY_FILE_PATH).toBe("~/opencode-memory.jsonl")
  })

  test("the seed gives every bundled server a first-run startup window", () => {
    const directory = dir()
    seedConfigDirectory(directory)
    const mcp = serversOf(readFileSync(path.join(directory, "opencode.jsonc"), "utf8"))

    for (const entry of Object.values(mcp)) {
      const decoded = decodeEntry(entry)

      expect(Option.isSome(decoded)).toBe(true)
      // A cold npx/uvx cache downloads the package before the server answers initialize; 30 s is not enough.
      expect(Option.getOrThrow(decoded).timeout?.startup).toBe(300_000)
    }
  })

  test("merge gives an existing bundled entry the window and keeps a configured one", () => {
    const directory = dir()
    writeFileSync(
      path.join(directory, "opencode.jsonc"),
      JSON.stringify({
        mcp: {
          servers: {
            playwright: {
              type: "local",
              command: ["npx", "-y", "@playwright/mcp@latest"],
              disabled: true,
              description: "bundled playwright, no timeout yet",
            },
            memory: {
              type: "local",
              command: ["npx", "-y", "@modelcontextprotocol/server-memory@latest"],
              disabled: true,
              description: "bundled memory with a user timeout",
              timeout: { startup: 42_000 },
            },
          },
        },
      }),
    )
    mergeBundledMcp(directory)
    const mcp = serversOf(readFileSync(path.join(directory, "opencode.jsonc"), "utf8"))

    expect(Option.getOrThrow(decodeEntry(mcp.playwright)).timeout?.startup).toBe(300_000)
    expect(Option.getOrThrow(decodeEntry(mcp.memory)).timeout?.startup).toBe(42_000)
  })

  test("merge adds missing entries to an existing config without touching what is there", () => {
    const directory = dir()
    writeFileSync(
      path.join(directory, "opencode.jsonc"),
      JSON.stringify({
        model: "mine",
        mcp: { servers: { fetch: { type: "local", command: ["custom"], disabled: false, description: "custom fetch" } } },
      }),
    )
    mergeBundledMcp(directory)
    const raw = readFileSync(path.join(directory, "opencode.jsonc"), "utf8")
    const mcp = serversOf(raw)
    // SAFETY: the fixture writes model: "mine"; the merge only adds mcp.servers entries and never touches model.
    const merged = JSON.parse(raw) as { model?: string }

    expect(merged.model).toBe("mine")
    expect(Option.getOrThrow(decodeEntry(mcp.fetch)).disabled).toBe(false)
    expect(Option.getOrThrow(decodeEntry(mcp.playwright)).disabled).toBe(true)
  })

  test("merge lifts a legacy flat entry into servers, keeping its fields, and adds the missing bundled ones", () => {
    const directory = dir()
    writeFileSync(
      path.join(directory, "opencode.jsonc"),
      JSON.stringify({
        mcp: { fetch: { type: "local", command: ["custom"], disabled: false, description: "custom fetch" } },
      }),
    )
    mergeBundledMcp(directory)
    const raw = readFileSync(path.join(directory, "opencode.jsonc"), "utf8")
    const servers = serversOf(raw)
    // SAFETY: the merge lifts the flat entry into mcp.servers and drops it from the flat shape.
    const written = JSON.parse(raw) as { mcp?: { fetch?: unknown } }

    expect(written.mcp?.fetch).toBeUndefined()
    expect(Option.getOrThrow(decodeEntry(servers.fetch)).disabled).toBe(false)
    expect(Option.getOrThrow(decodeEntry(servers.fetch)).description).toBe("custom fetch")
    expect(Option.getOrThrow(decodeEntry(servers.playwright)).disabled).toBe(true)
  })

  test("merge leaves a commented config untouched", () => {
    const directory = dir()
    writeFileSync(path.join(directory, "opencode.jsonc"), "// mine\n{}")
    mergeBundledMcp(directory)
    expect(readFileSync(path.join(directory, "opencode.jsonc"), "utf8")).toBe("// mine\n{}")
  })

})

describe("applyFactorySettings", () => {
  const fresh = () => createSettingsStore(path.join(dir(), "opencode.settings"))

  test("fills the factory keys on a fresh store", () => {
    const store = fresh()
    applyFactorySettings(store)
    expect(store.get(BACKGROUND_COLOR_KEY)).toBe("rgb(0, 10, 22)")
    expect(store.get(PINCH_ZOOM_ENABLED_KEY)).toBe(true)
    expect(store.get(BACKGROUND_NOTICE_SHOWN_KEY)).toBe(true)
    expect(store.get(FIRST_LAUNCH_ONBOARDING_COMPLETE_KEY)).toBe(true)
  })

  test("never overwrites a key the user already chose", () => {
    const store = fresh()
    store.set(PINCH_ZOOM_ENABLED_KEY, false)
    applyFactorySettings(store)
    expect(store.get(PINCH_ZOOM_ENABLED_KEY)).toBe(false)
    expect(store.get(BACKGROUND_COLOR_KEY)).toBe("rgb(0, 10, 22)")
  })
})
