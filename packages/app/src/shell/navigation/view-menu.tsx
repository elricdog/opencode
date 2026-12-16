import { For, Show, type JSX } from "solid-js"
import { useDialog } from "@opencode/ui/context/dialog"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Menu } from "@opencode/ui/menu"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"
import {
  activeViewId,
  DEFAULT_CUSTOM_LAYOUT,
  effectiveGroupBy,
  GROUP_BYS,
  GROUP_SORTS,
  groupBysFor,
  ROW_DETAILS,
  SAVED_VIEWS,
  SHOW_WINDOWS,
  STATUSES,
  type GroupBy,
  type NavigationFilters,
  type NavProject,
  type NavServer,
  type RowDetails,
  type ShowWindow,
} from "./model"
import { NavigationLayoutDialog } from "./layout-editor"
import { useNavigationServerCount } from "./source"

const TOGGLES = ["subagents", "archived", "runningAtBottom"] as const

const FILTER_KINDS = ["status", "server", "project"] as const satisfies readonly (keyof NavigationFilters)[]

/**
 * The Sessions list's view menu: the list settings from Settings → Navigation, so they change without leaving the
 * list, each a submenu: Group by, Row details (Custom opens the row layout dialog) and Sessions name their current
 * choice; Show holds what else the list shows.
 */
export function NavigationViewMenu(props: {
  filters: NavigationFilters
  servers: NavServer[]
  projects: NavProject[]
  onFilter: (kind: keyof NavigationFilters, value: string, on: boolean) => void
  onResetFilters: () => void
  /** Sessions in the list that no manual group holds; the menu offers to delete them all at once. */
  ungroupedCount: number
  onDeleteUngrouped: () => void
  /** Sessions the list holds with no project; the menu offers to delete them all at once. */
  projectlessCount: number
  onDeleteProjectless: () => void
}): JSX.Element {
  const language = useLanguage()

  const settings = useSettings()

  const dialog = useDialog()

  const servers = useNavigationServerCount()

  const navigation = () => settings.navigation.get()

  const groupBy = () => effectiveGroupBy(navigation().groupBy, servers())

  const groupByLabel = (value: GroupBy) => language.t(`navigation.setting.groupBy.${value}`)

  const rowDetailsLabel = (value: RowDetails) => language.t(`navigation.setting.rowDetails.${value}`)

  const showLabel = (value: ShowWindow) =>
    value === "custom"
      ? language.t("navigation.setting.show.days", { count: navigation().showDays })
      : language.t(`navigation.setting.show.${value}`)

  // Custom takes effect when the dialog's Done saves a layout, so cancelling keeps the previous Row details.
  const editLayout = () =>
    dialog.show(() => (
      <NavigationLayoutDialog
        layout={navigation().rowLayout ?? DEFAULT_CUSTOM_LAYOUT}
        onSave={(rowLayout) => settings.navigation.set({ rowDetails: "custom", rowLayout })}
      />
    ))

  const filterOptions = (kind: keyof NavigationFilters) => {
    if (kind === "status") return STATUSES.map((value) => ({ value, label: language.t(`navigation.status.${value}`) }))

    if (kind === "server") return props.servers.map((server) => ({ value: server.key, label: server.name }))

    return [
      ...props.projects.map((project) => ({ value: project.id, label: project.name })),
      { value: "none", label: language.t("navigation.section.noProject") },
    ]
  }

  const filterCount = () => FILTER_KINDS.reduce((sum, kind) => sum + props.filters[kind].length, 0)

  const activeViewLabel = () => {
    const view = SAVED_VIEWS.find((item) => item.id === activeViewId(navigation().groupBy, navigation().show))

    return view ? language.t(view.labelKey) : ""
  }

  return (
    <Menu gutter={4} modal={false} placement="bottom-end">
      <Menu.Trigger
        as={IconButton}
        variant="ghost-muted"
        size="small"
        data-action="navigation-view"
        class="focus-visible:-outline-offset-2"
        aria-label={language.t("navigation.view.title")}
        icon={<Icon name="sliders" />}
      />
      <Menu.Portal>
        <Menu.Content class="w-max min-w-[220px] max-w-[280px] !p-0">
          <MenuScroll class="max-h-[min(32rem,70dvh)]" viewportClass="p-0.5">
            <Menu.Sub gutter={4} overflowPadding={16} overlap>
              <Menu.SubTrigger
                data-action="navigation-view-views"
                shortcut={activeViewLabel()}
                class="[&_[data-slot=menu-v2-item-chevron]]:text-v2-icon-icon-muted"
              >
                <span>{language.t("navigation.view.views")}</span>
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent class="min-w-[160px]">
                  <Menu.RadioGroup
                    value={activeViewId(navigation().groupBy, navigation().show) ?? ""}
                    onChange={(value) => {
                      const view = SAVED_VIEWS.find((item) => item.id === value)

                      if (view) settings.navigation.set({ groupBy: view.groupBy, show: view.show })
                    }}
                  >
                    <For each={SAVED_VIEWS}>
                      {(view) => <Menu.RadioItem value={view.id}>{language.t(view.labelKey)}</Menu.RadioItem>}
                    </For>
                  </Menu.RadioGroup>
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Sub gutter={4} overflowPadding={16} overlap>
              <Menu.SubTrigger
                data-action="navigation-view-groupBy"
                shortcut={groupByLabel(groupBy())}
                class="[&_[data-slot=menu-v2-item-chevron]]:text-v2-icon-icon-muted"
              >
                <span>{language.t("navigation.setting.groupBy.title")}</span>
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent class="min-w-[160px]">
                  <Menu.RadioGroup
                    value={groupBy()}
                    onChange={(value) => {
                      const groupBy = GROUP_BYS.find((item) => item === value)

                      if (groupBy) settings.navigation.set({ groupBy })
                    }}
                  >
                    <For each={groupBysFor(servers())}>
                      {(value) => (
                        <Menu.RadioItem closeOnSelect={false} value={value}>
                          {groupByLabel(value)}
                        </Menu.RadioItem>
                      )}
                    </For>
                  </Menu.RadioGroup>
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Sub gutter={4} overflowPadding={16} overlap>
              <Menu.SubTrigger data-action="navigation-view-groups" class="[&_[data-slot=menu-v2-item-chevron]]:text-v2-icon-icon-muted">
                <span>{language.t("navigation.view.groups")}</span>
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent class="min-w-[172px]">
                  <Menu.CheckboxItem
                    closeOnSelect={false}
                    checked={navigation().groupsVisible}
                    onChange={(on) => settings.navigation.set({ groupsVisible: on })}
                  >
                    {language.t("navigation.setting.groupsVisible.title")}
                  </Menu.CheckboxItem>
                  <Menu.Separator />
                  <Menu.RadioGroup
                    value={navigation().groupSort}
                    onChange={(value) => {
                      const groupSort = GROUP_SORTS.find((item) => item === value)

                      if (groupSort) settings.navigation.set({ groupSort })
                    }}
                  >
                    <For each={GROUP_SORTS}>
                      {(value) => (
                        <Menu.RadioItem closeOnSelect={false} value={value}>
                          {language.t(`navigation.setting.groupSort.${value}`)}
                        </Menu.RadioItem>
                      )}
                    </For>
                  </Menu.RadioGroup>
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Sub gutter={4} overflowPadding={16} overlap>
              <Menu.SubTrigger
                data-action="navigation-view-rowDetails"
                shortcut={rowDetailsLabel(navigation().rowDetails)}
                class="[&_[data-slot=menu-v2-item-chevron]]:text-v2-icon-icon-muted"
              >
                <span>{language.t("navigation.setting.rowDetails.title")}</span>
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent class="min-w-[160px]">
                  <Menu.RadioGroup
                    value={navigation().rowDetails}
                    onChange={(value) => {
                      if (value === "custom") return editLayout()

                      const rowDetails = ROW_DETAILS.find((item) => item === value)

                      if (rowDetails) settings.navigation.set({ rowDetails })
                    }}
                  >
                    <For each={ROW_DETAILS}>
                      {(value) => (
                        <Menu.RadioItem closeOnSelect={value === "custom"} value={value}>
                          {rowDetailsLabel(value)}
                        </Menu.RadioItem>
                      )}
                    </For>
                  </Menu.RadioGroup>
                  <Show when={navigation().rowDetails === "custom"}>
                    <Menu.Separator />
                    <Menu.Item data-action="navigation-view-edit-layout" onSelect={editLayout}>
                      {language.t("navigation.setting.rowDetails.edit")}
                    </Menu.Item>
                  </Show>
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Sub gutter={4} overflowPadding={16} overlap>
              <Menu.SubTrigger
                data-action="navigation-view-sessions"
                shortcut={showLabel(navigation().show)}
                class="[&_[data-slot=menu-v2-item-chevron]]:text-v2-icon-icon-muted"
              >
                <span>{language.t("navigation.view.sessions")}</span>
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent class="min-w-[160px]">
                  <Menu.RadioGroup
                    value={navigation().show}
                    onChange={(value) => {
                      const show = SHOW_WINDOWS.find((item) => item === value)

                      if (show) settings.navigation.set({ show })
                    }}
                  >
                    <For each={SHOW_WINDOWS}>
                      {(value) => (
                        <Menu.RadioItem closeOnSelect={false} value={value}>
                          {showLabel(value)}
                        </Menu.RadioItem>
                      )}
                    </For>
                  </Menu.RadioGroup>
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Sub gutter={4} overflowPadding={16} overlap>
              <Menu.SubTrigger
                data-action="navigation-view-show"
                class="[&_[data-slot=menu-v2-item-chevron]]:text-v2-icon-icon-muted"
              >
                <span>{language.t("navigation.view.show")}</span>
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent class="min-w-[180px]">
                  <For each={TOGGLES}>
                    {(key) => (
                      <Menu.CheckboxItem
                        closeOnSelect={false}
                        checked={navigation()[key]}
                        onChange={(on) => settings.navigation.set({ [key]: on })}
                      >
                        {language.t(`navigation.setting.${key}.title`)}
                      </Menu.CheckboxItem>
                    )}
                  </For>
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Separator />
            <For each={FILTER_KINDS}>
              {(kind) => (
                <Menu.Sub gutter={4} overflowPadding={16} overlap>
                  <Menu.SubTrigger
                    data-action={`navigation-view-filter-${kind}`}
                    class="[&_[data-slot=menu-v2-item-chevron]]:text-v2-icon-icon-muted"
                  >
                    <span>{language.t(`navigation.view.filter.${kind}`)}</span>
                    <span class="ms-auto shrink-0 text-v2-text-text-faint">
                      <Show when={props.filters[kind].length > 0}>{props.filters[kind].length}</Show>
                    </span>
                  </Menu.SubTrigger>
                  <Menu.Portal>
                    <Menu.SubContent class="w-max min-w-[172px] max-w-[280px] !p-0">
                      <MenuScroll class="max-h-[min(20rem,50dvh)]" viewportClass="p-0.5">
                        <For each={filterOptions(kind)}>
                          {(option) => (
                            <Menu.CheckboxItem
                              closeOnSelect={false}
                              checked={props.filters[kind].includes(option.value)}
                              onChange={(on) => props.onFilter(kind, option.value, on)}
                            >
                              <span class="min-w-0 truncate">{option.label}</span>
                            </Menu.CheckboxItem>
                          )}
                        </For>
                      </MenuScroll>
                    </Menu.SubContent>
                  </Menu.Portal>
                </Menu.Sub>
              )}
            </For>
            <Menu.Separator />
            <Menu.Item disabled={filterCount() === 0} onSelect={props.onResetFilters}>
              {language.t("navigation.view.resetFilters")}
            </Menu.Item>
            <Menu.Separator />
            <Menu.Item disabled={props.ungroupedCount === 0} onSelect={props.onDeleteUngrouped}>
              {props.ungroupedCount > 0
                ? language.t("navigation.view.deleteUngrouped.count", { count: props.ungroupedCount })
                : language.t("navigation.view.deleteUngrouped")}
            </Menu.Item>
            <Menu.Item disabled={props.projectlessCount === 0} onSelect={props.onDeleteProjectless}>
              {props.projectlessCount > 0
                ? language.t("navigation.view.deleteProjectless.count", { count: props.projectlessCount })
                : language.t("navigation.view.deleteProjectless")}
            </Menu.Item>
          </MenuScroll>
        </Menu.Content>
      </Menu.Portal>
    </Menu>
  )
}
