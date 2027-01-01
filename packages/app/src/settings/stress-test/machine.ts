import type {
  ExperimentalStressTestRunInput,
  StressTestRequestResult,
  StressTestRun,
  StressTestSummary,
} from "@opencode/client/promise"
import type { ServerErrorKind } from "@/runtime/server/errors"

export type StressTestFailure = {
  readonly message: string
  readonly kind: ServerErrorKind
  readonly retryable: boolean
  readonly status?: number
}

export type StressTestHistoryState = {
  readonly status: "loading" | "ready" | "error"
  readonly attempt: number
  readonly items: readonly StressTestRun[]
  readonly error?: string
}

type HistoryFields = { readonly history: StressTestHistoryState }

/** The current run and the terminal-run history share one attempt-aware lifecycle. */
export type StressTestState =
  | ({ readonly type: "idle"; readonly attempt: number } & HistoryFields)
  | ({ readonly type: "starting"; readonly attempt: number } & HistoryFields)
  | ({
      readonly type: "running"
      readonly attempt: number
      readonly run: StressTestRun
      readonly error?: StressTestFailure
      readonly failures: number
    } & HistoryFields)
  | ({
      readonly type: "cancelling"
      readonly attempt: number
      readonly run: StressTestRun
      readonly error?: StressTestFailure
      readonly failures: number
    } & HistoryFields)
  | ({ readonly type: "finished"; readonly attempt: number; readonly run: StressTestRun } & HistoryFields)
  | ({ readonly type: "failed"; readonly attempt: number; readonly error: StressTestFailure } & HistoryFields)
  | ({
      readonly type: "runFailed"
      readonly attempt: number
      readonly run: StressTestRun
      readonly error: StressTestFailure
      readonly operation: "poll" | "cancel"
    } & HistoryFields)
  | ({ readonly type: "disposed"; readonly attempt: number } & HistoryFields)

export type StressTestEvent =
  | { readonly type: "history.requested" }
  | { readonly type: "history.succeeded"; readonly attempt: number; readonly items: readonly StressTestRun[] }
  | { readonly type: "history.failed"; readonly attempt: number; readonly error: string }
  | { readonly type: "start.requested"; readonly input: ExperimentalStressTestRunInput }
  | { readonly type: "start.succeeded"; readonly attempt: number; readonly run: StressTestRun }
  | { readonly type: "start.failed"; readonly attempt: number; readonly error: StressTestFailure }
  | { readonly type: "run.updated"; readonly attempt: number; readonly run: StressTestRun }
  | { readonly type: "poll.failed"; readonly attempt: number; readonly id: string; readonly error: StressTestFailure }
  | { readonly type: "cancel.requested" }
  | { readonly type: "cancel.succeeded"; readonly attempt: number; readonly id: string }
  | { readonly type: "cancel.failed"; readonly attempt: number; readonly id: string; readonly error: StressTestFailure }
  | { readonly type: "retry.requested"; readonly attempt: number }
  | { readonly type: "dismiss.requested"; readonly attempt: number }
  | { readonly type: "server.changed" }
  | { readonly type: "disposed" }

export type StressTestEffect =
  | { readonly type: "start"; readonly attempt: number; readonly input: ExperimentalStressTestRunInput }
  | { readonly type: "poll"; readonly attempt: number; readonly id: string; readonly delayMs: number }
  | { readonly type: "cancel"; readonly attempt: number; readonly id: string; readonly delayMs: number }
  | { readonly type: "history"; readonly attempt: number }

export type StressTestTransition = {
  readonly state: StressTestState
  readonly effects: readonly StressTestEffect[]
}

const POLL_INTERVAL_MS = 1_000

// A dead server should not leave an endless retry loop. The last failure is surfaced with manual recovery actions.
const OPERATION_RETRY_LIMIT = 3

const noEffects: readonly StressTestEffect[] = []

const step = (state: StressTestState, effects: readonly StressTestEffect[] = noEffects): StressTestTransition => ({
  state,
  effects,
})

export function createStressTestState(): StressTestState {
  return {
    type: "idle",
    attempt: 0,
    history: { status: "loading", attempt: 0, items: [] },
  }
}

/** The server contract is newest-first; keep that order even when a response is merged with a local terminal run. */
function historyTime(run: StressTestRun) {
  return run.finishedAt ?? run.createdAt
}

function normalizeHistory(items: readonly StressTestRun[]): readonly StressTestRun[] {
  const byID = new Map<string, StressTestRun>()

  for (const item of items) {
    if (item.status === "running") continue

    const previous = byID.get(item.id)

    if (!previous || historyTime(item) > historyTime(previous)) byID.set(item.id, item)
  }

  return [...byID.values()]
    .toSorted((a, b) => historyTime(b) - historyTime(a) || a.id.localeCompare(b.id))
    .slice(0, 100)
}

function withTerminalRun(history: StressTestHistoryState, run: StressTestRun): StressTestHistoryState {
  return { ...history, items: normalizeHistory([run, ...history.items]) }
}

function requestHistory<State extends StressTestState>(state: State) {
  const attempt = state.history.attempt + 1

  return {
    state: {
      ...state,
      history: { ...state.history, status: "loading" as const, attempt, error: undefined },
    },
    effect: { type: "history" as const, attempt },
  }
}

function active(state: StressTestState): state is Extract<StressTestState, { type: "running" | "cancelling" }> {
  return state.type === "running" || state.type === "cancelling"
}

function sameConfig(a: StressTestRun["config"], b: StressTestRun["config"]) {
  return (
    a.model.id === b.model.id &&
    a.model.providerID === b.model.providerID &&
    a.model.variant === b.model.variant &&
    a.slots === b.slots &&
    a.contextTokens === b.contextTokens &&
    a.cycles === b.cycles &&
    a.reasoning === b.reasoning &&
    a.maxOutputTokens === b.maxOutputTokens &&
    a.temperature === b.temperature
  )
}

function sameResult(a: StressTestRequestResult, b: StressTestRequestResult) {
  return (
    a.cycle === b.cycle &&
    a.slot === b.slot &&
    a.status === b.status &&
    a.totalMs === b.totalMs &&
    a.ttftMs === b.ttftMs &&
    a.prefillTokensPerSecond === b.prefillTokensPerSecond &&
    a.decodeTokensPerSecond === b.decodeTokensPerSecond &&
    a.inputTokens === b.inputTokens &&
    a.outputTokens === b.outputTokens &&
    a.reasoningTokens === b.reasoningTokens &&
    a.error === b.error
  )
}

function sameSummary(a: StressTestSummary, b: StressTestSummary) {
  return (
    a.requests === b.requests &&
    a.succeeded === b.succeeded &&
    a.failed === b.failed &&
    a.totalMs === b.totalMs &&
    a.averageTotalMs === b.averageTotalMs &&
    a.averageTtftMs === b.averageTtftMs &&
    a.averagePrefillTokensPerSecond === b.averagePrefillTokensPerSecond &&
    a.averageDecodeTokensPerSecond === b.averageDecodeTokensPerSecond &&
    a.inputTokens === b.inputTokens &&
    a.outputTokens === b.outputTokens &&
    a.reasoningTokens === b.reasoningTokens
  )
}

/** Keeps unchanged result and summary objects so Solid can update text without rebuilding every card. */
function mergeRun(previous: StressTestRun, next: StressTestRun): StressTestRun {
  const prior = new Map(previous.results.map((result) => [`${result.cycle}:${result.slot}`, result]))

  const results = next.results.map((result) => {
    const old = prior.get(`${result.cycle}:${result.slot}`)

    return old && sameResult(old, result) ? old : result
  })

  const summary =
    previous.summary && next.summary && sameSummary(previous.summary, next.summary) ? previous.summary : next.summary

  if (
    previous.id === next.id &&
    previous.status === next.status &&
    previous.createdAt === next.createdAt &&
    previous.finishedAt === next.finishedAt &&
    previous.error === next.error &&
    sameConfig(previous.config, next.config) &&
    previous.results.length === results.length &&
    previous.results.every((result, index) => result === results[index]) &&
    previous.summary === summary
  )
    return previous

  return { ...next, results, summary }
}

function runFailed(
  state: Extract<StressTestState, { type: "running" | "cancelling" }>,
  error: StressTestFailure,
  operation: "poll" | "cancel",
): StressTestTransition {
  return step({
    type: "runFailed",
    attempt: state.attempt,
    run: state.run,
    error,
    operation,
    history: state.history,
  })
}

export function transitionStressTest(
  state: StressTestState,
  event: StressTestEvent,
): StressTestTransition {
  if (state.type === "disposed") return step(state)

  if (event.type === "disposed")
    return step({ type: "disposed", attempt: state.attempt, history: state.history })

  if (event.type === "server.changed") {
    const attempt = state.attempt + 1
    const historyAttempt = state.history.attempt + 1

    return step(
      {
        type: "idle",
        attempt,
        history: { status: "loading", attempt: historyAttempt, items: [] },
      },
      [{ type: "history", attempt: historyAttempt }],
    )
  }

  if (event.type === "history.requested") {
    if (state.history.status === "loading" && state.history.attempt > 0) return step(state)

    const requested = requestHistory(state)

    return step(requested.state, [requested.effect])
  }

  if (event.type === "history.succeeded") {
    if (event.attempt !== state.history.attempt) return step(state)

    const current =
      state.type === "running" || state.type === "cancelling" || state.type === "finished" || state.type === "runFailed"
        ? state.run
        : undefined

    const remote = current
      ? event.items.find((item) => item.id === current.id && item.status !== "running")
      : undefined

    const history = {
      status: "ready" as const,
      attempt: event.attempt,
      items: normalizeHistory(remote ? [remote, ...event.items] : event.items),
    }

    if (remote && (state.type === "running" || state.type === "cancelling" || state.type === "runFailed"))
      return step({ type: "finished", attempt: state.attempt, run: remote, history })

    const terminal =
      state.type === "finished" || (state.type === "runFailed" && state.run.status !== "running") ? state.run : undefined

    return step({
      ...state,
      history: { ...history, items: normalizeHistory(terminal ? [terminal, ...event.items] : event.items) },
    })
  }

  if (event.type === "history.failed") {
    if (event.attempt !== state.history.attempt) return step(state)

    return step({
      ...state,
      history: { ...state.history, status: "error", error: event.error },
    })
  }

  if (event.type === "start.requested") {
    if (state.type !== "idle" && state.type !== "finished" && state.type !== "failed") return step(state)

    const attempt = state.attempt + 1

    return step(
      { type: "starting", attempt, history: state.history },
      [{ type: "start", attempt, input: event.input }],
    )
  }

  if (event.type === "start.succeeded") {
    if (state.type !== "starting" || state.attempt !== event.attempt) return step(state)

    if (event.run.status !== "running") {
      const finished: StressTestState = {
        type: "finished",
        attempt: event.attempt,
        run: event.run,
        history: withTerminalRun(state.history, event.run),
      }

      const requested = requestHistory(finished)

      return step(requested.state, [requested.effect])
    }

    return step(
      { type: "running", attempt: event.attempt, run: event.run, failures: 0, history: state.history },
      [{ type: "poll", attempt: event.attempt, id: event.run.id, delayMs: 0 }],
    )
  }

  if (event.type === "start.failed") {
    if (state.type !== "starting" || state.attempt !== event.attempt) return step(state)

    return step({ type: "failed", attempt: event.attempt, error: event.error, history: state.history })
  }

  if (event.type === "run.updated") {
    if (
      (state.type !== "running" && state.type !== "cancelling") ||
      state.attempt !== event.attempt ||
      state.run.id !== event.run.id
    )
      return step(state)

    const run = mergeRun(state.run, event.run)

    if (run.status !== "running") {
      const finished: StressTestState = {
        type: "finished",
        attempt: state.attempt,
        run,
        history: withTerminalRun(state.history, run),
      }

      const requested = requestHistory(finished)

      return step(requested.state, [requested.effect])
    }

    const next: StressTestState = { ...state, run, error: undefined, failures: 0 }

    return step(next, [
      { type: "poll", attempt: state.attempt, id: state.run.id, delayMs: POLL_INTERVAL_MS },
    ])
  }

  if (event.type === "poll.failed") {
    if (
      (state.type !== "running" && state.type !== "cancelling") ||
      state.attempt !== event.attempt ||
      state.run.id !== event.id
    )
      return step(state)

    if (!event.error.retryable || state.failures + 1 >= OPERATION_RETRY_LIMIT)
      return runFailed(state, event.error, "poll")

    return step(
      { ...state, error: event.error, failures: state.failures + 1 },
      [{ type: "poll", attempt: state.attempt, id: state.run.id, delayMs: POLL_INTERVAL_MS }],
    )
  }

  if (event.type === "cancel.requested") {
    if (state.type !== "running" && state.type !== "runFailed") return step(state)

    return step(
      { type: "cancelling", attempt: state.attempt, run: state.run, failures: 0, history: state.history },
      [{ type: "cancel", attempt: state.attempt, id: state.run.id, delayMs: 0 }],
    )
  }

  if (event.type === "cancel.succeeded") {
    if (state.type !== "cancelling" || state.attempt !== event.attempt || state.run.id !== event.id) return step(state)

    return step(
      { ...state, error: undefined, failures: 0 },
      [{ type: "poll", attempt: state.attempt, id: state.run.id, delayMs: 0 }],
    )
  }

  if (event.type === "cancel.failed") {
    if (state.type !== "cancelling" || state.attempt !== event.attempt || state.run.id !== event.id) return step(state)

    if (!event.error.retryable || state.failures + 1 >= OPERATION_RETRY_LIMIT)
      return runFailed(state, event.error, "cancel")

    return step(
      { ...state, error: event.error, failures: state.failures + 1 },
      [{ type: "cancel", attempt: state.attempt, id: state.run.id, delayMs: POLL_INTERVAL_MS }],
    )
  }

  if (event.type === "retry.requested") {
    if (state.type !== "runFailed" || state.attempt !== event.attempt) return step(state)

    if (state.operation === "cancel") {
      return step(
        { type: "cancelling", attempt: state.attempt, run: state.run, failures: 0, history: state.history },
        [{ type: "cancel", attempt: state.attempt, id: state.run.id, delayMs: 0 }],
      )
    }

    return step(
      { type: "running", attempt: state.attempt, run: state.run, failures: 0, history: state.history },
      [{ type: "poll", attempt: state.attempt, id: state.run.id, delayMs: 0 }],
    )
  }

  if (event.type === "dismiss.requested") {
    if (state.type !== "runFailed" || state.attempt !== event.attempt) return step(state)

    const history =
      state.run.status === "running" ? state.history : withTerminalRun(state.history, state.run)

    const dismissed: StressTestState = { type: "idle", attempt: state.attempt + 1, history }

    const requested = requestHistory(dismissed)

    return step(requested.state, [requested.effect])
  }

  return step(state)
}

export function stressTestCurrentRun(state: StressTestState): StressTestRun | undefined {
  return state.type === "running" ||
    state.type === "cancelling" ||
    state.type === "finished" ||
    state.type === "runFailed"
    ? state.run
    : undefined
}

export function stressTestBusy(state: StressTestState): boolean {
  return state.type === "starting" || state.type === "running" || state.type === "cancelling"
}

export function stressTestCanStart(state: StressTestState): boolean {
  return state.type === "idle" || state.type === "finished" || state.type === "failed"
}

export function stressTestPolling(state: StressTestState): boolean {
  return state.type === "running" || state.type === "cancelling"
}

export function stressTestRunFailed(state: StressTestState): boolean {
  return state.type === "runFailed"
}

export function stressTestError(state: StressTestState): string | undefined {
  if (state.type === "failed" || state.type === "runFailed") return state.error.message

  return active(state) ? state.error?.message : undefined
}
