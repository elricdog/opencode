import { For, createMemo } from "solid-js"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Menu } from "@opencode/ui/menu"
import { Tooltip } from "@opencode/ui/tooltip"
import {
  timelineCategories,
  timelinePreset,
  timelinePresets,
  type TimelineCategory,
  type TimelineDetail,
} from "@opencode/session-ui/timeline/detail"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"

// Quick access to the timeline detail setting from the session header, next to the context widget.
// The settings page keeps the full control (grouping and collapse); this menu offers the presets and
// per-category visibility, the two levers that decide what the transcript shows.
export function TimelineFilterButton() {
  const language = useLanguage()
  const settings = useSettings()

  const detail = () => settings.general.timelineDetail()
  const preset = createMemo(() => timelinePreset(detail()))

  const active = createMemo(
    () => preset() === undefined || timelineCategories.some((category) => detail()[category].placement === "hidden"),
  )

  const apply = (value: TimelineDetail) => settings.general.setTimelineDetail(value)

  const applyPreset = (id: string) => {
    const found = timelinePresets.find((item) => item.id === id)

    if (found) apply({ ...found.value })
  }

  const toggle = (category: TimelineCategory) => {
    const current = detail()[category]

    apply({
      ...detail(),
      [category]: { ...current, placement: current.placement === "hidden" ? "grouped" : "hidden" },
    })
  }

  return (
    <Menu>
      <Tooltip value={language.t("session.header.timeline.filter")} placement="bottom">
        <Menu.Trigger
          as={IconButton}
          type="button"
          variant="ghost-muted"
          size="large"
          class="shrink-0"
          style={{ color: active() ? "var(--v2-text-text-muted)" : "var(--v2-text-text-faint)" }}
          aria-label={language.t("session.header.timeline.filter")}
          aria-pressed={active()}
          icon={<Icon name="funnel" />}
        />
      </Tooltip>
      <Menu.Portal>
        <Menu.Content class="w-[240px]">
          <Menu.Group>
            <Menu.GroupLabel>{language.t("settings.timeline.detail")}</Menu.GroupLabel>
            <Menu.RadioGroup value={preset()?.id ?? ""} onChange={applyPreset}>
              <For each={timelinePresets}>
                {(item) => (
                  <Menu.RadioItem value={item.id} closeOnSelect>
                    {language.t(`settings.timeline.preset.${item.id}`)}
                  </Menu.RadioItem>
                )}
              </For>
            </Menu.RadioGroup>
          </Menu.Group>
          <Menu.Separator />
          <Menu.Group>
            <Menu.GroupLabel>{language.t("settings.timeline.advanced")}</Menu.GroupLabel>
            <For each={timelineCategories}>
              {(category) => {
                const hidden = () => detail()[category].placement === "hidden"

                return (
                  <Menu.Item onClick={() => toggle(category)} aria-pressed={!hidden()}>
                    <span class="flex items-center gap-2">
                      <Icon name={hidden() ? "outline-eye-slash" : "eye"} />
                      {language.t(`settings.timeline.category.${category}`)}
                    </span>
                  </Menu.Item>
                )
              }}
            </For>
          </Menu.Group>
        </Menu.Content>
      </Menu.Portal>
    </Menu>
  )
}