import { Component, createSignal, onCleanup, onMount, Show } from "solid-js"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Loader } from "@opencode/ui/loader"
import { useI18n } from "@opencode/ui/context/i18n"
import { useServer } from "@/runtime/server/current"
import { showToast } from "@/shell/notifications/toast"
import type { ModelInfo } from "@opencode/client/promise"
import type { ComposerEditorModel } from "./interaction"
import {
  createDictationState,
  selectDictationLabel,
  transitionDictation,
  type DictationEffect,
  type DictationEvent,
} from "./dictation-machine"

// The composer's dictation button: record from the microphone, transcribe through the first
// available transcription model, and insert the text at the caret.
export const DictationControl: Component<{ controller: ComposerEditorModel; disabled?: boolean; class?: string }> = (
  props,
) => {
  const i18n = useI18n()
  const server = useServer()
  const [state, setState] = createSignal(createDictationState())
  const [model, setModel] = createSignal<ModelInfo | undefined>(undefined)
  const [checked, setChecked] = createSignal(false)
  let attempt = 0
  let stream: MediaStream | undefined
  let recorder: MediaRecorder | undefined
  let chunks: Blob[] = []
  let audio: { blob: Blob; mime: string } | undefined
  let transcript = ""

  onMount(() => {
    void server.ctx.sdk.api.model
      .list({ types: ["transcription"] })
      .then((result) => {
        setModel(result.data[0])
        setChecked(true)
      })
      .catch(() => setChecked(true))
  })

  const release = () => {
    stream?.getTracks().forEach((track) => track.stop())
    stream = undefined
    recorder = undefined
    chunks = []
  }

  const dispatch = (event: DictationEvent) => {
    const next = transitionDictation(state(), event)
    setState(next.state)
    next.effects.forEach(run)
  }

  // Plain HTTP LAN origins are not a secure context: mediaDevices and MediaRecorder are absent there.
  const micAvailable = () => navigator.mediaDevices?.getUserMedia !== undefined && typeof MediaRecorder !== "undefined"

  const run = (effect: DictationEffect) => {
    if (effect.type === "mic.request") {
      if (!micAvailable()) {
        dispatch({ type: "mic.denied", attempt: effect.attempt })

        return
      }

      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((media) => {
          stream = media
          const instance = new MediaRecorder(media)
          recorder = instance
          instance.ondataavailable = (event) => {
            if (event.data.size > 0) chunks.push(event.data)
          }

          instance.onstop = () => {
            audio = {
              blob: new Blob(chunks, { type: instance.mimeType }),
              mime: instance.mimeType.split(";")[0] ?? "audio/webm",
            }
            release()
            dispatch({ type: "audio.recorded", attempt: effect.attempt })
          }

          instance.start()
          dispatch({ type: "mic.granted", attempt: effect.attempt })
        })
        .catch(() => dispatch({ type: "mic.denied", attempt: effect.attempt }))

      return
    }

    if (effect.type === "recorder.stop") {
      if (recorder?.state === "recording") recorder.stop()

      return
    }

    if (effect.type === "transcribe.run") {
      const target = model()
      const recorded = audio
      audio = undefined

      if (!target || !recorded) {
        dispatch({ type: "transcribe.failed", attempt: effect.attempt })

        return
      }

      void recorded.blob
        .arrayBuffer()
        .then(async (buffer) => {
          const bytes = new Uint8Array(buffer)
          // Chunked so a long recording does not call String.fromCharCode per byte.
          let binary = ""

          for (let start = 0; start < bytes.length; start += 0x8000)
            binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))

          const result = await server.ctx.sdk.api.experimental.generate.transcription({
            model: { id: target.id, providerID: target.providerID },
            audio: { data: btoa(binary), mime: recorded.mime },
          })

          transcript = result.text
          dispatch({ type: "transcribe.succeeded", attempt: effect.attempt })
        })
        .catch(() => dispatch({ type: "transcribe.failed", attempt: effect.attempt }))

      return
    }

    if (effect.type === "insert.text") {
      props.controller.insertText(transcript)
      transcript = ""

      return
    }

    if (effect.type === "notify") {
      showToast({
        variant: "error",
        title: i18n.t(effect.kind === "denied" ? "ui.promptInput.dictation.denied" : "ui.promptInput.dictation.failed"),
      })

      return
    }

    if (effect.type === "cleanup") release()
  }

  onCleanup(() => dispatch({ type: "disposed" }))

  const current = state()
  const busy = current.status === "transcribing"

  return (
    <Show when={checked() && model() !== undefined}>
      <IconButton
        data-action="composer-dictation"
        variant="ghost-muted"
        size="large"
        class={props.class}
        icon={
          busy ? (
            <Loader class="size-4" />
          ) : (
            <Icon name={current.status === "idle" ? "mic" : "stop"} />
          )
        }
        aria-label={selectDictationLabel(current, {
          start: i18n.t("ui.promptInput.dictation"),
          stop: i18n.t("ui.promptInput.dictation.stop"),
        })}
        disabled={props.disabled || busy}
        onMouseDown={(event: MouseEvent) => event.preventDefault()}
        onClick={() => {
          attempt += 1

          if (current.status === "idle") dispatch({ type: "start.requested", attempt })

          if (current.status === "recording") dispatch({ type: "stop.requested", attempt })
        }}
      />
    </Show>
  )
}