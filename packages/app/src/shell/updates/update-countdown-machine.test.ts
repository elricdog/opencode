import { describe, expect, test } from "bun:test"
import {
  initialUpdateCountdown,
  transitionUpdateCountdown,
  UPDATE_COUNTDOWN_SECONDS,
  type UpdateCountdownState,
} from "./update-countdown-machine"

describe("update countdown", () => {
  test("starts at the full countdown when an update arrives", () => {
    const next = transitionUpdateCountdown(initialUpdateCountdown, { type: "available", to: "1.6.2" })
    expect(next.state).toEqual({ status: "counting", seconds: UPDATE_COUNTDOWN_SECONDS, to: "1.6.2" })
    expect(next.effects).toEqual([])
  })

  test("ticks down and forces the install at zero", () => {
    let state = transitionUpdateCountdown(initialUpdateCountdown, { type: "available", to: "1.6.2" }).state
    let effects: ReturnType<typeof transitionUpdateCountdown>["effects"] = []

    for (let i = 0; i < UPDATE_COUNTDOWN_SECONDS - 1; i++) {
      const step = transitionUpdateCountdown(state, { type: "tick" })
      state = step.state
      effects = step.effects
    }

    expect(state).toEqual({ status: "counting", seconds: 1, to: "1.6.2" })
    expect(effects).toEqual([])

    const last = transitionUpdateCountdown(state, { type: "tick" })
    expect(last.state).toEqual({ status: "installing", to: "1.6.2" })
    expect(last.effects).toEqual([{ type: "install" }])
  })

  test("cancels on press and re-arms only for a different version", () => {
    const cancelled = transitionUpdateCountdown(countingState(), { type: "cancel" }).state
    expect(cancelled).toEqual({ status: "cancelled", to: "1.6.2" })

    expect(transitionUpdateCountdown(cancelled, { type: "available", to: "1.6.2" }).state).toEqual(cancelled)

    const rearmed = transitionUpdateCountdown(cancelled, { type: "available", to: "1.7.0" })
    expect(rearmed.state).toEqual({ status: "counting", seconds: UPDATE_COUNTDOWN_SECONDS, to: "1.7.0" })
  })

  test("hides when the update goes away or the install is handed off", () => {
    expect(transitionUpdateCountdown(countingState(), { type: "unavailable" }).state).toEqual({ status: "hidden" })
    expect(transitionUpdateCountdown(countingState(), { type: "installed" }).state).toEqual({ status: "hidden" })
  })

  test("ignores ticks and cancels while hidden", () => {
    expect(transitionUpdateCountdown(initialUpdateCountdown, { type: "tick" }).state).toEqual({ status: "hidden" })
    expect(transitionUpdateCountdown(initialUpdateCountdown, { type: "cancel" }).state).toEqual({ status: "hidden" })
  })

  test("a second update does not restart a running countdown", () => {
    const running = countingState()
    const next = transitionUpdateCountdown(running, { type: "available", to: "1.7.0" })
    expect(next.state).toEqual(running)
  })
})

function countingState(): UpdateCountdownState & { status: "counting"; seconds: number; to: string } {
  // SAFETY: "available" from hidden always lands on counting with the full countdown and the given version.
  return transitionUpdateCountdown(initialUpdateCountdown, { type: "available", to: "1.6.2" }).state as UpdateCountdownState & {
    status: "counting"
    seconds: number
    to: string
  }
}