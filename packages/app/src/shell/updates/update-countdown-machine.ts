/** How long the auto-update countdown runs before it forces the install, in seconds. */
export const UPDATE_COUNTDOWN_SECONDS = 60

/**
 * The auto-update countdown at the bottom of the session list. SMIOpenCode ships a new version and, while the app
 * is idle, counts down to installing it without asking.
 * - `hidden`: nothing to do — no update, or the user cancelled it.
 * - `counting`: an update is staged and the app is idle; `seconds` ticks down to `UPDATE_COUNTDOWN_SECONDS`.
 * - `installing`: the countdown reached zero and the install was handed to the updater; the app restarts into it.
 * - `cancelled`: the user pressed the widget during the countdown; stays hidden unless a different version arrives.
 */
export type UpdateCountdownState =
  | { readonly status: "hidden" }
  | { readonly status: "counting"; readonly seconds: number; readonly to: string }
  | { readonly status: "installing"; readonly to: string }
  | { readonly status: "cancelled"; readonly to: string }

export type UpdateCountdownEvent =
  /** The updater staged `to`. Only dispatched while the app is idle; ignored unless it starts or re-arms a countdown. */
  | { readonly type: "available"; readonly to: string }
  /** One second passed while idle. */
  | { readonly type: "tick" }
  /** The user pressed the widget during the countdown. */
  | { readonly type: "cancel" }
  /** The update went away (up-to-date, error, or the updater left). */
  | { readonly type: "unavailable" }
  /** The install was handed to the updater. */
  | { readonly type: "installed" }

export type UpdateCountdownEffect = { readonly type: "install" }

export type UpdateCountdownTransition = {
  readonly state: UpdateCountdownState
  readonly effects: readonly UpdateCountdownEffect[]
}

export const initialUpdateCountdown: UpdateCountdownState = { status: "hidden" }

const NONE: readonly UpdateCountdownEffect[] = []

function unchanged(state: UpdateCountdownState, effects: readonly UpdateCountdownEffect[] = NONE) {
  return { state, effects }
}

export function transitionUpdateCountdown(
  state: UpdateCountdownState,
  event: UpdateCountdownEvent,
): UpdateCountdownTransition {
  if (event.type === "available") {
    // A different version re-arms even after a cancel; the same one stays dismissed.
    if (state.status === "cancelled" && state.to === event.to) return unchanged(state)

    if (state.status === "counting" || state.status === "installing") return unchanged(state)

    return unchanged({ status: "counting", seconds: UPDATE_COUNTDOWN_SECONDS, to: event.to })
  }

  if (state.status !== "counting") {
    if (event.type === "unavailable") return unchanged({ status: "hidden" })

    if (event.type === "installed") return unchanged({ status: "hidden" })

    return unchanged(state)
  }

  if (event.type === "tick") {
    if (state.seconds > 1) return unchanged({ ...state, seconds: state.seconds - 1 })

    return { state: { status: "installing", to: state.to }, effects: [{ type: "install" }] }
  }

  if (event.type === "cancel") return unchanged({ status: "cancelled", to: state.to })

  // unavailable or installed ends the countdown.
  return unchanged({ status: "hidden" })
}