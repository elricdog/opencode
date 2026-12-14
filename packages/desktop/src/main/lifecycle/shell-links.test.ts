import { describe, expect, test } from "bun:test"
import { shellLinkArguments } from "./shell-links"

describe("shell-links", () => {
  test.each([
    {
      argv: ["app.exe", "--opencode-open-sessions=C:\\work\\api"],
      expected: [`opencode://open-sessions?directory=${encodeURIComponent("C:\\work\\api")}`],
    },
    {
      argv: ["app.exe", "--opencode-new-session=C:\\Program Files\\my repo"],
      expected: [`opencode://new-session-setup?directory=${encodeURIComponent("C:\\Program Files\\my repo")}`],
    },
    {
      argv: ["app.exe", "--opencode-open-sessions=/tmp/café"],
      expected: [`opencode://open-sessions?directory=${encodeURIComponent("/tmp/café")}`],
    },
    {
      argv: ["app.exe", "--opencode-import-session=C:\\Downloads\\my session.json"],
      expected: [`opencode://import-session?file=${encodeURIComponent("C:\\Downloads\\my session.json")}`],
    },
    { argv: ["app.exe", "--opencode-open-sessions="], expected: [] },
    { argv: ["app.exe", "--opencode-task=new-session"], expected: [] },
    { argv: [], expected: [] },
  ])("shellLinkArguments($argv)", ({ argv, expected }) => {
    expect(shellLinkArguments(argv)).toEqual(expected)
  })
})