export * as ServeriaRepository from "./serveria.js"

import { SessionRepository } from "@opencode/schema/session-repository"
import os from "node:os"
import path from "node:path"
import { Effect, FileSystem, Option } from "effect"

/** The ServerIA session repository: one central store users publish sessions to and pull from. */
export const base = "https://serveria.smi2000.net:9090/sessions/api"

/** The key is the ServerIA one: the same the search and engine integrations use. */
function apiKey() {
  return process.env.SERVERIA_API_KEY
}

// The Desktop writes the settings key here when it changes: the background service outlives the
// app, so a key entered after its spawn never reaches its environment and the file is the live
// source until the service respawns.
const KEY_FILE = "serveria-api-key"

function configDir() {
  return (
    process.env.OPENCODE_CONFIG_DIR ??
    path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "opencode")
  )
}

const readKeyFile = Effect.fn("ServeriaRepository.readKeyFile")(function* () {
  const fs = yield* FileSystem.FileSystem

  return yield* fs.readFileString(path.join(configDir(), KEY_FILE)).pipe(
    Effect.option,
    Effect.map((text) => Option.getOrUndefined(text)?.trim()),
    Effect.map((key) => key || undefined),
  )
})

export class MissingKeyError extends Error {
  override readonly name = "ServeriaRepository.MissingKeyError"
}

const request = <A>(route: string, init: RequestInit, decode: (body: string) => A) =>
  Effect.gen(function* () {
    const key = apiKey() ?? (yield* readKeyFile())

    if (!key) return yield* Effect.fail(new MissingKeyError())

    const response = yield* Effect.tryPromise({
      try: () => fetch(`${base}${route}`, { ...init, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers } }),
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })

    if (!response.ok) return yield* Effect.fail(new Error(`ServerIA repository failed (${response.status}): ${response.statusText}`))

    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })

    return yield* Effect.try({
      try: () => decode(text),
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })
  })

export const list = Effect.fn("ServeriaRepository.list")(function* () {
  return yield* request("/list", { method: "GET" }, (text) => JSON.parse(text) as SessionRepository.Listing)
})

export const get = Effect.fn("ServeriaRepository.get")(function* (id: string) {
  return yield* request(`/get?id=${encodeURIComponent(id)}`, { method: "GET" }, (text) =>
    JSON.parse(text) as SessionRepository.Entry,
  )
})

export const publish = Effect.fn("ServeriaRepository.publish")(function* (input: SessionRepository.Publish) {
  return yield* request("/publish", { method: "POST", body: JSON.stringify(input) }, (text) =>
    JSON.parse(text) as SessionRepository.Meta,
  )
})

export const del = Effect.fn("ServeriaRepository.delete")(function* (id: string) {
  return yield* request(`/delete?id=${encodeURIComponent(id)}`, { method: "DELETE" }, (text) =>
    JSON.parse(text) as SessionRepository.Meta,
  )
})