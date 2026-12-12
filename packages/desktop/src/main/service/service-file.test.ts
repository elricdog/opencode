import path from "node:path"
import { describe, expect, test } from "bun:test"
import { channelServiceFile } from "./service-file"

describe("channelServiceFile", () => {
  // The bundled CLI writes its registration to service-<channel>.json for the prod channel and the
  // dev server's local channel (packages/cli service-config filename()). Desktop must poll the same
  // file: the shared service.json belongs to latest-channel installs and reading it races them.
  test.each([
    { channel: "prod", env: {}, expected: path.join("H", ".local", "state", "opencode", "service-prod.json") },
    { channel: "local", env: {}, expected: path.join("H", ".local", "state", "opencode", "service-local.json") },
    { channel: "prod", env: { XDG_STATE_HOME: path.join("S") }, expected: path.join("S", "opencode", "service-prod.json") },
    { channel: "dev", env: {}, expected: undefined },
    { channel: "beta", env: {}, expected: undefined },
    { channel: "latest", env: {}, expected: undefined },
  ])("channelServiceFile($channel, XDG=$env) -> $expected", (input) => {
    expect(channelServiceFile(input.channel, "H", input.env)).toBe(input.expected)
  })
})