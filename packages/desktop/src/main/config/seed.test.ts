import { describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { seedConfigDirectory } from "./seed"

const dir = () => mkdtempSync(path.join(tmpdir(), "smio-pencode-seed-"))

describe("seedConfigDirectory", () => {
  test("writes the SMIOpenCode defaults when no global config exists", () => {
    const directory = path.join(dir(), "nested", "opencode")
    expect(seedConfigDirectory(directory)).toBe(true)
    const written = JSON.parse(readFileSync(path.join(directory, "opencode.jsonc"), "utf8"))
    expect(written.model).toBe("serveria/qwen")
    expect(Object.keys(written.providers)).toEqual(["serveria", "oribell"])
    expect(written.providers.serveria.models["qwen-768k"].limit.context).toBe(786432)
    expect(written.agents.title.model).toBe("serveria/qwen-768k")
  })

  test("never carries credentials into the seed", () => {
    const directory = dir()
    seedConfigDirectory(directory)
    const text = readFileSync(path.join(directory, "opencode.jsonc"), "utf8")
    expect(text).not.toContain("apiKey")
    expect(text).not.toContain("SERVERIA_API_KEY")
    expect(text).not.toContain("env")
  })

  test("leaves an existing opencode.json alone", () => {
    const directory = dir()
    writeFileSync(path.join(directory, "opencode.json"), '{"model":"mine"}')
    expect(seedConfigDirectory(directory)).toBe(false)
    expect(existsSync(path.join(directory, "opencode.jsonc"))).toBe(false)
    expect(readFileSync(path.join(directory, "opencode.json"), "utf8")).toBe('{"model":"mine"}')
  })

  test("leaves an existing opencode.jsonc alone", () => {
    const directory = dir()
    writeFileSync(path.join(directory, "opencode.jsonc"), "// mine\n{}")
    expect(seedConfigDirectory(directory)).toBe(false)
    expect(readFileSync(path.join(directory, "opencode.jsonc"), "utf8")).toBe("// mine\n{}")
  })
})
