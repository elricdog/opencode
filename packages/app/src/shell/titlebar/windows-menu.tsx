import { makeEventListener } from "@solid-primitives/event-listener"
import { For, onMount, type JSX } from "solid-js"
import { Menu } from "@opencode/ui/menu"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"

import type { BridgeMenubarItem } from "@opencode/plugin/gui/host"
import { matchKeybind, parseKeybind, useCommand } from "@/shell/commands/command"
import {
  DESKTOP_MENU,
  desktopMenuKey,
  desktopMenuVisible,
  desktopMenuWithPlugins,
  type DesktopMenu,
  type DesktopMenuAction,
  type DesktopMenuEntry,
} from "@/shell/commands/desktop-menu"
import { usePlatform } from "@/runtime/platform/platform"
import { useLanguage } from "@/runtime/i18n/language"
import { useMenubarItems } from "@/runtime/plugin/menubar-items"
import { CHANGELOG } from "./changelog"

const accelerators = DESKTOP_MENU.flatMap((menu) => menu.items ?? []).flatMap((entry) => {
  if (entry.type !== "item" || !entry.action || !entry.accelerator?.windows) return []

  // Let the focused editor handle editing shortcuts without restoring stale menu focus.
  if (entry.action.startsWith("edit.")) return []

  return [{ action: entry.action, keybind: parseKeybind(entry.accelerator.windows) }]
})

export function windowsMenuAccelerator(event: KeyboardEvent) {
  return accelerators.find((entry) => matchKeybind(entry.keybind, event))?.action
}

export function WindowsAppMenu(props: {
  command: ReturnType<typeof useCommand>
  platform: ReturnType<typeof usePlatform>
}) {
  let lastFocused: HTMLElement | undefined
  const language = useLanguage()
  const menubar = useMenubarItems()

  // The read-only row names the running build and the release the changelog dates it to.
  const versionText = () => {
    const version = props.platform.version
    const entry = CHANGELOG.find((item) => item.version === version)
    const label = version ?? language.t("settings.about.devVersion")

    return entry
      ? language.t("desktop.menu.versionInfo", { version: label, date: entry.date })
      : language.t("desktop.menu.versionOnly", { version: label })
  }

  const entries = (menu: DesktopMenu) =>
    desktopMenuWithPlugins(
      (menu.items ?? [])
        .filter((entry) => desktopMenuVisible(entry, "windows"))
        .map((entry) => ({ key: desktopMenuKey(entry), entry })),
      menubar?.items().filter((item) => item.menu === menu.id) ?? [],
    )

  // The Windows hamburger keeps Settings, View and Help. About, the update check, the changelog and the version
  // leave Help for the root; File, Edit, Go and Window are gone: the titlebar, the keybinds and the context
  // menus own their actions.
  const rootItems: DesktopMenuEntry[] = [
    { type: "item", labelKey: "desktop.menu.settings", command: "settings.open" },
    { type: "item", labelKey: "desktop.menu.openConfigLocation", command: "app.openConfigLocation" },
    { type: "separator" },
  ]

  const tailItems: DesktopMenuEntry[] = [
    { type: "separator" },
    { type: "item", labelKey: "desktop.menu.about", command: "settings.openAbout" },
    { type: "item", labelKey: "desktop.menu.checkForUpdates", command: "updater.check" },
    { type: "item", labelKey: "desktop.menu.changelog", command: "changelog.open" },
    { type: "info", kind: "version" },
    { type: "separator" },
    { type: "item", labelKey: "desktop.menu.exit", command: "app.exit" },
  ]

  const submenu = (id: string) => DESKTOP_MENU.find((menu) => menu.id === id)!

  // Help loses the rows that moved to the root.
  const helpEntries = () =>
    entries(submenu("help")).filter(({ entry }) => {
      if ("menu" in entry) return true

      return entry.type !== "info" && !["settings.openAbout", "changelog.open"].includes(desktopMenuKey(entry) ?? "")
    })

  const renderEntry = (item: { key?: string; entry: DesktopMenuEntry | BridgeMenubarItem }) => {
    const entry = item.entry

    // Static menu data: an early return keeps the union narrowing a Show fallback would lose.
    if ("menu" in entry)
      return (
        <DesktopMenuItem label={entry.label} disabled={!entry.enabled} onSelect={() => menubar?.run(entry.id)} />
      )

    if (entry.type === "separator") return <Menu.Separator />

    // A read-only row: disabled so no selection or keyboard stop reaches it.
    if (entry.type === "info")
      return (
        <Menu.Item disabled onSelect={() => {}}>
          {versionText()}
        </Menu.Item>
      )

    // Plain accessors rather than conditional JSX expressions, which compile to memos created
    // where the menu reads the prop, possibly outside this owner.
    const label = () => (entry.labelKey ? language.t(entry.labelKey) : "")

    const keybind = () =>
      entry.command ? props.command.keybind(entry.command) : entry.accelerator?.windows

    const disabled = () => (entry.command ? commandDisabled(entry.command) : false)

    return (
      <DesktopMenuItem
        label={label()}
        keybind={keybind()}
        disabled={disabled()}
        onSelect={() => runEntry(entry)}
      />
    )
  }

  const rememberFocus = () => {
    const active = document.activeElement
    lastFocused = active instanceof HTMLElement ? active : undefined
  }

  const commandDisabled = (id: string) => {
    const option = props.command.options.find((option) => option.id === id)

    if (!option) return true

    return option.disabled ?? false
  }

  const runCommand = (id: string) => {
    if (commandDisabled(id)) return
    props.command.trigger(id)
  }

  const runAction = (action: DesktopMenuAction) => {
    if (action.startsWith("edit.") && lastFocused?.isConnected) lastFocused.focus({ preventScroll: true })
    void props.platform.runDesktopMenuAction?.(action)
  }

  const runEntry = (entry: DesktopMenuEntry) => {
    if (entry.type !== "item") return

    if (entry.command) {
      runCommand(entry.command)

      return
    }

    if (entry.action) {
      runAction(entry.action)

      return
    }

    if (entry.href) props.platform.openExternal(entry.href)
  }

  onMount(() => {
    makeEventListener(
      document,
      "keydown",
      (event) => {
        if (event.defaultPrevented) return
        const action = windowsMenuAccelerator(event)

        if (!action) return
        event.preventDefault()
        event.stopPropagation()
        runAction(action)
      },
      { capture: true },
    )
  })

  return (
    <Menu appearance="standard" gutter={4} modal={false} placement="bottom-start">
      <div
        data-component="desktop-icon-button"
        class="flex h-7 w-9 shrink-0 items-center justify-center rounded-[6px] px-1"
      >
        <Menu.Trigger
          as={IconButton}
          variant="ghost-muted"
          size="large"
          icon={<Icon name="menu" />}
          aria-label={language.t("desktop.menu.ariaLabel")}
          onPointerDown={rememberFocus}
          onKeyDown={rememberFocus}
        />
      </div>
      <Menu.Portal>
        <Menu.Content class="desktop-app-menu">
          <Menu.Group>
            <Menu.GroupLabel class="desktop-app-menu-heading">SMIOpenCode</Menu.GroupLabel>
            <For each={rootItems}>{(entry) => renderEntry({ key: desktopMenuKey(entry), entry })}</For>
            <DesktopMenuSubmenu label={language.t("desktop.menu.view")}>
              <For each={entries(submenu("view"))}>{(item) => renderEntry(item)}</For>
            </DesktopMenuSubmenu>
            <DesktopMenuSubmenu label={language.t("desktop.menu.help")}>
              <For each={helpEntries()}>{(item) => renderEntry(item)}</For>
            </DesktopMenuSubmenu>
            <For each={tailItems}>{(entry) => renderEntry({ key: desktopMenuKey(entry), entry })}</For>
          </Menu.Group>
        </Menu.Content>
      </Menu.Portal>
    </Menu>
  )
}

function DesktopMenuSubmenu(props: { label: string; children: JSX.Element }) {
  return (
    <Menu.Sub>
      <Menu.SubTrigger>{props.label}</Menu.SubTrigger>
      <Menu.Portal>
        <Menu.SubContent class="desktop-app-menu desktop-app-menu-sub">{props.children}</Menu.SubContent>
      </Menu.Portal>
    </Menu.Sub>
  )
}

function DesktopMenuItem(props: { label: string; keybind?: string; disabled?: boolean; onSelect: () => void }) {
  return (
    <Menu.Item disabled={props.disabled} onSelect={props.onSelect} shortcut={props.keybind}>
      {props.label}
    </Menu.Item>
  )
}
