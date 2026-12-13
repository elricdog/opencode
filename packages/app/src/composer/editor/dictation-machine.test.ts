import { describe, expect, test } from "bun:test"
import {
  createDictationState,
  transitionDictation,
  type DictationEffect,
  type DictationEvent,
  type DictationState,
} from "./dictation-machine"

// Replay the dictation lifecycle the component drives: the machine is the contract, the driver
// (getUserMedia, MediaRecorder, the transcription SDK call) stays out of it.
const run = (state: DictationState, events: readonly DictationEvent[]) => {
  let current = state
  const effects: DictationEffect[] = []

  for (const event of events) {
    const next = transitionDictation(current, event)
    current = next.state
    effects.push(...next.effects)
  }

  return { state: current, effects }
}

describe("dictation-machine", () => {
  test("happy path: start, grant, record, stop, transcribe, insert", () => {
    const result = run(createDictationState(), [
      { type: "start.requested", attempt: 1 },
      { type: "mic.granted", attempt: 1 },
      { type: "stop.requested", attempt: 1 },
      { type: "audio.recorded", attempt: 1 },
      { type: "transcribe.succeeded", attempt: 1 },
    ])

    expect(result.state).toEqual({ status: "idle" })
    expect(result.effects).toEqual([
      { type: "mic.request", attempt: 1 },
      { type: "recorder.stop", attempt: 1 },
      { type: "transcribe.run", attempt: 1 },
      { type: "insert.text" },
    ])
  })

  test.each([
    { events: [{ type: "start.requested", attempt: 1 }, { type: "mic.denied", attempt: 1 }], kind: "denied" },
    {
      events: [
        { type: "start.requested", attempt: 1 },
        { type: "mic.granted", attempt: 1 },
        { type: "stop.requested", attempt: 1 },
        { type: "audio.recorded", attempt: 1 },
        { type: "transcribe.failed", attempt: 1 },
      ],
      kind: "failed",
    },
  ])("a $kind failure returns to idle and notifies", ({ events, kind }) => {
    const result = run(createDictationState(), events)

    expect(result.state).toEqual({ status: "idle" })
    expect(result.effects).toContainEqual({ type: "notify", kind })
  })

  test("a second start while requesting cannot open a second mic session", () => {
    const result = run(createDictationState(), [
      { type: "start.requested", attempt: 1 },
      { type: "start.requested", attempt: 2 },
    ])

    expect(result.effects).toEqual([{ type: "mic.request", attempt: 1 }])
    expect(result.state).toEqual({ status: "requesting", attempt: 1 })
  })

  test("late results from a stale attempt are ignored", () => {
    const result = run(createDictationState(), [
      { type: "start.requested", attempt: 1 },
      { type: "mic.granted", attempt: 1 },
      { type: "stop.requested", attempt: 1 },
      { type: "audio.recorded", attempt: 2 },
    ])

    expect(result.state).toEqual({ status: "recording", attempt: 1 })
    expect(result.effects).toEqual([
      { type: "mic.request", attempt: 1 },
      { type: "recorder.stop", attempt: 1 },
    ])
  })

  test("stop outside recording is a no-op", () => {
    const result = run(createDictationState(), [{ type: "stop.requested", attempt: 1 }])

    expect(result.state).toEqual({ status: "idle" })
    expect(result.effects).toEqual([])
  })

  test("disposed releases the media", () => {
    const result = run(createDictationState(), [
      { type: "start.requested", attempt: 1 },
      { type: "mic.granted", attempt: 1 },
      { type: "disposed" },
    ])

    expect(result.state).toEqual({ status: "idle" })
    expect(result.effects).toContainEqual({ type: "cleanup" })
  })
})