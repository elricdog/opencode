import { createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { Popover } from "@kobalte/core/popover"
import { createOverlayFocus } from "@opencode/ui/context/overlay-focus"
import { Icon } from "@opencode/ui/icon"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import { useLanguage } from "@/runtime/i18n/language"
import type { NavigationGroup } from "@/shell/navigation/model"

/** The filter value for sessions no navigation group holds. */
export const HOME_GROUP_NONE = "__none__"

/** The group picker at the end of Home's search field: narrows the session list to one navigation group. */
export function HomeGroupScope(props: {
  groups: () => readonly NavigationGroup[]
  selected: () => string | undefined
  onSelect: (id: string | undefined) => void
}) {
  const language = useLanguage()
  const [state, setState] = createStore({ open: false })
  const overlayFocus = createOverlayFocus()
  let trigger: HTMLButtonElement | undefined

  const selectedGroup = createMemo(() => props.groups().find((group) => group.id === props.selected()))

  const label = () =>
    selectedGroup()?.name ??
    (props.selected() === HOME_GROUP_NONE ? language.t("home.groups.none") : language.t("home.groups.all"))

  return (
    <Show when={props.groups().length > 0}>
      <Popover
        open={state.open}
        onOpenChange={(open) => {
          overlayFocus.openChanged(open)
          setState("open", open)
        }}
        placement="bottom-end"
        gutter={8}
      >
        <Popover.Trigger
          ref={trigger}
          data-action="home-group-scope"
          aria-label={language.t("home.groups")}
          class="relative z-20 -me-1 flex h-7 min-w-0 max-w-[160px] shrink-0 items-center gap-1.5 rounded-[4px] ps-2 pe-1.5 text-[13px] leading-[var(--line-height-compact)] [font-weight:440] text-v2-icon-icon-muted hover:bg-v2-overlay-simple-overlay-hover hover:text-v2-text-text-base data-[expanded]:bg-v2-overlay-simple-overlay-pressed data-[expanded]:text-v2-text-text-base"
          onMouseDown={(event: MouseEvent) => event.preventDefault()}
        >
          <Show when={selectedGroup()}>
            {(group) => (
              <span
                data-group-color={group().color}
                class="block size-2.5 shrink-0 rounded-full"
                style={{ background: "var(--tab-group-pill-bg)" }}
              />
            )}
          </Show>
          <bdi class="min-w-0 truncate">{label()}</bdi>
          <Icon name="chevron-down" class="shrink-0 text-v2-icon-icon-muted" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label={language.t("home.groups")}
            onCloseAutoFocus={(event) => overlayFocus.restore(event, trigger)}
            dir={language.direction()}
            class="z-50 max-h-[min(70dvh,var(--kb-popper-content-available-height))] w-56 overflow-hidden rounded-[10px] bg-v2-background-bg-base p-1.5 shadow-[var(--v2-elevation-floating)] outline-none data-[expanded]:animate-in data-[expanded]:fade-in data-[expanded]:slide-in-from-top-2 duration-150 ease-out motion-reduce:animate-none"
          >
            <MenuScroll class="max-h-64" viewportClass="flex flex-col gap-px p-1">
              <button
                type="button"
                data-action="home-group-scope-option"
                aria-pressed={props.selected() === undefined}
                class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                classList={{ "bg-v2-overlay-simple-overlay-hover": props.selected() === undefined }}
                onClick={() => {
                  props.onSelect(undefined)
                  setState("open", false)
                }}
              >
                <span class="block size-3 shrink-0" />
                <span class="min-w-0 truncate">{language.t("home.groups.all")}</span>
              </button>
              <div class="h-px bg-v2-border-border-base" />
              <For each={props.groups()}>
                {(group) => (
                  <button
                    type="button"
                    data-action="home-group-scope-option"
                    aria-pressed={props.selected() === group.id}
                    class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                    classList={{ "bg-v2-overlay-simple-overlay-hover": props.selected() === group.id }}
                    onClick={() => {
                      props.onSelect(props.selected() === group.id ? undefined : group.id)
                      setState("open", false)
                    }}
                  >
                    <span
                      data-group-color={group.color}
                      class="block size-3 shrink-0 rounded-full"
                      style={{ background: "var(--tab-group-pill-bg)" }}
                    />
                    <span class="min-w-0 truncate">{group.name}</span>
                  </button>
                )}
              </For>
              <div class="h-px bg-v2-border-border-base" />
              <button
                type="button"
                data-action="home-group-scope-option"
                aria-pressed={props.selected() === HOME_GROUP_NONE}
                class="flex items-center gap-2 rounded-[4px] px-2 py-1 text-left text-[13px] leading-[var(--line-height-compact)] hover:bg-v2-overlay-simple-overlay-hover"
                classList={{ "bg-v2-overlay-simple-overlay-hover": props.selected() === HOME_GROUP_NONE }}
                onClick={() => {
                  props.onSelect(HOME_GROUP_NONE)
                  setState("open", false)
                }}
              >
                <span class="block size-3 shrink-0" />
                <span class="min-w-0 truncate">{language.t("home.groups.none")}</span>
              </button>
            </MenuScroll>
          </Popover.Content>
        </Popover.Portal>
      </Popover>
    </Show>
  )
}