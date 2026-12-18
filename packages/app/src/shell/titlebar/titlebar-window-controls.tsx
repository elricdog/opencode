import { createSignal, onCleanup, onMount, Show } from "solid-js"
import { Portal } from "solid-js/web"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { Tooltip } from "@opencode/ui/tooltip"
import { makeEventListener } from "@solid-primitives/event-listener"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useCommand } from "@/shell/commands/command"
import { showToast } from "@/shell/notifications/toast"
import { useGlobal } from "@/runtime/server/runtime"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { BugReportPanel } from "@/bugreport/panel"
import { CHANGELOG } from "./changelog"
import { ChangelogPopover } from "./changelog-popover"

// Where the last opened view of the shared list lives; the blink compares the server against it.
const SEEN_AT_STORE = "smio.bugreport.seen-at"

const SEEN_TOTAL_STORE = "smio.bugreport.seen-total"

const POLL_MS = 60_000

// The changelog ships compiled with the app: an entry newer than the last opened one is unseen news.
const CHANGELOG_SEEN_STORE = "smio.changelog.seen"

// The window controls beside the native caption buttons: bugs report, pin, screenshot, changelog.
export function TitlebarWindowControls() {
  const platform = usePlatform()
  const language = useLanguage()
  const command = useCommand()
  const global = useGlobal()
  const servers = useServers()
  const [changelogOpen, setChangelogOpen] = createSignal(false)
  const [bugsOpen, setBugsOpen] = createSignal(false)
  const [unread, setUnread] = createSignal(false)

  const [changelogBlink, setChangelogBlink] = createSignal(
    CHANGELOG[0].version !== (localStorage.getItem(CHANGELOG_SEEN_STORE) ?? ""),
  )

  const [panelPosition, setPanelPosition] = createSignal({ top: 0, right: 0 })
  let controls!: HTMLDivElement
  let panel: HTMLDivElement | undefined
  let bugPanel: HTMLDivElement | undefined

  // The titlebar row clips its overflow, so the panels portal to the body and follow the button.
  // 520 matches .bugreport-panel's width in bugreport/panel.css; the clamp keeps the wider panel on narrow windows.
  const placePanel = () => {
    const rect = controls.getBoundingClientRect()
    const right = Math.max(8, window.innerWidth - rect.right)
    const width = Math.min(520, window.innerWidth - 16)

    setPanelPosition({ top: rect.bottom + 8, right: Math.min(right, Math.max(8, window.innerWidth - width - 8)) })
  }

  // The two panels share one anchor, so opening one closes the other instead of stacking them.
  const toggleChangelog = () => {
    if (changelogOpen()) {
      setChangelogOpen(false)

      return
    }

    placePanel()
    setBugsOpen(false)
    setChangelogOpen(true)
    localStorage.setItem(CHANGELOG_SEEN_STORE, CHANGELOG[0].version)
    setChangelogBlink(false)
  }

  // The shared bug list needs a server connection; without one the button stays inert, like publishing.
  // The key lives on this machine's own service, so a remote connection first in the list must not
  // answer the panel's calls.
  const bugApi = () => {
    const conn = servers.visible.find((item) => servers.local(item)) ?? servers.visible[0]

    return conn ? global.serverCtx(ServerConnection.key(conn))?.sdk.api : undefined
  }

  // The list changes behind the panel's back: poll it and blink the icon until the user opens and loads it.
  const seenAt = () => Number(localStorage.getItem(SEEN_AT_STORE) ?? 0) || 0
  const seenTotal = () => Number(localStorage.getItem(SEEN_TOTAL_STORE) ?? 0) || 0

  const check = () =>
    void bugApi()
      ?.experimental.bugreport.poll()
      .then((data) => {
        if (bugsOpen()) return

        if (data.latestAt > seenAt() || data.total !== seenTotal()) setUnread(true)
      })
      .catch(() => undefined)

  onMount(() => {
    check()

    const timer = setInterval(check, POLL_MS)

    onCleanup(() => clearInterval(timer))
  })

  const markSeen = (latestAt: number, total: number) => {
    localStorage.setItem(SEEN_AT_STORE, String(latestAt))
    localStorage.setItem(SEEN_TOTAL_STORE, String(total))
    setUnread(false)
  }

  const toggleBugs = () => {
    if (bugsOpen()) {
      setBugsOpen(false)

      return
    }

    if (!bugApi()) return

    placePanel()
    setChangelogOpen(false)
    setBugsOpen(true)
  }

  // The Help menu opens the same floating panel as the titlebar button.
  command.register("titlebar", () => [
    {
      id: "changelog.open",
      title: language.t("titlebar.window.changelog.title"),
      category: language.t("command.category.view"),
      onSelect: toggleChangelog,
    },
    {
      id: "bugs.open",
      title: language.t("titlebar.window.bugs"),
      category: language.t("command.category.view"),
      onSelect: toggleBugs,
    },
  ])

  makeEventListener(document, "pointerdown", (event) => {
    if (!changelogOpen() && !bugsOpen()) return

    const target = event.target

    if (
      target instanceof Node &&
      (controls.contains(target) || panel?.contains(target) || bugPanel?.contains(target))
    )
      return

    // Menus and dialogs portal outside the panel; a press inside them, backdrop included, belongs to the panel's flow.
    if (target instanceof Element && target.closest('[role="menu"], [data-component="dialog-v2"]')) return

    setChangelogOpen(false)
    setBugsOpen(false)
  })
  makeEventListener(window, "keydown", (event) => {
    if (event.key !== "Escape") return

    // A dialog opened from the panel handles its own Escape; the panel stays behind it.
    if (document.querySelector('[data-component="dialog-v2"]')) return

    setChangelogOpen(false)
    setBugsOpen(false)
  })
  makeEventListener(window, "resize", () => {
    if (changelogOpen() || bugsOpen()) placePanel()
  })

  const pinned = () => platform.alwaysOnTop?.() ?? false

  const capture = async () => {
    const copied = await platform.captureToClipboard?.()

    if (copied) showToast({ variant: "success", title: language.t("titlebar.window.capture.copied") })
  }

  return (
    <div ref={controls} class="relative flex shrink-0 items-center gap-0">
      <Tooltip placement="bottom" value={language.t("titlebar.window.bugs")} class="shrink-0">
        <IconButton
          type="button"
          variant="ghost-muted"
          size="large"
          class="!w-9 shrink-0"
          classList={{ "titlebar-icon-blink": unread() }}
          icon={<Icon name="bug" />}
          state={bugsOpen() ? "pressed" : undefined}
          onClick={toggleBugs}
          aria-label={language.t("titlebar.window.bugs")}
          aria-pressed={bugsOpen()}
        />
      </Tooltip>
      <Tooltip
        placement="bottom"
        value={language.t(pinned() ? "titlebar.window.unpin" : "titlebar.window.pin")}
        class="shrink-0"
      >
        <IconButton
          type="button"
          variant="ghost-muted"
          size="large"
          class="!w-9 shrink-0"
          icon={<Icon name="pin" />}
          state={pinned() ? "pressed" : undefined}
          onClick={() => void platform.setAlwaysOnTop?.(!pinned())}
          aria-label={language.t(pinned() ? "titlebar.window.unpin" : "titlebar.window.pin")}
          aria-pressed={pinned()}
        />
      </Tooltip>
      <Tooltip placement="bottom" value={language.t("titlebar.window.capture")} class="shrink-0">
        <IconButton
          type="button"
          variant="ghost-muted"
          size="large"
          class="!w-9 shrink-0"
          icon={<Icon name="photo" />}
          onClick={() => void capture()}
          aria-label={language.t("titlebar.window.capture")}
        />
      </Tooltip>
      <Tooltip placement="bottom" value={language.t("titlebar.window.changelog")} class="shrink-0">
        <IconButton
          type="button"
          variant="ghost-muted"
          size="large"
          class="!w-9 shrink-0"
          classList={{ "titlebar-icon-blink": changelogBlink() }}
          icon={<Icon name="info" />}
          state={changelogOpen() ? "pressed" : undefined}
          onClick={toggleChangelog}
          aria-label={language.t("titlebar.window.changelog")}
          aria-pressed={changelogOpen()}
        />
      </Tooltip>
      <Show when={changelogOpen()}>
        <Portal>
          <ChangelogPopover position={panelPosition} panelRef={(element) => (panel = element)} />
        </Portal>
      </Show>
      <Show when={bugsOpen()}>
        {(open) => {
          const api = bugApi()

          return open() && api ? (
            <Portal>
              <BugReportPanel
                api={api}
                position={panelPosition}
                panelRef={(element) => (bugPanel = element)}
                onSeen={markSeen}
              />
            </Portal>
          ) : null
        }}
      </Show>
    </div>
  )
}