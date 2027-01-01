import { describe, expect, test } from "bun:test"
import type {
  ExperimentalStressTestRunInput,
  StressTestRequestResult,
  StressTestRun,
} from "@opencode/client/promise"
import {
  createStressTestState,
  stressTestCanStart,
  transitionStressTest,
  type StressTestFailure,
  type StressTestState,
} from "./machine"

const config: StressTestRun["config"] = {
  model: { id: "model", providerID: "provider" },
  slots: 1,
  contextTokens: 128,
  cycles: 1,
}

const input: ExperimentalStressTestRunInput = config

const timeoutFailure: StressTestFailure = { message: "timeout", kind: "timeout", retryable: true }

const missingFailure: StressTestFailure = {
  message: "missing",
  kind: "http",
  retryable: false,
  status: 404,
}

function run(id: string, status: StressTestRun["status"] = "running", createdAt = 1): StressTestRun {
  const result: StressTestRun = { id, status, config, createdAt, results: [] }

  if (status !== "running") return { ...result, finishedAt: createdAt + 1 }

  return result
}

type RunningState = Extract<StressTestState, { type: "running" }>

function runningState(attempt = 1, current = run("current")): RunningState {
  return {
    type: "running",
    attempt,
    run: current,
    failures: 0,
    history: { status: "ready", attempt: 0, items: [] },
  }
}

describe("stress test lifecycle", () => {
  test("claims a start synchronously and ignores stale completions", () => {
    const requested = transitionStressTest(createStressTestState(), { type: "start.requested", input })

    expect(requested.state.type).toBe("starting")

    if (requested.state.type !== "starting") throw new Error("start was not claimed")

    const attempt = requested.state.attempt

    const stale = transitionStressTest(requested.state, {
      type: "start.succeeded",
      attempt: attempt - 1,
      run: run("stale", "completed"),
    })

    expect(stale.state).toBe(requested.state)

    const succeeded = transitionStressTest(requested.state, {
      type: "start.succeeded",
      attempt,
      run: run("current"),
    })

    expect(succeeded.state.type).toBe("running")
    expect(succeeded.effects).toEqual([{ type: "poll", attempt, id: "current", delayMs: 0 }])
  })

  test("retries a transient read and adds the terminal run to history", () => {
    const failed = transitionStressTest(runningState(), {
      type: "poll.failed",
      attempt: 1,
      id: "current",
      error: timeoutFailure,
    })

    expect(failed.state.type).toBe("running")
    expect(failed.effects).toEqual([{ type: "poll", attempt: 1, id: "current", delayMs: 1_000 }])

    const finished = transitionStressTest(failed.state, {
      type: "run.updated",
      attempt: 1,
      run: run("current", "completed", 2),
    })

    expect(finished.state.type).toBe("finished")
    expect(finished.state.history.items.map((item) => item.id)).toEqual(["current"])
    expect(finished.effects).toEqual([{ type: "history", attempt: 1 }])

    const refreshed = transitionStressTest(finished.state, {
      type: "history.succeeded",
      attempt: finished.state.history.attempt,
      items: [],
    })

    expect(refreshed.state.history.items.map((item) => item.id)).toEqual(["current"])
  })

  test("stops after bounded transient failures instead of polling forever", () => {
    let current: StressTestState = runningState()

    for (const failures of [1, 2]) {
      const failed = transitionStressTest(current, {
        type: "poll.failed",
        attempt: 1,
        id: "current",
        error: timeoutFailure,
      })

      expect(failed.state.type).toBe("running")

      if (failed.state.type === "running") expect(failed.state.failures).toBe(failures)

      expect(failed.effects).toEqual([{ type: "poll", attempt: 1, id: "current", delayMs: 1_000 }])
      current = failed.state
    }

    const failed = transitionStressTest(current, {
      type: "poll.failed",
      attempt: 1,
      id: "current",
      error: timeoutFailure,
    })

    expect(failed.state.type).toBe("runFailed")
    expect(failed.effects).toEqual([])
  })

  test("stops permanent poll failures and offers explicit recovery", () => {
    const failed = transitionStressTest(runningState(), {
      type: "poll.failed",
      attempt: 1,
      id: "current",
      error: missingFailure,
    })

    expect(failed.state.type).toBe("runFailed")
    expect(failed.effects).toEqual([])
    expect(stressTestCanStart(failed.state)).toBe(false)

    const retried = transitionStressTest(failed.state, { type: "retry.requested", attempt: 1 })

    expect(retried.state.type).toBe("running")
    expect(retried.effects).toEqual([{ type: "poll", attempt: 1, id: "current", delayMs: 0 }])

    const dismissed = transitionStressTest(failed.state, { type: "dismiss.requested", attempt: 1 })

    expect(dismissed.state.type).toBe("idle")
    expect(stressTestCanStart(dismissed.state)).toBe(true)
    expect(dismissed.effects).toEqual([{ type: "history", attempt: 1 }])
  })

  test("retries cancellation without resuming polling after a failed cancel", () => {
    const cancelling = transitionStressTest(runningState(), { type: "cancel.requested" })

    expect(cancelling.state.type).toBe("cancelling")
    expect(cancelling.effects).toEqual([{ type: "cancel", attempt: 1, id: "current", delayMs: 0 }])

    if (cancelling.state.type !== "cancelling") throw new Error("cancel was not claimed")

    const cancelled = transitionStressTest(cancelling.state, {
      type: "cancel.succeeded",
      attempt: 1,
      id: "current",
    })

    expect(cancelled.state.type).toBe("cancelling")
    expect(cancelled.effects).toEqual([{ type: "poll", attempt: 1, id: "current", delayMs: 0 }])

    const updated = transitionStressTest(cancelled.state, {
      type: "run.updated",
      attempt: 1,
      run: run("current", "cancelled"),
    })

    expect(updated.state.type).toBe("finished")
    expect(updated.effects).toEqual([{ type: "history", attempt: 1 }])

    const failed = transitionStressTest(cancelling.state, {
      type: "cancel.failed",
      attempt: 1,
      id: "current",
      error: timeoutFailure,
    })

    expect(failed.state.type).toBe("cancelling")
    expect(failed.effects).toEqual([{ type: "cancel", attempt: 1, id: "current", delayMs: 1_000 }])

    const permanent = transitionStressTest(cancelling.state, {
      type: "cancel.failed",
      attempt: 1,
      id: "current",
      error: missingFailure,
    })

    expect(permanent.state.type).toBe("runFailed")
    expect(permanent.effects).toEqual([])

    const retried = transitionStressTest(permanent.state, { type: "retry.requested", attempt: 1 })

    expect(retried.state.type).toBe("cancelling")
    expect(retried.effects).toEqual([{ type: "cancel", attempt: 1, id: "current", delayMs: 0 }])
  })

  test("recovers a terminal run reported by history", () => {
    const requested = transitionStressTest(runningState(), { type: "history.requested" })

    const loaded = transitionStressTest(requested.state, {
      type: "history.succeeded",
      attempt: requested.state.history.attempt,
      items: [run("current", "completed", 2)],
    })

    expect(loaded.state.type).toBe("finished")
    expect(loaded.state.history.items.map((item) => item.id)).toEqual(["current"])
    expect(loaded.effects).toEqual([])
  })

  test("rejects stale run IDs and preserves unchanged result objects", () => {
    const result: StressTestRequestResult = { cycle: 1, slot: 1, status: "completed", totalMs: 10 }
    const current = { ...run("current"), results: [result] }
    const state = runningState(1, current)

    const stale = transitionStressTest(state, {
      type: "poll.failed",
      attempt: 1,
      id: "other",
      error: missingFailure,
    })

    expect(stale.state).toBe(state)

    const updated = transitionStressTest(state, {
      type: "run.updated",
      attempt: 1,
      run: { ...current, results: [{ ...result }] },
    })

    expect(updated.state.type).toBe("running")

    if (updated.state.type !== "running") throw new Error("run did not remain active")

    expect(updated.state.run).toBe(current)
    expect(updated.state.run.results[0]).toBe(result)
  })

  test("normalizes history newest first, deduplicates it, and caps it at 100", () => {
    const requested = transitionStressTest(createStressTestState(), { type: "history.requested" })
    const items = Array.from({ length: 101 }, (_, index) => run(`run-${index}`, "completed", index))

    const loaded = transitionStressTest(requested.state, {
      type: "history.succeeded",
      attempt: requested.state.history.attempt,
      items: [...items, run("run-50", "completed", 1_000)],
    })

    const ids = loaded.state.history.items.map((item) => item.id)

    expect(ids).toHaveLength(100)
    expect(ids.slice(0, 3)).toEqual(["run-50", "run-100", "run-99"])
    expect(ids).not.toContain("run-0")
  })

  test("disposes cleanly and resets the run and history for another target", () => {
    const disposed = transitionStressTest(runningState(), { type: "disposed" })

    const late = transitionStressTest(disposed.state, {
      type: "run.updated",
      attempt: 1,
      run: run("current", "completed"),
    })

    expect(disposed.state.type).toBe("disposed")
    expect(late.state).toBe(disposed.state)

    const changed = transitionStressTest(runningState(), { type: "server.changed" })

    expect(changed.state.type).toBe("idle")
    expect(changed.state.history.items).toEqual([])
    expect(changed.effects).toEqual([{ type: "history", attempt: 1 }])
  })
})
