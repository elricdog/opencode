// Dictation lifecycle for the composer microphone button: request the mic, record, transcribe,
// insert. The driver (dictation.tsx) owns the media and SDK calls; this module is the pure contract.
export type DictationState =
  | { readonly status: "idle" }
  | { readonly status: "requesting"; readonly attempt: number }
  | { readonly status: "recording"; readonly attempt: number }
  | { readonly status: "transcribing"; readonly attempt: number }

export type DictationEvent =
  | { readonly type: "start.requested"; readonly attempt: number }
  | { readonly type: "mic.granted"; readonly attempt: number }
  | { readonly type: "mic.denied"; readonly attempt: number }
  | { readonly type: "stop.requested"; readonly attempt: number }
  | { readonly type: "audio.recorded"; readonly attempt: number }
  | { readonly type: "transcribe.succeeded"; readonly attempt: number }
  | { readonly type: "transcribe.failed"; readonly attempt: number }
  | { readonly type: "disposed" }

export type DictationEffect =
  | { readonly type: "mic.request"; readonly attempt: number }
  | { readonly type: "recorder.stop"; readonly attempt: number }
  | { readonly type: "transcribe.run"; readonly attempt: number }
  | { readonly type: "insert.text" }
  | { readonly type: "notify"; readonly kind: "denied" | "failed" }
  | { readonly type: "cleanup" }

export type DictationTransition = {
  readonly state: DictationState
  readonly effects: readonly DictationEffect[]
}

export function createDictationState(): DictationState {
  return { status: "idle" }
}

export function transitionDictation(state: DictationState, event: DictationEvent): DictationTransition {
  if (event.type === "disposed") {
    return { state: createDictationState(), effects: [{ type: "cleanup" }] }
  }

  // Every other event carries the attempt that started the work; a late result is ignored.
  const attempt = "attempt" in event ? event.attempt : undefined

  if (attempt !== undefined && "attempt" in state && state.attempt !== attempt) return { state, effects: [] }

  switch (event.type) {
    case "start.requested":
      // Claim the click synchronously so a second press cannot open a second mic session.
      if (state.status !== "idle") return { state, effects: [] }

      return {
        state: { status: "requesting", attempt: event.attempt },
        effects: [{ type: "mic.request", attempt: event.attempt }],
      }
    case "mic.granted":
      if (state.status !== "requesting") return { state, effects: [] }

      return { state: { status: "recording", attempt: event.attempt }, effects: [] }
    case "mic.denied":
      if (state.status !== "requesting") return { state, effects: [] }

      return { state: createDictationState(), effects: [{ type: "notify", kind: "denied" }] }
    case "stop.requested":
      if (state.status !== "recording") return { state, effects: [] }

      return { state, effects: [{ type: "recorder.stop", attempt: event.attempt }] }
    case "audio.recorded":
      if (state.status !== "recording") return { state, effects: [] }

      return {
        state: { status: "transcribing", attempt: event.attempt },
        effects: [{ type: "transcribe.run", attempt: event.attempt }],
      }
    case "transcribe.succeeded":
      if (state.status !== "transcribing") return { state, effects: [] }

      return { state: createDictationState(), effects: [{ type: "insert.text" }] }
    case "transcribe.failed":
      if (state.status !== "transcribing") return { state, effects: [] }

      return { state: createDictationState(), effects: [{ type: "notify", kind: "failed" }] }
  }
}

export function selectDictationLabel(state: DictationState, labels: { start: string; stop: string }): string {
  return state.status === "recording" || state.status === "requesting" ? labels.stop : labels.start
}