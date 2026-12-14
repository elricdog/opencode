import { Component, For, Show, createMemo, createSignal } from "solid-js"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { TextInput } from "@opencode/ui/text-input"
import { useLanguage } from "@/runtime/i18n/language"
import { uuid } from "@opencode/util/uuid"
import { useNavigationGroups } from "@/shell/navigation/groups-provider"
import { GROUP_COLORS } from "@/shell/navigation/model"
import { GroupSquare } from "@/shell/titlebar/pinned-area"
import { nextManualGroupColor, nextManualGroupNumber } from "@/shell/titlebar/tab-groups"
import { SettingsList } from "@/settings/list"
import "@/shell/titlebar/tab-groups.css"
import "@/settings/settings.css"

/** Renames, recolors, reorders, creates and deletes the sidebar tab groups, from the shared window store. */
export const SettingsGroups: Component = () => {
  const language = useLanguage()
  const groups = useNavigationGroups()
  const [renaming, setRenaming] = createSignal<string | undefined>(undefined)
  const [draft, setDraft] = createSignal("")

  const list = createMemo(() => groups.groups())

  const countOf = (id: string) => Object.values(groups.state().membership).filter((value) => value === id).length

  const unnamed = (number: number) => language.t("navigation.tabGroup.unnamed", { number })

  const addGroup = () => {
    const existing = list()

    groups.create(
      { id: uuid(), name: unnamed(nextManualGroupNumber(existing, unnamed)), color: nextManualGroupColor(existing) },
      [],
    )
  }

  const startRename = (id: string, name: string) => {
    setDraft(name)
    setRenaming(id)
  }

  const commitRename = (id: string) => {
    const name = draft().trim()

    if (name) groups.rename(id, name)
    setRenaming(undefined)
  }

  const move = (index: number, direction: 1 | -1) => {
    const current = list()
    const id = current[index]!.id

    if (direction === -1) groups.reorderGroup(id, current[index - 1]?.id)
    else groups.reorderGroup(id, current[index + 2]?.id)
  }

  return (
    <>
      <div class="settings-tab-header">
        <div class="settings-tab-header-row">
          <div class="flex min-w-0 flex-col gap-1">
            <h2 class="settings-tab-title">{language.t("settings.groups.title")}</h2>
            <span class="text-11-regular text-v2-text-text-muted">{language.t("settings.groups.description")}</span>
          </div>
          <div class="settings-tab-header-actions">
            <Button variant="ghost-muted" icon="plus" onClick={addGroup}>
              {language.t("settings.groups.add")}
            </Button>
          </div>
        </div>
      </div>
      <div class="settings-tab-body">
        <Show
          when={list().length > 0}
          fallback={<span class="text-13-regular text-v2-text-text-muted">{language.t("settings.groups.empty")}</span>}
        >
          <SettingsList variant="catalog">
            <For each={list()}>
              {(group, index) => (
                <div class="settings-groups-row flex w-full min-w-0 items-center gap-2 py-1.5">
                  <GroupSquare color={group.color} />
                  <Show
                    when={renaming() === group.id}
                    fallback={
                      <button
                        type="button"
                        class="min-w-0 flex-1 truncate text-start text-13-medium hover:underline"
                        onClick={() => startRename(group.id, group.name)}
                      >
                        {group.name}
                      </button>
                    }
                  >
                    <TextInput
                      type="text"
                      class="min-w-0 flex-1"
                      value={draft()}
                      aria-label={language.t("settings.groups.rename")}
                      onInput={(event) => setDraft(event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") commitRename(group.id)

                        if (event.key === "Escape") setRenaming(undefined)
                      }}
                      onBlur={() => commitRename(group.id)}
                      ref={(element) =>
                        queueMicrotask(() => {
                          element.focus()
                          element.select()
                        })
                      }
                    />
                  </Show>
                  <span class="shrink-0 text-11-regular text-v2-text-text-muted">
                    {language.plural("settings.groups.count", countOf(group.id))}
                  </span>
                  <div class="flex shrink-0 items-center gap-1" role="group" aria-label={language.t("settings.groups.recolor")}>
                    <For each={GROUP_COLORS}>
                      {(color) => (
                        <button
                          type="button"
                          data-action="settings-group-color"
                          data-group-color={color}
                          aria-pressed={group.color === color}
                          aria-label={`${language.t("settings.groups.recolor")}: ${color}`}
                          class="flex size-4 items-center justify-center rounded-[4px] hover:bg-v2-overlay-simple-overlay-hover"
                          classList={{ "ring-2 ring-v2-text-text-base ring-offset-1 ring-offset-v2-background-bg-base": group.color === color }}
                          onClick={() => groups.recolor(group.id, color)}
                        >
                          <span data-group-swatch class="block size-2.5 rounded-full" />
                        </button>
                      )}
                    </For>
                  </div>
                  <div class="flex shrink-0 items-center">
                    <Button
                      size="small"
                      variant="ghost-muted"
                      disabled={index() === 0}
                      aria-label={language.t("settings.groups.up")}
                      onClick={() => move(index(), -1)}
                    >
                      <Icon name="chevron-down" class="rotate-180" />
                    </Button>
                    <Button
                      size="small"
                      variant="ghost-muted"
                      disabled={index() === list().length - 1}
                      aria-label={language.t("settings.groups.down")}
                      onClick={() => move(index(), 1)}
                    >
                      <Icon name="chevron-down" />
                    </Button>
                  </div>
                  <Button
                    size="small"
                    variant="ghost-muted"
                    icon="trash"
                    aria-label={language.t("settings.groups.delete")}
                    onClick={() => groups.ungroup(group.id)}
                  />
                </div>
              )}
            </For>
          </SettingsList>
        </Show>
      </div>
    </>
  )
}