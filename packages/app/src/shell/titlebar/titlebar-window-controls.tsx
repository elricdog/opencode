import { createSignal, Show } from "solid-js"
import { Portal } from "solid-js/web"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { Tooltip } from "@opencode/ui/tooltip"
import { makeEventListener } from "@solid-primitives/event-listener"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useCommand } from "@/shell/commands/command"
import { showToast } from "@/shell/notifications/toast"
import { ChangelogPopover } from "./changelog-popover"

// The window controls beside the native caption buttons: pin, screenshot, changelog.
export function TitlebarWindowControls() {
  const platform = usePlatform()
  const language = useLanguage()
  const command = useCommand()
  const [changelogOpen, setChangelogOpen] = createSignal(false)
  const [panelPosition, setPanelPosition] = createSignal({ top: 0, right: 0 })
  let controls!: HTMLDivElement
  let panel: HTMLDivElement | undefined

  // The titlebar row clips its overflow, so the panel portals to the body and follows the button.
  const placePanel = () => {
    const rect = controls.getBoundingClientRect()

    setPanelPosition({ top: rect.bottom + 8, right: Math.max(8, window.innerWidth - rect.right) })
  }

  const toggleChangelog = () => {
    if (changelogOpen()) {
      setChangelogOpen(false)

      return
    }

    placePanel()
    setChangelogOpen(true)
  }

  // The Help menu opens the same floating panel as the titlebar button.
  command.register("titlebar", () => [
    {
      id: "changelog.open",
      title: language.t("titlebar.window.changelog.title"),
      category: language.t("command.category.view"),
      onSelect: toggleChangelog,
    },
  ])

  makeEventListener(document, "pointerdown", (event) => {
    if (!changelogOpen()) return

    const target = event.target

    if (target instanceof Node && (controls.contains(target) || panel?.contains(target))) return

    setChangelogOpen(false)
  })
  makeEventListener(window, "keydown", (event) => {
    if (event.key === "Escape") setChangelogOpen(false)
  })
  makeEventListener(window, "resize", () => {
    if (changelogOpen()) placePanel()
  })

  const pinned = () => platform.alwaysOnTop?.() ?? false

  const capture = async () => {
    const copied = await platform.captureToClipboard?.()

    if (copied) showToast({ variant: "success", title: language.t("titlebar.window.capture.copied") })
  }

  return (
    <div ref={controls} class="relative flex shrink-0 items-center gap-0">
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
    </div>
  )
}