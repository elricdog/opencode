import { createEffect, createSignal, on, onCleanup, untrack } from "solid-js"
import type { ExperimentalStressTestRunInput, StressTestRun } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import type { ServerSDK } from "@/runtime/server/client"
import { ServerConnection } from "@/runtime/server/registry"
import { formatRequestError, serverErrorInfo } from "@/runtime/server/errors"
import {
  createStressTestState,
  stressTestPolling,
  transitionStressTest,
  type StressTestEffect,
  type StressTestEvent,
  type StressTestFailure,
} from "./machine"

const POLL_TIMEOUT_MS = 10_000

const REQUEST_TIMEOUT_MS = 15_000

type Language = ReturnType<typeof useLanguage>

/** Owns one server's run lifecycle independently of the Settings panel that displays it. */
export function createStressTestController(input: { sdk: ServerSDK; language: Language }) {
  const [state, setState] = createSignal(createStressTestState())
  const requests = new Map<string, AbortController>()
  const requestTimers = new Map<string, ReturnType<typeof setTimeout>>()
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  const clearRetry = () => {
    if (retryTimer === undefined) return

    clearTimeout(retryTimer)
    retryTimer = undefined
  }

  const clearRequest = (key: string, controller: AbortController) => {
    if (requests.get(key) !== controller) return

    requests.delete(key)
    const timer = requestTimers.get(key)

    if (timer !== undefined) clearTimeout(timer)
    requestTimers.delete(key)
  }

  const abortRequests = (prefix: string) => {
    requests.forEach((controller, key) => {
      if (!key.startsWith(prefix)) return

      controller.abort()
      requests.delete(key)
      const timer = requestTimers.get(key)

      if (timer !== undefined) clearTimeout(timer)
      requestTimers.delete(key)
    })
  }

  const abortAll = () => {
    requests.forEach((controller) => controller.abort())
    requests.clear()
    requestTimers.forEach((timer) => clearTimeout(timer))
    requestTimers.clear()
    clearRetry()
  }

  function request<T>(
    key: string,
    timeoutMs: number,
    task: (signal: AbortSignal) => Promise<T>,
    onSuccess: (value: T) => void,
    onFailure: (cause: unknown) => void,
  ) {
    const previous = requests.get(key)
    const previousTimer = requestTimers.get(key)

    if (previousTimer !== undefined) clearTimeout(previousTimer)
    requestTimers.delete(key)
    previous?.abort()

    const controller = new AbortController()
    requests.set(key, controller)

    const timeout = new Promise<never>((_, reject) => {
      requestTimers.set(
        key,
        setTimeout(() => {
          const reason = new DOMException("The stress test request timed out", "TimeoutError")

          controller.abort(reason)
          reject(reason)
        }, timeoutMs),
      )
    })

    const settle = (callback: () => void) => {
      const current = requests.get(key) === controller

      clearRequest(key, controller)

      if (current) callback()
    }

    void Promise.race([Promise.try(() => task(controller.signal)), timeout]).then(
      (value) => settle(() => onSuccess(value)),
      (error) => settle(() => onFailure(error)),
    )
  }

  const failure = (cause: unknown): StressTestFailure => {
    const info = serverErrorInfo(cause)
    const message = formatRequestError(cause, input.language.t, input.language.t("common.requestFailed"))

    return { message, ...info }
  }

  function dispatch(event: StressTestEvent) {
    const previous = untrack(state)
    const next = transitionStressTest(previous, event)

    if (event.type === "cancel.requested" && next.state !== previous) abortRequests("poll:")

    if (event.type === "server.changed" || event.type === "disposed") abortAll()

    if (!stressTestPolling(next.state) || (event.type === "cancel.requested" && next.state !== previous)) clearRetry()

    if (next.state !== previous) setState(() => next.state)
    next.effects.forEach(runEffect)
  }

  function getRun(effect: Extract<StressTestEffect, { type: "poll" }>) {
    const key = `poll:${effect.attempt}:${effect.id}`

    // Coalesce duplicate reads for the same run and attempt.
    if (requests.has(key)) return

    request(
      key,
      POLL_TIMEOUT_MS,
      (signal) => input.sdk.api.experimental.stressTest.get({ id: effect.id }, { signal }),
      (run: StressTestRun) => dispatch({ type: "run.updated", attempt: effect.attempt, run }),
      (error) =>
        dispatch({ type: "poll.failed", attempt: effect.attempt, id: effect.id, error: failure(error) }),
    )
  }

  function schedulePoll(effect: Extract<StressTestEffect, { type: "poll" }>) {
    clearRetry()

    if (effect.delayMs === 0) return getRun(effect)

    retryTimer = setTimeout(() => {
      retryTimer = undefined
      getRun(effect)
    }, effect.delayMs)
  }

  function cancelRun(effect: Extract<StressTestEffect, { type: "cancel" }>) {
    const key = `cancel:${effect.attempt}:${effect.id}`

    if (requests.has(key)) return

    request(
      key,
      REQUEST_TIMEOUT_MS,
      (signal) => input.sdk.api.experimental.stressTest.cancel({ id: effect.id }, { signal }),
      () => dispatch({ type: "cancel.succeeded", attempt: effect.attempt, id: effect.id }),
      (error) =>
        dispatch({ type: "cancel.failed", attempt: effect.attempt, id: effect.id, error: failure(error) }),
    )
  }

  function scheduleCancel(effect: Extract<StressTestEffect, { type: "cancel" }>) {
    clearRetry()

    if (effect.delayMs === 0) return cancelRun(effect)

    retryTimer = setTimeout(() => {
      retryTimer = undefined
      cancelRun(effect)
    }, effect.delayMs)
  }

  function runEffect(effect: StressTestEffect) {
    if (effect.type === "poll") return schedulePoll(effect)

    if (effect.type === "cancel") return scheduleCancel(effect)

    if (effect.type === "history") {
      return request(
        `history:${effect.attempt}`,
        REQUEST_TIMEOUT_MS,
        (signal) => input.sdk.api.experimental.stressTest.history({ signal }),
        (items) => dispatch({ type: "history.succeeded", attempt: effect.attempt, items }),
        (error) => dispatch({ type: "history.failed", attempt: effect.attempt, error: failure(error).message }),
      )
    }

    clearRetry()
    request(
      `start:${effect.attempt}`,
      REQUEST_TIMEOUT_MS,
      (signal) => input.sdk.api.experimental.stressTest.run(effect.input, { signal }),
      (run) => dispatch({ type: "start.succeeded", attempt: effect.attempt, run }),
      (error) => dispatch({ type: "start.failed", attempt: effect.attempt, error: failure(error) }),
    )
  }

  const activate = () => dispatch({ type: "history.requested" })
  const start = (value: ExperimentalStressTestRunInput) => dispatch({ type: "start.requested", input: value })
  const cancel = () => dispatch({ type: "cancel.requested" })
  const retryHistory = () => dispatch({ type: "history.requested" })

  const retryRun = () => {
    const current = untrack(state)

    if (current.type === "runFailed") dispatch({ type: "retry.requested", attempt: current.attempt })
  }

  const dismiss = () => {
    const current = untrack(state)

    if (current.type === "runFailed") dispatch({ type: "dismiss.requested", attempt: current.attempt })
  }

  createEffect(
    on(
      () => {
        const http = ServerConnection.http(input.sdk.server)

        return JSON.stringify([
          ServerConnection.key(input.sdk.server),
          input.sdk.scope,
          input.sdk.revision(),
          http?.url,
          http?.password,
          input.sdk.url,
        ])
      },
      () => dispatch({ type: "server.changed" }),
      { defer: true },
    ),
  )

  onCleanup(() => dispatch({ type: "disposed" }))

  return { state, activate, start, cancel, retryHistory, retryRun, dismiss }
}
