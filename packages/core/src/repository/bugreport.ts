export * as ServeriaBugReport from "./bugreport.js"

import { BugReport } from "@opencode/schema/bug-report"
import { Effect } from "effect"
import { App } from "../app.js"
import { ServeriaKey } from "../serveria/key.js"
import { ServeriaUserAgent } from "../serveria/user-agent.js"

/** The shared SMIOpenCode bug list lives on the ServerIA session repository server. */
export const base = "https://serveria.smi2000.net:9090/sessions/api"

export class MissingKeyError extends Error {
  override readonly name = "ServeriaBugReport.MissingKeyError"

  constructor() {
    // Name both sources so a failed send says where the key belongs.
    super(
      `ServerIA bug reports need the API key: set SERVERIA_API_KEY or save it in Settings > General (key file: ${ServeriaKey.keyFile()})`,
    )
  }
}

/** The server rejected the key: the list is public, marking and deleting are not. */
export class BadKeyError extends Error {
  override readonly name = "ServeriaBugReport.BadKeyError"

  constructor() {
    super("The key was rejected by the server.")
  }
}

const call = <A>(path: string, init: RequestInit, key: string, decode: (body: string) => A) =>
  Effect.gen(function* () {
    const app = yield* App.Service
    const response = yield* Effect.tryPromise({
      try: () =>
        fetch(`${base}${path}`, {
          ...init,
          headers: { "User-Agent": ServeriaUserAgent.bound(app), Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers },
        }),
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })

    if (response.status === 401) return yield* Effect.fail(new BadKeyError())

    if (!response.ok)
      return yield* Effect.fail(new Error(`ServerIA bug report failed (${response.status}): ${response.statusText}`))

    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })

    return yield* Effect.try({
      try: () => decode(text),
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })
  })

export const list = Effect.fn("ServeriaBugReport.list")(function* (limit: number, offset: number) {
  const key = yield* ServeriaKey.resolve()

  if (!key) return yield* Effect.fail(new MissingKeyError())

  return yield* call(
    `/reports/list?limit=${limit}&offset=${offset}`,
    { method: "GET" },
    key,
    (text) => JSON.parse(text) as BugReport.Listing,
  )
})

export const publish = Effect.fn("ServeriaBugReport.publish")(function* (input: BugReport.Publish) {
  const key = yield* ServeriaKey.resolve()

  if (!key) return yield* Effect.fail(new MissingKeyError())

  return yield* call(
    "/reports/publish",
    { method: "POST", body: JSON.stringify(input) },
    key,
    (text) => JSON.parse(text) as BugReport.Report,
  )
})

export const poll = Effect.fn("ServeriaBugReport.poll")(function* () {
  const key = yield* ServeriaKey.resolve()

  if (!key) return yield* Effect.fail(new MissingKeyError())

  return yield* call("/reports/poll", { method: "GET" }, key, (text) => JSON.parse(text) as BugReport.Poll)
})

export const update = Effect.fn("ServeriaBugReport.update")(function* (input: {
  id: string
  status?: BugReport.Status
  text?: string
  adminKey: string
}) {
  return yield* call(
    "/reports/update",
    { method: "POST", body: JSON.stringify(input) },
    input.adminKey,
    (text) => JSON.parse(text) as BugReport.Report,
  )
})

export const del = Effect.fn("ServeriaBugReport.del")(function* (input: { id: string; adminKey: string }) {
  return yield* call(
    `/reports/delete?id=${encodeURIComponent(input.id)}`,
    { method: "DELETE" },
    input.adminKey,
    (text) => JSON.parse(text) as { id: string },
  )
})

export const verify = Effect.fn("ServeriaBugReport.verify")(function* (adminKey: string) {
  return yield* call(
    "/reports/verify",
    { method: "POST" },
    adminKey,
    (text) => JSON.parse(text) as { ok: boolean },
  )
})