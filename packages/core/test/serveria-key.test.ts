import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { ServeriaKey } from "../src/serveria/key.js"
import { ServeriaMail } from "../src/mail/serveria.js"

describe("ServeriaKey.resolve", () => {
  const dir = () => mkdtempSync(path.join(tmpdir(), "smiopencode-serveria-key-"))

  const withConfig = (directory: string, run: () => void) => {
    const previousConfig = process.env.OPENCODE_CONFIG_DIR
    const previousKey = process.env.SERVERIA_API_KEY

    process.env.OPENCODE_CONFIG_DIR = directory

    try {
      run()
    } finally {
      if (previousConfig === undefined) delete process.env.OPENCODE_CONFIG_DIR
      else process.env.OPENCODE_CONFIG_DIR = previousConfig

      if (previousKey === undefined) delete process.env.SERVERIA_API_KEY
      else process.env.SERVERIA_API_KEY = previousKey
    }
  }

  test("the environment variable wins over the key file", () => {
    const directory = dir()

    writeFileSync(path.join(directory, "serveria-api-key"), "file-key")

    withConfig(directory, () => {
      process.env.SERVERIA_API_KEY = "env-key"
      expect(Effect.runSync(ServeriaKey.resolve())).toBe("env-key")
    })

    rmSync(directory, { recursive: true, force: true })
  })

  test("the key file covers a spawn that predates the settings key", () => {
    const directory = dir()

    writeFileSync(path.join(directory, "serveria-api-key"), "file-key")

    withConfig(directory, () => {
      delete process.env.SERVERIA_API_KEY
      expect(Effect.runSync(ServeriaKey.resolve())).toBe("file-key")
    })

    rmSync(directory, { recursive: true, force: true })
  })

  test("without either source the error names the file to write", () => {
    const directory = dir()

    withConfig(directory, () => {
      delete process.env.SERVERIA_API_KEY
      expect(Effect.runSync(ServeriaKey.resolve())).toBeUndefined()
      expect(new ServeriaMail.MissingKeyError().message).toContain(ServeriaKey.keyFile())
    })

    rmSync(directory, { recursive: true, force: true })
  })
})