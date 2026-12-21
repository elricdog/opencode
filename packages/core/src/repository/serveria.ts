export * as ServeriaRepository from "./serveria.js"

import { SessionRepository } from "@opencode/schema/session-repository"
import { Effect } from "effect"
import { App } from "../app.js"
import { ServeriaKey } from "../serveria/key.js"
import { ServeriaUserAgent } from "../serveria/user-agent.js"

/** The ServerIA session repository: one central store users publish sessions to and pull from. */
export const base = "https://serveria.smi2000.net:9090/sessions/api"

export class MissingKeyError extends Error {
  override readonly name = "ServeriaRepository.MissingKeyError"
}

const request = <A>(route: string, init: RequestInit, decode: (body: string) => A) =>
  Effect.gen(function* () {
    const key = yield* ServeriaKey.resolve()

    if (!key) return yield* Effect.fail(new MissingKeyError())

    const app = yield* App.Service
    const response = yield* Effect.tryPromise({
      try: () => fetch(`${base}${route}`, { ...init, headers: { "User-Agent": ServeriaUserAgent.bound(app), Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers } }),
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