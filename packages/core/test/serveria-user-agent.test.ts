import { expect, test } from "bun:test"
import os from "node:os"
import { App } from "../src/app.js"
import { ServeriaUserAgent } from "../src/serveria/user-agent.js"

const app = App.make({ name: "smiopencode", version: "1.12.57", channel: "prod" })
const identity = "opencode/prod/1.12.57/smiopencode"

test("a ServerIA-bound request carries the machine name", () => {
  expect(ServeriaUserAgent.bound(app)).toBe(`${identity} machine/${os.hostname()}`)
})

test("only a request to the ServerIA host carries the machine name", () => {
  expect(ServeriaUserAgent.forUrl(app, "https://serveria.smi2000.net:9090/v1/chat/completions")).toBe(
    `${identity} machine/${os.hostname()}`,
  )
  expect(ServeriaUserAgent.forUrl(app, "https://api.anthropic.com/v1/messages")).toBe(identity)
  expect(ServeriaUserAgent.forUrl(app, undefined)).toBe(identity)
})
