import fs from "node:fs/promises"
import path from "node:path"
import { expect } from "bun:test"
import { ToolCatalog } from "@opencode/schema/tool-catalog"
import { Effect, Schema } from "effect"
import { tmpdir } from "../../core/test/fixture/tmpdir"
import { it } from "../../core/test/lib/effect"
import { startServer } from "./fixture/server"

type Server = { base: string; headers: Record<string, string> }

const list = (server: Server) =>
  Effect.gen(function* () {
    // Built-ins register through plugins that activate asynchronously; poll until the registry fills.
    const deadline = Date.now() + 15_000

    while (Date.now() < deadline) {
      const response = yield* Effect.promise(() => fetch(new URL("/api/tool", server.base), { headers: server.headers }))
      expect(response.status).toBe(200)
      const body: unknown = yield* Effect.promise(() => response.json())
      const data = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.Array(ToolCatalog.Entry) }))(body).data

      if (data.length > 0) return data

      yield* Effect.sleep("250 millis")
    }

    return []
  })

it.live("lists registered tools with their context definitions and mode availability", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireDisposable(Effect.promise(() => tmpdir("opencode-tool-endpoint-")))
    const global = path.join(tmp.path, "global")
    yield* Effect.promise(() => fs.mkdir(global, { recursive: true }))
    const server = yield* startServer(global)
    const entries = yield* list(server)
    const byName = new Map(entries.map((entry) => [entry.name, entry]))

    // Built-ins carry the definition the model receives: description and a JSON input schema.
    const read = byName.get("read")
    expect(read).toBeDefined()
    expect(read!.description.length).toBeGreaterThan(0)
    expect(read!.inputSchema).toBeObject()
    expect(read!.inputSchema).toHaveProperty("properties")

    // edit, write, and patch share the "edit" permission action.
    expect(byName.get("write")!.permissionAction).toBe("edit")
    expect(byName.get("patch")!.permissionAction).toBe("edit")

    // The Plan agent denies file edits, so those are build-only; read stays available in both modes.
    expect(byName.get("edit")!.modes).toEqual({ build: true, plan: false })
    expect(byName.get("read")!.modes).toEqual({ build: true, plan: true })
  }),
)

it.live("patches the global permissions ruleset and reflects tool disablement in tool.list", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireDisposable(Effect.promise(() => tmpdir("opencode-tool-permissions-")))
    const global = path.join(tmp.path, "global")
    const config = path.join(global, "opencode.json")
    yield* Effect.promise(() => fs.mkdir(global, { recursive: true }))
    yield* Effect.promise(() => fs.writeFile(config, "{}\n"))
    const server = yield* startServer(global)
    const patch = yield* Effect.promise(() =>
      fetch(new URL("/api/experimental/config", server.base), {
        method: "PATCH",
        headers: { ...server.headers, "content-type": "application/json" },
        body: JSON.stringify({ permissions: [{ action: "edit", resource: "*", effect: "deny" }] }),
      }),
    )

    expect(patch.status).toBe(204)
    const text = yield* Effect.promise(() => fs.readFile(config, "utf8"))
    expect(text).toContain('"deny"')

    const entries = yield* list(server)
    const edit = entries.find((entry) => entry.name === "edit")
    const read = entries.find((entry) => entry.name === "read")

    // The deny rule disables the edit action everywhere and hides it from the build mode.
    expect(edit!.disabled).toBe(true)
    expect(edit!.modes.build).toBe(false)
    // Unrelated tools keep their availability.
    expect(read!.disabled).toBe(false)
    expect(read!.modes.build).toBe(true)
  }),
)