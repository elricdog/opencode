import { ClientError } from "@opencode/client"
import { Predicate } from "effect"

export type ConfigInvalidError = {
  name: "ConfigInvalidError"
  data: {
    path?: string
    message?: string
    issues?: Array<{ message: string; path: string[] }>
  }
}

export type ProviderModelNotFoundError = {
  name: "ProviderModelNotFoundError"
  data: {
    providerID: string
    modelID: string
    suggestions?: string[]
  }
}

type Translator = (key: string, vars?: Record<string, string | number>) => string

function tr(translator: Translator | undefined, key: string, text: string, vars?: Record<string, string | number>) {
  if (!translator) return text
  const out = translator(key, vars)

  if (!out || out === key) return text

  return out
}

export function formatServerError(cause: unknown, translate?: Translator, fallback?: string) {
  const unwrapped = unwrapNamedError(cause)

  if (isConfigInvalidErrorLike(unwrapped)) return parseReadableConfigInvalidError(unwrapped, translate)

  if (isProviderModelNotFoundErrorLike(unwrapped)) return parseReadableProviderModelNotFoundError(unwrapped, translate)

  if (
    Predicate.isObjectOrArray(unwrapped) &&
    Predicate.hasProperty(unwrapped, "message") &&
    Predicate.isString(unwrapped.message) &&
    unwrapped.message
  )
    return unwrapped.message

  for (const item of errorChain(cause)) {
    if (
      Predicate.isObjectOrArray(item) &&
      Predicate.hasProperty(item, "message") &&
      Predicate.isString(item.message) &&
      item.message
    )
      return item.message
  }

  if (cause instanceof Error && cause.message) return cause.message

  if (Predicate.isString(cause) && cause) return cause

  if (fallback) return fallback

  return tr(translate, "error.chain.unknown", "Unknown error")
}

function unwrapNamedError(cause: unknown) {
  const chain = errorChain(cause)

  for (const item of chain) {
    if (Predicate.isObjectOrArray(item) && Predicate.hasProperty(item, "body")) return item.body
  }

  return chain[chain.length - 1] ?? cause
}

export function isSessionNotFoundError(cause: unknown, sessionID: string) {
  const unwrapped = unwrapNamedError(cause)

  return (
    Predicate.isObjectOrArray(unwrapped) &&
    Predicate.isTagged(unwrapped, "SessionNotFoundError") &&
    Predicate.hasProperty(unwrapped, "sessionID") &&
    unwrapped.sessionID === sessionID
  )
}

function isConfigInvalidErrorLike(error: unknown): error is ConfigInvalidError {
  return (
    Predicate.isObjectOrArray(error) &&
    Predicate.hasProperty(error, "name") &&
    error.name === "ConfigInvalidError" &&
    Predicate.hasProperty(error, "data") &&
    Predicate.isObjectOrArray(error.data)
  )
}

function isProviderModelNotFoundErrorLike(error: unknown): error is ProviderModelNotFoundError {
  return (
    Predicate.isObjectOrArray(error) &&
    Predicate.hasProperty(error, "name") &&
    error.name === "ProviderModelNotFoundError" &&
    Predicate.hasProperty(error, "data") &&
    Predicate.isObjectOrArray(error.data)
  )
}

export function parseReadableConfigInvalidError(errorInput: ConfigInvalidError, translator?: Translator) {
  const file = errorInput.data.path && errorInput.data.path !== "config" ? errorInput.data.path : "config"
  const detail = errorInput.data.message?.trim() ?? ""

  const issues = (errorInput.data.issues ?? [])
    .map((issue) => {
      const msg = issue.message.trim()

      if (!issue.path.length) return msg

      return `${issue.path.join(".")}: ${msg}`
    })
    .filter(Boolean)

  const msg = issues.length ? issues.join("\n") : detail

  if (!msg) return tr(translator, "error.chain.configInvalid", `Config file at ${file} is invalid`, { path: file })

  return tr(translator, "error.chain.configInvalidWithMessage", `Config file at ${file} is invalid: ${msg}`, {
    path: file,
    message: msg,
  })
}

function parseReadableProviderModelNotFoundError(errorInput: ProviderModelNotFoundError, translator?: Translator) {
  const p = errorInput.data.providerID.trim()
  const m = errorInput.data.modelID.trim()
  const list = (errorInput.data.suggestions ?? []).map((v) => v.trim()).filter(Boolean)
  const body = tr(translator, "error.chain.modelNotFound", `Model not found: ${p}/${m}`, { provider: p, model: m })
  const tail = tr(translator, "error.chain.checkConfig", "Check your config (opencode.json) provider/model names")

  if (list.length) {
    const suggestions = list.slice(0, 5).join(", ")

    return [body, tr(translator, "error.chain.didYouMean", `Did you mean: ${suggestions}`, { suggestions }), tail].join(
      "\n",
    )
  }

  return [body, tail].join("\n")
}

export type ServerErrorKind = "abort" | "timeout" | "http" | "transport" | "unknown"

export type ServerErrorInfo = {
  readonly kind: ServerErrorKind
  readonly retryable: boolean
  readonly status?: number
}

const networkMessage = /network|fetch|econnreset|econnrefused|enotfound|etimedout/i

/** Classifies an SDK or browser failure without discarding its nested HTTP/browser cause. */
export function serverErrorInfo(cause: unknown): ServerErrorInfo {
  const chain = errorChain(cause)

  if (chain.some((item) => errorTag(item) === "AbortError")) return { kind: "abort", retryable: false }

  if (chain.some((item) => errorTag(item) === "TimeoutError")) return { kind: "timeout", retryable: true }

  const status = chain.map(errorStatus).find((value): value is number => value !== undefined)

  if (status !== undefined)
    return { kind: "http", status, retryable: status === 408 || status === 429 || status >= 500 }

  const client = chain.find((item): item is ClientError => item instanceof ClientError)

  if (client) {
    if (client.reason === "Transport") return { kind: "transport", retryable: true }

    return { kind: "unknown", retryable: false }
  }

  if (chain.some(isNetworkError)) return { kind: "transport", retryable: true }

  return { kind: "unknown", retryable: false }
}

export function isRetryableServerError(cause: unknown) {
  return serverErrorInfo(cause).retryable
}

export function isRequestAbortError(cause: unknown) {
  return serverErrorInfo(cause).kind === "abort"
}

export function isRequestTimeoutError(cause: unknown) {
  return serverErrorInfo(cause).kind === "timeout"
}

export function formatRequestError(cause: unknown, translate?: Translator, fallback?: string) {
  const info = serverErrorInfo(cause)

  if (info.kind === "abort" || info.kind === "timeout")
    return fallback ?? tr(translate, "common.requestFailed", "Request failed")

  return formatServerError(cause, translate, fallback)
}

function errorChain(cause: unknown): unknown[] {
  const chain: unknown[] = []
  const seen = new Set<unknown>()
  let current = cause

  while (Predicate.isObjectOrArray(current) && !seen.has(current)) {
    seen.add(current)
    chain.push(current)

    if (Predicate.hasProperty(current, "cause")) current = current.cause
    else if (Predicate.hasProperty(current, "body")) current = current.body
    else break
  }

  return chain
}

function errorTag(cause: unknown): string | undefined {
  if (!Predicate.isObjectOrArray(cause)) return

  if (Predicate.hasProperty(cause, "_tag") && Predicate.isString(cause._tag)) return cause._tag

  if (Predicate.hasProperty(cause, "name") && Predicate.isString(cause.name)) return cause.name
}

function errorStatus(cause: unknown): number | undefined {
  if (!Predicate.isObjectOrArray(cause)) return

  if (Predicate.hasProperty(cause, "status") && Predicate.isNumber(cause.status)) return cause.status

  const tag = errorTag(cause)

  if (tag === "InvalidRequestError" || tag === "RpcError") return 400

  if (tag === "UnauthorizedError") return 401

  if (tag?.endsWith("NotFoundError")) return 404

  if (tag === "ConflictError" || tag === "SessionBusyError") return 409

  if (tag === "ServiceUnavailableError") return 503

  if (tag === "UnknownError" || tag === "RpcInternalError") return 500
}

function isNetworkError(cause: unknown) {
  if (cause instanceof TypeError) return true

  if (!(cause instanceof Error)) return false

  return networkMessage.test(cause.message)
}
