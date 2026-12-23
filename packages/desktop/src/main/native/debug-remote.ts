// The read-only LAN diagnostics endpoint ("Remote debug"). Another SMIOpenCode instance on the
// local network fetches this machine's logs, status and recent errors to help debug problems here.
// The listener follows Settings › Experimental (on by default) like the ServerIA key file follows
// its setting. It is unauthenticated and read-only: trusted networks only, and never a write or
// command route.
import { app } from "electron"
import log from "electron-log/main.js"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { Option, Schema } from "effect"
import { CHANNEL, VERSION } from "../constants"

const DEFAULT_PORT = 3085

const MIN_PORT = 1024

const MAX_PORT = 65535

// A tail reads at most this much of the file and serves at most this many lines per response.
const TAIL_READ_BYTES = 512 * 1024

const TAIL_MAX_LINES = 5000

const TAIL_DEFAULT_LINES = 500

const RESPONSE_MAX_BYTES = 256 * 1024

const Settings = Schema.Struct({
  general: Schema.Struct({
    remoteDebug: Schema.optional(Schema.Boolean),
    remoteDebugPort: Schema.optional(Schema.Number),
    // Presence only, for the diagnostics payload; the value itself is never served.
    serveriaApiKey: Schema.optional(Schema.String),
  }),
})

let server: http.Server | undefined

let listeningPort = 0

let keyPresent = false

export function applyDebugRemote(stored: string | undefined) {
  const general = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.fromJsonString(Settings))(stored))?.general

  keyPresent = (general?.serveriaApiKey ?? "").trim() !== ""

  if ((general?.remoteDebug ?? true) === false) return stopDebugRemote()

  // The schema decodes the port as number|undefined; the range check is the domain contract.
  const raw = general?.remoteDebugPort

  const port = raw !== undefined && Number.isInteger(raw) && raw >= MIN_PORT && raw <= MAX_PORT ? raw : DEFAULT_PORT

  if (server !== undefined && listeningPort === port) return

  stopDebugRemote()

  const next = http.createServer((request, response) => route(request, response))

  // A busy port keeps the app alive; the listener retries on the next settings change.
  next.on("error", (error: NodeJS.ErrnoException) => {
    log.error(`remote debug listener failed on port ${port}:`, error.message)
    server = undefined
    listeningPort = 0
  })

  next.listen(port, "0.0.0.0")
  server = next
  listeningPort = port
}

export function stopDebugRemote() {
  const current = server
  server = undefined
  listeningPort = 0
  current?.close()
}

function route(request: http.IncomingMessage, response: http.ServerResponse) {
  const url = new URL(request.url ?? "/", "http://debug.local")

  if (request.method !== "GET" && request.method !== "HEAD") {
    return send(response, 405, "text/plain; charset=utf-8", "Method not allowed")
  }

  switch (url.pathname) {
    case "/debug/info":
      return send(response, 200, "application/json; charset=utf-8", JSON.stringify(info()))
    case "/debug/logs": {
      const file = url.searchParams.get("file") ?? "service"

      if (file !== "service" && file !== "main" && file !== "renderer") {
        return send(response, 400, "text/plain; charset=utf-8", "file must be service, main or renderer")
      }

      const tail = tailLog(logFile(file), lineParam(url.searchParams.get("tail")))

      if (tail.missing) return send(response, 404, "text/plain; charset=utf-8", `No ${file} log found`)

      return send(response, 200, "text/plain; charset=utf-8", tail.text.slice(0, RESPONSE_MAX_BYTES))
    }

    case "/debug/diagnostics":
      return send(response, 200, "application/json; charset=utf-8", JSON.stringify(diagnostics()))
    default:
      return send(response, 404, "text/plain; charset=utf-8", "Not found")
  }
}

function lineParam(value: string | null) {
  const parsed = value === null ? Number.NaN : Number.parseInt(value, 10)

  if (!Number.isFinite(parsed) || parsed <= 0) return TAIL_DEFAULT_LINES

  return Math.min(parsed, TAIL_MAX_LINES)
}

function info() {
  return {
    app: VERSION,
    channel: CHANNEL,
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
    uptimeMs: Math.round(process.uptime() * 1000),
    debugPort: listeningPort,
  }
}

function diagnostics() {
  const tail = tailLog(logFile("service"), TAIL_MAX_LINES)

  return {
    serveriaKey: keyPresent,
    recentErrors: tail.missing ? [] : tail.text.split("\n").filter((line) => /ERROR|failed/i.test(line)).slice(-20),
  }
}

function logFile(name: "service" | "main" | "renderer") {
  const userData = app.getPath("userData")

  if (name === "service") return path.join(userData, "opencode", "log", "opencode.log")

  // electron-log roots one directory per run under logs/<stamp>/; the stamps sort chronologically.
  const root = path.join(userData, "logs")

  if (!fs.existsSync(root)) return undefined

  const runs = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()

  const last = runs.at(-1)

  return last === undefined ? undefined : path.join(root, last, `${name}.log`)
}

function tailLog(file: string | undefined, lines: number) {
  if (file === undefined || !fs.existsSync(file)) return { text: "", missing: true }

  const size = fs.statSync(file).size
  const start = Math.max(0, size - TAIL_READ_BYTES)
  const handle = fs.openSync(file, "r")

  try {
    const buffer = Buffer.alloc(Math.min(size, TAIL_READ_BYTES))
    fs.readSync(handle, buffer, 0, buffer.length, start)
    let text = buffer.toString("utf8")

    // A partial read starts mid-line; drop that first line so the tail never serves half a line.
    if (start > 0) {
      const newline = text.indexOf("\n")

      if (newline >= 0) text = text.slice(newline + 1)
    }

    const all = text.split("\n")

    return { text: (all.length > lines ? all.slice(-lines) : all).join("\n"), missing: false }
  } finally {
    fs.closeSync(handle)
  }
}

function send(response: http.ServerResponse, status: number, type: string, body: string) {
  response.writeHead(status, { "content-type": type })
  response.end(body)
}
