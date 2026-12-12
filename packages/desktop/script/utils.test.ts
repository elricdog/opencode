import { describe, expect, test } from "bun:test"
import { getCurrentCli } from "./utils"

describe("getCurrentCli", () => {
  // The CLI build shares OPENCODE_TARGET with its own -baseline spellings; the desktop table pairs
  // each platform with the baseline package, so both spellings resolve to the same entry.
  test.each([
    { target: "windows-x64", pkg: "@opencode/cli-windows-x64-baseline" },
    { target: "windows-x64-baseline", pkg: "@opencode/cli-windows-x64-baseline" },
    { target: "darwin-arm64", pkg: "@opencode/cli-darwin-arm64" },
  ])("resolves $target to $pkg", ({ target, pkg }) => {
    expect(getCurrentCli(target).package).toBe(pkg)
  })

  test("rejects an unknown target", () => {
    expect(() => getCurrentCli("plan9-x64")).toThrow("CLI configuration not available")
  })
})