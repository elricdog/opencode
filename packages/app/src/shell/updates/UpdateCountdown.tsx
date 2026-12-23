import { createEffect, createSignal, onCleanup, onMount, Show, untrack } from "solid-js"
import { Updater } from "@opencode/plugin/gui/updater"
import { usePlatform } from "@/runtime/platform/platform"
import { createIpcClients } from "@/runtime/plugin/ipc"
import { useLanguage } from "@/runtime/i18n/language"
import { createSessionInbox } from "@/shell/titlebar/inbox-model"
import { showToast } from "@/shell/notifications/toast"
import { createCopyFeedback, writeClipboard } from "@opencode/session-ui/copy"
import { PluginSlot } from "@/runtime/plugin/render"
import { Icon } from "@opencode/ui/icon"
import {
  initialUpdateCountdown,
  transitionUpdateCountdown,
  type UpdateCountdownEvent,
} from "./update-countdown-machine"

/** Whether `candidate` is a newer dotted version than `current`, comparing each numeric part. */
function isNewer(candidate: string, current: string) {
  const a = candidate.split(".").map(Number)
  const b = current.split(".").map(Number)

  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)

    if (diff !== 0) return diff > 0
  }

  return false
}

/**
 * The update widget at the bottom of the session list. It always names the running version; pressing it checks for
 * updates. When the updater stages a new version and the app is idle (no session working), it counts down and then
 * installs without asking; pressing it during the countdown cancels, and a working session freezes the countdown
 * until the app goes idle again.
 */
export function UpdateCountdown() {
  const platform = usePlatform()
  const language = useLanguage()
  const ipcs = createIpcClients(platform.plugins)
  const updater = () => ipcs.typed(Updater)
  const update = () => updater()?.state()
  const inbox = createSessionInbox()
  const idle = () => !inbox.entries().some((entry) => entry.status === "working")

  const [state, setState] = createSignal(initialUpdateCountdown)

  const dispatch = (event: UpdateCountdownEvent) => {
    const previous = untrack(state)
    const next = transitionUpdateCountdown(previous, event)

    if (next.state !== previous) setState(next.state)

    next.effects.forEach((effect) => {
      if (effect.type === "install") void updater()?.install()
    })
  }

  onCleanup(() => ipcs.dispose())

  // Arm the countdown when a newer version is staged and the app is idle; drop it when the update goes away. A staged
  // downgrade (installed newer than the feed) is not a new version, so it never counts down.
  createEffect(() => {
    const current = update()
    const staged = current?.status === "ready" ? current.version : undefined
    const version = staged !== undefined && isNewer(staged, platform.version ?? "0.0.0") ? staged : undefined
    const waiting = idle()

    untrack(() => {
      if (version !== undefined && waiting) dispatch({ type: "available", to: version })
      else if (version === undefined) dispatch({ type: "unavailable" })
    })
  })

  // Tick once a second while idle; a working session freezes the countdown.
  onMount(() => {
    const timer = setInterval(() => {
      if (untrack(state).status === "counting" && idle()) dispatch({ type: "tick" })
    }, 1000)

    onCleanup(() => clearInterval(timer))
  })

  const checking = () => update()?.status === "checking"

  const target = () => {
    const current = state()

    return current.status === "counting" || current.status === "installing" ? current.to : undefined
  }

  const label = () => {
    if (checking()) return language.t("updates.checking")

    return state().status === "counting" || state().status === "installing"
      ? language.t("updates.cancel")
      : language.t("updates.check")
  }

  // The countdown cancels; any other resting state checks for updates and reports the outcome in a toast.
  const press = () => {
    const current = state()

    if (current.status === "counting") return dispatch({ type: "cancel" })

    if (current.status === "installing" || checking()) return

    const result = updater()?.check()

    if (!result) return

    void result
      .then((next) => {
        if (next?.status === "up-to-date")
          showToast({
            variant: "success",
            title: language.t("updates.upToDate.title"),
            description: language.t("updates.upToDate.description", { version: platform.version ?? "" }),
          })

        if (next?.status === "error")
          showToast({
            variant: "error",
            title: language.t("updates.checkFailed.title"),
            description: language.t("updates.checkFailed.description"),
          })
      })
      .catch(() => undefined)
  }

  const seconds = () => {
    const current = state()

    return current.status === "counting" ? current.seconds : "…"
  }

  // The copy button beside the version pill; plain-HTTP LAN origins have no navigator.clipboard, so the
  // shared writer falls back to a selected textarea there, like the About page's copy version.
  const copy = createCopyFeedback({
    write: (text) =>
      platform.writeClipboardText ? platform.writeClipboardText(text).then(() => true) : writeClipboard(text),
    onError: () => showToast({ variant: "error", title: language.t("settings.about.copyVersionFailed") }),
  })

  const copyLabel = () => (copy.copied() ? language.t("updates.copied") : language.t("updates.copyVersion"))

  return (
    <Show when={updater() !== undefined && platform.version !== undefined}>
      <div class="mt-1 flex shrink-0 items-center gap-1 self-start">
        <button
          type="button"
          data-slot="update-countdown"
          class="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] leading-4 text-v2-text-text-accent transition-colors hover:bg-v2-background-bg-deep focus-visible:-outline-offset-2 [app-region:no-drag]"
          title={label()}
          disabled={checking()}
          onClick={press}
        >
          <Show when={target() !== undefined} fallback={<span class="whitespace-nowrap">v{platform.version}</span>}>
            <span class="font-semibold tabular-nums">{seconds()}</span>
            <span class="whitespace-nowrap">
              {platform.version} → {target()}
            </span>
          </Show>
        </button>
        <button
          type="button"
          class="shrink-0 rounded-full p-1 transition-colors hover:bg-v2-background-bg-deep focus-visible:-outline-offset-2 [app-region:no-drag]"
          classList={{ "text-v2-icon-icon-muted": !copy.copied(), "text-v2-text-text-accent": copy.copied() }}
          title={copyLabel()}
          aria-label={copyLabel()}
          onClick={() => copy.copy(platform.version ?? "")}
        >
          <Show when={copy.copied()} fallback={<Icon name="copy" size="small" />}>
            <Icon name="check" size="small" />
          </Show>
        </button>
        <PluginSlot at="sidebar.footer" input={{}} />
      </div>
    </Show>
  )
}