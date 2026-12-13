import type { ServerConnection } from "@/runtime/server/registry"
import type { SessionExportData } from "./export"

export type SessionExportTarget = {
  readonly server: ServerConnection.Key
  readonly sessionID: string
}

export type SessionExportFormat = "json" | "markdown" | "pdf"

/** What the export dialog chose: the file shape and which transcript parts it carries. */
export type SessionExportOptions = {
  readonly format: SessionExportFormat
  readonly thinking: boolean
  readonly tools: boolean
  readonly sanitize: boolean
}

export const DEFAULT_SESSION_EXPORT_OPTIONS: SessionExportOptions = {
  format: "json",
  thinking: true,
  tools: true,
  sanitize: false,
}

/**
 * Session exports, keyed by server and session: /export, the session header's menu and Home's rows share one export
 * per session, which holds it from the first page fetch until the save dialog answers.
 */
export type SessionExportState =
  | {
      readonly status: "active"
      readonly issued: number
      readonly exporting: Readonly<Record<string, number>>
      /** Targets of a bulk export still to fetch, with the batch tallies and shared options. */
      readonly queue: readonly SessionExportTarget[]
      readonly bulk:
        | { readonly total: number; readonly done: number; readonly failed: number; readonly options: SessionExportOptions }
        | undefined
    }
  | { readonly status: "disposed" }

export type SessionExportEvent =
  | { readonly type: "export.requested"; readonly target: SessionExportTarget; readonly options: SessionExportOptions }
  | { readonly type: "export.bulk-requested"; readonly targets: readonly SessionExportTarget[]; readonly options: SessionExportOptions }
  | {
      readonly type: "export.fetched"
      readonly attempt: number
      readonly target: SessionExportTarget
      readonly options: SessionExportOptions
      readonly data: SessionExportData
    }
  | {
      readonly type: "export.saved"
      readonly attempt: number
      readonly target: SessionExportTarget
      readonly filename: string
      readonly saved: boolean
    }
  | {
      readonly type: "export.failed"
      readonly attempt: number
      readonly target: SessionExportTarget
      readonly message?: string
    }
  | { readonly type: "disposed" }

export type SessionExportEffect =
  | {
      readonly type: "export.fetch"
      readonly attempt: number
      readonly target: SessionExportTarget
      readonly options: SessionExportOptions
    }
  | {
      readonly type: "export.save"
      readonly attempt: number
      readonly target: SessionExportTarget
      readonly options: SessionExportOptions
      readonly data: SessionExportData
    }
  | { readonly type: "export.abort"; readonly attempt: number }
  | { readonly type: "toast.exported"; readonly filename: string }
  | { readonly type: "toast.export-failed"; readonly message?: string }
  | { readonly type: "toast.summary"; readonly success: number; readonly failed: number }

export type SessionExportTransition = {
  readonly state: SessionExportState
  readonly effects: readonly SessionExportEffect[]
}

const NO_EFFECTS: readonly never[] = Object.freeze([])

export function createSessionExportState(): SessionExportState {
  return { status: "active", issued: 0, exporting: {}, queue: [], bulk: undefined }
}

export function transitionSessionExport(state: SessionExportState, event: SessionExportEvent): SessionExportTransition {
  if (state.status === "disposed") return { state, effects: NO_EFFECTS }

  if (event.type === "disposed") {
    return {
      state: { status: "disposed" },
      effects: Object.values(state.exporting).map((attempt) => ({ type: "export.abort", attempt })),
    }
  }

  if (event.type === "export.bulk-requested") {
    // Sessions already exporting keep their own flow; the batch queues the rest and fetches them one by one.
    const rest = event.targets.filter((target) => state.exporting[sessionExportKey(target)] === undefined)

    if (rest.length === 0) return { state, effects: NO_EFFECTS }

    const [first, ...queue] = rest
    const attempt = state.issued + 1

    return {
      state: {
        status: "active",
        issued: attempt,
        exporting: { ...state.exporting, [sessionExportKey(first)]: attempt },
        queue,
        bulk: { total: event.targets.length, done: 0, failed: 0, options: event.options },
      },
      effects: [{ type: "export.fetch", attempt, target: first, options: event.options }],
    }
  }

  const key = sessionExportKey(event.target)

  if (event.type === "export.requested") {
    // Another surface, or a second click, joins the export already running for this session.
    if (state.exporting[key] !== undefined) return { state, effects: NO_EFFECTS }
    const attempt = state.issued + 1

    return {
      state: { status: "active", issued: attempt, exporting: { ...state.exporting, [key]: attempt }, queue: state.queue, bulk: state.bulk },
      effects: [{ type: "export.fetch", attempt, target: event.target, options: event.options }],
    }
  }

  if (state.exporting[key] !== event.attempt) return { state, effects: NO_EFFECTS }

  // The save dialog may stay open a long time; the export still holds the session until it answers.
  if (event.type === "export.fetched")
    return {
      state,
      effects: [
        {
          type: "export.save",
          attempt: event.attempt,
          target: event.target,
          options: event.options,
          data: event.data,
        },
      ],
    }

  const next: SessionExportState = {
    ...state,
    exporting: Object.fromEntries(Object.entries(state.exporting).filter(([entry]) => entry !== key)),
  }

  if (event.type === "export.failed") {
    if (!state.bulk) return { state: next, effects: [{ type: "toast.export-failed", message: event.message }] }

    const bulk = { ...state.bulk, failed: state.bulk.failed + 1 }

    if (state.queue.length === 0)
      return { state: { ...next, bulk }, effects: [{ type: "toast.summary", success: bulk.done, failed: bulk.failed }] }

    const [target, ...rest] = state.queue
    const attempt = state.issued + 1

    return {
      state: { ...next, bulk, queue: rest, issued: attempt, exporting: { ...next.exporting, [sessionExportKey(target)]: attempt } },
      effects: [{ type: "export.fetch", attempt, target, options: bulk.options }],
    }
  }

  if (!state.bulk)
    // A cancelled save dialog is not a failure.
    return { state: next, effects: event.saved ? [{ type: "toast.exported", filename: event.filename }] : NO_EFFECTS }

  const bulk = { ...state.bulk, done: state.bulk.done + 1 }

  const savedToast: SessionExportEffect | undefined = event.saved
    ? { type: "toast.exported", filename: event.filename }
    : undefined

  if (state.queue.length === 0)
    return {
      state: { ...next, bulk },
      effects: savedToast ? [savedToast, { type: "toast.summary", success: bulk.done, failed: bulk.failed }] : [{ type: "toast.summary", success: bulk.done, failed: bulk.failed }],
    }

  const [target, ...rest] = state.queue
  const attempt = state.issued + 1

  return {
    state: { ...next, bulk, queue: rest, issued: attempt, exporting: { ...next.exporting, [sessionExportKey(target)]: attempt } },
    effects: savedToast
      ? [savedToast, { type: "export.fetch", attempt, target, options: bulk.options }]
      : [{ type: "export.fetch", attempt, target, options: bulk.options }],
  }
}

export function selectSessionExporting(state: SessionExportState, target: SessionExportTarget) {
  return state.status === "active" && state.exporting[sessionExportKey(target)] !== undefined
}

function sessionExportKey(target: SessionExportTarget) {
  return `${target.server}\0${target.sessionID}`
}
