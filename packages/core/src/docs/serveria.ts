export * as ServeriaDocs from "./serveria.js"

import { Docs } from "@opencode/schema/docs"
import { Effect, Option } from "effect"
import { App } from "../app.js"
import { ServeriaKey } from "../serveria/key.js"
import { ServeriaUserAgent } from "../serveria/user-agent.js"

/** The ServerIA docs API: one POST extracts the text, tables and images of a document. */
export const endpoint = "https://serveria.smi2000.net:9090/docs/api/extract"

const imageEndpoint = "https://serveria.smi2000.net:9090/docs/img"
const TIMEOUT_MS = 120_000
const IMAGE_TIMEOUT_MS = 30_000

export class MissingKeyError extends Error {
  override readonly name = "ServeriaDocs.MissingKeyError"
}

export const extract = Effect.fn("ServeriaDocs.extract")(function* (input: Docs.ExtractInput) {
  const key = yield* ServeriaKey.resolve()

  if (!key) return yield* Effect.fail(new MissingKeyError())

  const app = yield* App.Service
  const response = yield* Effect.tryPromise({
    try: () =>
      fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": ServeriaUserAgent.bound(app), Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  })

  if (!response.ok) {
    const body = yield* Effect.tryPromise({
      try: () => response.json() as Promise<{ detail?: string }>,
      catch: () => ({}),
    }).pipe(Effect.option)
    const detail = Option.isSome(body) ? body.value.detail : undefined

    return yield* Effect.fail(
      new Error(`ServerIA docs failed (${response.status}): ${detail ?? response.statusText}`),
    )
  }

  const result = yield* Effect.tryPromise({
    try: () => response.json() as Promise<Docs.ExtractResult>,
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  })

  // The image host answers without CORS headers, so the bytes travel through this server, not the browser.
  const images = yield* Effect.forEach(result.images ?? [], (image) => inlineImage(image, result.id, key, app), {
    concurrency: "unbounded",
  })

  return { ...result, images }
})

const inlineImage = Effect.fnUntraced(function* (image: Docs.ExtractedImage, docID: string, key: string, app: App.Info) {
  const bytes = yield* Effect.tryPromise({
    try: async () => {
      const response = await fetch(`${imageEndpoint}/${docID}/${image.file}`, {
        headers: { "User-Agent": ServeriaUserAgent.bound(app), Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
      })

      if (!response.ok) throw new Error(`image fetch failed (${response.status})`)

      return new Uint8Array(await response.arrayBuffer())
    },
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  }).pipe(Effect.option)

  // An image whose bytes cannot be read still travels, without data: the composer skips those.
  return Option.isSome(bytes) ? { ...image, data_b64: Buffer.from(bytes.value).toString("base64") } : image
})