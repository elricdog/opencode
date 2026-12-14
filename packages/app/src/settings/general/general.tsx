import { Component, For, Show, createMemo, createSignal } from "solid-js"
import { createMediaQuery } from "@solid-primitives/media"
import { Button } from "@opencode/ui/button"
import { Select } from "@opencode/ui/select"
import { Switch } from "@opencode/ui/switch"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { TextInput } from "@opencode/ui/text-input"
import { FULL_ROLE, ROLE_FEATURES, ROLE_GROUPS, SIMPLE_ROLE } from "@/settings/roles-model"
import { TimelineDetailControl } from "@/settings/timeline-detail"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { ExternalLink } from "@/runtime/platform/external-link"
import { PluginSettingsSections } from "@/runtime/plugin/settings-page-view"
import {
  type BackgroundActivity,
  type FollowUpBehavior,
  type QuestionSubmitKey,
  type TimelineWidth,
  type WorkspaceDefaultDestination,
  useSettings,
} from "@/settings/model"
import { formatKeybind } from "@/shell/commands/command"
import { SettingsList } from "@/settings/list"
import { SettingsRow } from "@/settings/row"
import type { RefineSettings } from "@/composer/refine"
import { useServers } from "@/runtime/server/registry"
import { createShellOptions } from "./behavior"
import { createOptimisticSetting, createWebSearchController, type ShellSettingsController, type WebSearchSettingsController } from "./controllers"
import { NavigationSettingsSection } from "@/shell/navigation/settings-page"
import { InterfaceModeSetting } from "./interface-mode"
import "@/settings/settings.css"

const AutoApprovePermissionsSetting: Component = () => {
  const language = useLanguage()
  const settings = useSettings()

  return (
    <SettingsRow
      title={language.t("command.permissions.autoaccept.enable")}
      description={language.t("settings.permissions.autoAccept.default.description")}
    >
      <div data-action="settings-auto-accept-permissions">
        <Switch
          checked={settings.permissions.autoApproveDefault()}
          onChange={(checked) => settings.permissions.setAutoApproveDefault(checked)}
        />
      </div>
    </SettingsRow>
  )
}

/** The app-level enhanced-prompt defaults: what a session's Utilities menu starts from before it overrides them. */
const RefineDefaultsSection: Component = () => {
  const language = useLanguage()
  const settings = useSettings()
  const defaults = settings.refine.defaults

  const set = (patch: Partial<RefineSettings>) => settings.refine.setDefaults({ ...defaults(), ...patch })

  const row = (
    dataAction: string,
    title: string,
    description: string,
    checked: boolean,
    disabled: boolean,
    onChange: (checked: boolean) => void,
  ) => (
    <SettingsRow title={title} description={description}>
      <div data-action={dataAction}>
        <Switch checked={checked} disabled={disabled} onChange={onChange} />
      </div>
    </SettingsRow>
  )

  const modeRow = (mode: keyof RefineSettings["modes"], dataAction: string, title: string, description: string) =>
    row(
      dataAction,
      title,
      description,
      defaults().modes[mode],
      !defaults().enabled,
      (checked) => set({ modes: { ...defaults().modes, [mode]: checked } }),
    )

  return (
    <div class="settings-section">
      <h3 class="settings-section-title">{language.t("settings.refine.section.title")}</h3>
      <SettingsList>
        {row(
          "settings-refine-enabled",
          language.t("dialog.refine.enable"),
          language.t("dialog.refine.enable.desc"),
          defaults().enabled,
          false,
          (checked) => set({ enabled: checked }),
        )}
        {row(
          "settings-refine-combined",
          language.t("dialog.refine.combined"),
          language.t("dialog.refine.combined.desc"),
          defaults().combined,
          !defaults().enabled,
          (checked) => set({ combined: checked }),
        )}
        {modeRow("fix-language", "settings-refine-fix", language.t("dialog.refine.fix"), language.t("dialog.refine.fix.desc"))}
        {modeRow(
          "rephrase-context",
          "settings-refine-rephrase",
          language.t("dialog.refine.rephrase"),
          language.t("dialog.refine.rephrase.desc"),
        )}
        {modeRow(
          "translate-en",
          "settings-refine-translate",
          language.t("dialog.refine.translate"),
          language.t("dialog.refine.translate.desc"),
        )}
      </SettingsList>
    </div>
  )
}

const WorkspaceDestinationSetting: Component = () => {
  const language = useLanguage()
  const settings = useSettings()

  const options = createMemo((): { value: WorkspaceDefaultDestination; label: string }[] => [
    { value: "last-used", label: language.t("settings.workspaces.default.lastUsed") },
    { value: "local", label: language.t("settings.workspaces.default.local") },
    { value: "new", label: language.t("settings.workspaces.default.new") },
  ])

  return (
    <SettingsRow
      title={language.t("settings.workspaces.default.title")}
      description={language.t("settings.workspaces.default.description")}
    >
      <Select
        data-action="settings-workspace-destination"
        options={options()}
        current={options().find((option) => option.value === settings.workspaces.defaultDestination())}
        value={(option) => option.value}
        label={(option) => option.label}
        placement="bottom-end"
        gutter={6}
        onSelect={(option) => option && settings.workspaces.setDefaultDestination(option.value)}
      />
    </SettingsRow>
  )
}

/** The password that gates opening Settings; empty turns the lock off. */
const SettingsLockSection: Component = () => {
  const language = useLanguage()
  const settings = useSettings()
  const [draft, setDraft] = createSignal(settings.general.lockPassword())

  const save = () => settings.general.setLockPassword(draft())

  return (
    <div class="settings-section">
      <h3 class="settings-section-title">{language.t("settings.lock.section.title")}</h3>
      <SettingsList>
        <SettingsRow
          title={language.t("settings.lock.row.title")}
          description={language.t("settings.lock.row.description")}
        >
          <div data-action="settings-lock-password" class="flex items-center gap-2">
            <TextInput
              type="password"
              value={draft()}
              onInput={(event) => setDraft(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") save()
              }}
              onBlur={save}
              aria-label={language.t("settings.lock.row.title")}
              placeholder={language.t("settings.lock.row.placeholder")}
            />
          </div>
        </SettingsRow>
      </SettingsList>
    </div>
  )
}

/** The ServerIA key the background service reads for the session repository, mail and docs. */
const ServeriaSection: Component = () => {
  const language = useLanguage()
  const settings = useSettings()
  const [visible, setVisible] = createSignal(false)

  return (
    <div class="settings-section">
      <h3 class="settings-section-title">{language.t("settings.serveria.section.title")}</h3>
      <SettingsList>
        <SettingsRow
          title={language.t("settings.serveria.row.title")}
          description={language.t("settings.serveria.row.description")}
        >
          <div data-action="settings-serveria-key" class="flex items-center gap-2">
            {/* Bound straight to the store: a draft signal would miss the hydration that lands after mount. */}
            <TextInput
              type={visible() ? "text" : "password"}
              value={settings.general.serveriaApiKey()}
              onInput={(event) => settings.general.setServeriaApiKey(event.currentTarget.value)}
              aria-label={language.t("settings.serveria.row.title")}
              placeholder={language.t("settings.serveria.row.placeholder")}
              trailing={
                <IconButton
                  type="button"
                  variant="ghost-muted"
                  size="small"
                  icon={<Icon name={visible() ? "outline-eye-slash" : "eye"} />}
                  aria-label={language.t(visible() ? "settings.serveria.row.hide" : "settings.serveria.row.show")}
                  onClick={() => setVisible((value) => !value)}
                />
              }
            />
          </div>
        </SettingsRow>
      </SettingsList>
    </div>
  )
}

/** The "Rols" catalog: pick a built-in or saved role, or toggle features by hand into a custom one. */
const RolesSection: Component = () => {
  const language = useLanguage()
  const settings = useSettings()
  const roles = settings.roles
  const [name, setName] = createSignal("")

  const active = roles.active
  const presets = roles.presetNames

  const save = () => {
    const value = name().trim()

    if (!value) return
    roles.savePreset(value)
    setName("")
  }

  const pickerButton = (id: string, label: string) => (
    <button
      type="button"
      data-action={`roles-preset-${id}`}
      aria-pressed={active() === id}
      class={`rounded-[4px] px-2 py-1 text-13-regular leading-[var(--line-height-compact)] ${
        active() === id ? "bg-v2-overlay-simple-overlay-hover text-v2-text-text-base" : "text-v2-text-text-muted"
      }`}
      onClick={() => roles.applyPreset(id)}
    >
      {label}
    </button>
  )

  return (
    <div class="settings-section">
      <h3 class="settings-section-title">{language.t("settings.roles.section.title")}</h3>
      <span class="text-13-regular leading-[var(--line-height-base)] text-v2-text-text-muted">
        {language.t("settings.roles.section.description")}
      </span>
      <div class="flex flex-wrap items-center gap-1">
        {pickerButton(SIMPLE_ROLE, language.t("settings.roles.preset.simple"))}
        {pickerButton(FULL_ROLE, language.t("settings.roles.preset.full"))}
        <For each={presets()}>
          {(preset) => (
            <span class="flex items-center">
              {pickerButton(preset, preset)}
              <button
                type="button"
                data-action={`roles-preset-delete-${preset}`}
                aria-label={language.t("settings.roles.delete")}
                class="flex size-5 items-center justify-center rounded-[4px] text-v2-icon-icon-muted hover:bg-v2-overlay-simple-overlay-hover"
                onClick={() => roles.deletePreset(preset)}
              >
                <Icon name="trash" size="small" />
              </button>
            </span>
          )}
        </For>
        <Show when={active() === undefined}>
          <span class="px-2 text-13-regular leading-[var(--line-height-compact)] text-v2-text-text-faint">
            {language.t("settings.roles.preset.custom")}
          </span>
        </Show>
      </div>
      <div class="flex items-center gap-2">
        <TextInput
          type="text"
          value={name()}
          onInput={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") save()
          }}
          aria-label={language.t("settings.roles.save")}
          placeholder={language.t("settings.roles.save.placeholder")}
          class="max-w-[240px]"
        />
        <Button type="button" variant="ghost-muted" onClick={save}>
          {language.t("settings.roles.save")}
        </Button>
      </div>
      <For each={ROLE_GROUPS}>
        {(group) => (
          <div class="flex flex-col gap-1">
            <h4 class="text-11-regular leading-[var(--line-height-tight)] text-v2-text-text-faint">
              {language.t(`settings.roles.group.${group}`)}
            </h4>
            <div class="flex flex-col gap-1 py-1">
              <For each={ROLE_FEATURES.filter((feature) => feature.group === group)}>
                {(feature) => (
                  <div class="flex items-center justify-between gap-2" data-action={`roles-feature-${feature.key}`}>
                    <span class="text-13-regular leading-[var(--line-height-compact)] text-v2-text-text-base">
                      {language.t(`settings.roles.feature.${feature.key}`)}
                    </span>
                    <Switch checked={roles.enabled(feature.key)} onChange={(on) => roles.setEnabled(feature.key, on)} />
                  </div>
                )}
              </For>
            </div>
          </div>
        )}
      </For>
    </div>
  )
}

export const ShellSetting: Component<{ controller: ShellSettingsController }> = (props) => {
  const language = useLanguage()

  const options = createMemo(() =>
    createShellOptions({
      shells: props.controller.shells(),
      current: props.controller.current(),
    }),
  )

  return (
    <SettingsRow
      title={language.t("settings.general.row.shell.title")}
      description={language.t("settings.general.row.shell.description")}
    >
      <Select
        data-action="settings-shell"
        options={options()}
        current={options().find((option) => option.value === props.controller.current()) ?? options()[0]}
        placement="bottom-end"
        gutter={6}
        value={(option) => option.id}
        label={(option) => {
          if (option.id === "auto") return language.t("settings.general.row.shell.autoDefault")

          if (!option.terminalOnly) return option.name

          return `${option.name} (${language.t("settings.general.row.shell.terminalOnly")})`
        }}
        onSelect={(option) => option && props.controller.select(option.value)}
      />
    </SettingsRow>
  )
}

const FollowUpBehaviorSetting: Component = () => {
  const language = useLanguage()
  const settings = useSettings()

  const options = createMemo((): { value: FollowUpBehavior; label: string }[] => [
    { value: "queue", label: language.t("settings.general.row.followUpBehavior.queue") },
    { value: "steer", label: language.t("settings.general.row.followUpBehavior.steer") },
  ])

  return (
    <SettingsRow
      title={language.t("settings.general.row.followUpBehavior.title")}
      description={language.t("settings.general.row.followUpBehavior.description", {
        keybind: formatKeybind("mod+enter", language.t),
      })}
    >
      <Select
        data-action="settings-follow-up-behavior"
        options={options()}
        current={options().find((option) => option.value === settings.general.followUpBehavior())}
        value={(option) => option.value}
        label={(option) => option.label}
        placement="bottom-end"
        gutter={6}
        onSelect={(option) => option && settings.general.setFollowUpBehavior(option.value)}
      />
    </SettingsRow>
  )
}

const QuestionSubmitKeySetting: Component = () => {
  const language = useLanguage()
  const settings = useSettings()

  const options = createMemo((): { value: QuestionSubmitKey; label: string }[] => [
    { value: "enter", label: formatKeybind("enter", language.t) },
    { value: "mod+enter", label: formatKeybind("mod+enter", language.t) },
  ])

  return (
    <SettingsRow
      title={language.t("settings.general.row.questionSubmitKey.title")}
      description={language.t("settings.general.row.questionSubmitKey.description", {
        keybind: formatKeybind(settings.general.questionSubmitKey() === "enter" ? "shift+enter" : "enter", language.t),
      })}
    >
      <Select
        data-action="settings-question-submit-key"
        options={options()}
        current={options().find((option) => option.value === settings.general.questionSubmitKey())}
        value={(option) => option.value}
        label={(option) => option.label}
        placement="bottom-end"
        gutter={6}
        onSelect={(option) => option && settings.general.setQuestionSubmitKey(option.value)}
      />
    </SettingsRow>
  )
}

const WebSearchSetting: Component<{ controller: WebSearchSettingsController }> = (props) => {
  const language = useLanguage()

  const options = createMemo(() => [
    ...props.controller.providers().map((provider) => ({ value: provider.id, label: provider.name })),
    { value: "random", label: language.t("settings.general.row.webSearch.random") },
    { value: "disable", label: language.t("settings.general.row.webSearch.disable") },
  ])

  return (
    <SettingsRow
      title={language.t("settings.general.row.webSearch.title")}
      description={language.t("settings.general.row.webSearch.description")}
    >
      <Select
        data-action="settings-web-search"
        options={options()}
        current={options().find((option) => option.value === props.controller.current()) ?? options()[0]}
        value={(option) => option.value}
        label={(option) => option.label}
        placement="bottom-end"
        gutter={6}
        onSelect={(option) => option && props.controller.select(option.value)}
      />
    </SettingsRow>
  )
}

const BackgroundActivitySetting = () => {
  const language = useLanguage()
  const settings = useSettings()

  const options = createMemo((): { value: BackgroundActivity; label: string }[] => [
    { value: "off", label: language.t("settings.timeline.row.backgroundActivity.off") },
    { value: "left", label: language.t("settings.timeline.row.backgroundActivity.left") },
    { value: "center", label: language.t("settings.timeline.row.backgroundActivity.center") },
    { value: "right", label: language.t("settings.timeline.row.backgroundActivity.right") },
  ])

  return (
    <SettingsRow
      title={language.t("settings.timeline.row.backgroundActivity.title")}
      description={language.t("settings.timeline.row.backgroundActivity.description")}
    >
      <Select
        data-action="settings-background-activity"
        aria-label={language.t("settings.timeline.row.backgroundActivity.title")}
        options={options()}
        current={options().find((option) => option.value === settings.general.backgroundActivity())}
        value={(option) => option.value}
        label={(option) => option.label}
        placement="bottom-end"
        gutter={6}
        onSelect={(option) => option && settings.general.setBackgroundActivity(option.value)}
      />
    </SettingsRow>
  )
}

const TimelineWidthSetting = () => {
  const language = useLanguage()
  const settings = useSettings()

  const options = createMemo((): { value: TimelineWidth; label: string }[] => [
    { value: "focused", label: language.t("settings.timeline.row.width.focused") },
    { value: "comfortable", label: language.t("settings.timeline.row.width.comfortable") },
    { value: "wide", label: language.t("settings.timeline.row.width.wide") },
  ])

  return (
    <SettingsRow
      title={language.t("settings.timeline.row.width.title")}
      description={language.t("settings.timeline.row.width.description")}
    >
      <Select
        data-action="settings-timeline-width"
        aria-label={language.t("settings.timeline.row.width.title")}
        options={options()}
        current={options().find((option) => option.value === settings.general.timelineWidth())}
        value={(option) => option.value}
        label={(option) => option.label}
        placement="bottom-end"
        gutter={6}
        onSelect={(option) => option && settings.general.setTimelineWidth(option.value)}
      />
    </SettingsRow>
  )
}

const LanguageSetting = () => {
  const language = useLanguage()

  const options = createMemo(() =>
    language.locales.map((locale) => ({
      value: locale,
      label: language.label(locale),
    })),
  )

  return (
    <SettingsRow
      title={language.t("settings.general.row.language.title")}
      description={language.t("settings.general.row.language.description")}
    >
      <Select
        data-action="settings-language"
        options={options()}
        placement="bottom-end"
        gutter={6}
        current={options().find((option) => option.value === language.locale())}
        value={(option) => option.value}
        label={(option) => option.label}
        onSelect={(option) => option && language.setLocale(option.value)}
      />
    </SettingsRow>
  )
}

export const SettingsGeneral: Component = () => {
  const language = useLanguage()
  const platform = usePlatform()
  const settings = useSettings()
  // Settings is global: no current server context wraps it, so the web search row targets
  // the first visible connection instead of throwing outside a ServerProvider.
  const servers = useServers()
  const webSearch = createWebSearchController(createMemo(() => servers.visible[0] ?? servers.list[0]))
  const mobile = createMediaQuery("(max-width: 767px)")
  const desktop = createMemo(() => platform.platform === "desktop")
  const linux = createMemo(() => platform.platform === "desktop" && platform.os === "linux")

  const pinchZoom = createOptimisticSetting({
    source: () => (desktop() && "getPinchZoomEnabled" in platform) || undefined,
    initial: false,
    initialMeta: undefined,
    load: async () => ({ value: (await platform.getPinchZoomEnabled?.()) ?? false, meta: undefined }),
    write: (checked) => platform.setPinchZoomEnabled?.(checked),
  })

  const spellcheck = createOptimisticSetting({
    source: () => (desktop() && "getSpellcheckEnabled" in platform) || undefined,
    initial: true,
    initialMeta: undefined,
    load: async () => ({ value: (await platform.getSpellcheckEnabled?.()) ?? true, meta: undefined }),
    write: (checked) => platform.setSpellcheckEnabled?.(checked),
  })

  const smoothScrolling = createOptimisticSetting({
    source: () => (linux() && "getSmoothScrollingEnabled" in platform) || undefined,
    initial: true,
    initialMeta: undefined,
    load: async () => ({ value: (await platform.getSmoothScrollingEnabled?.()) ?? true, meta: undefined }),
    write: (checked) => platform.setSmoothScrollingEnabled?.(checked),
  })

  const keepServiceRunning = createOptimisticSetting({
    source: () => (desktop() && "getKeepServiceRunning" in platform) || undefined,
    initial: true,
    initialMeta: undefined,
    load: async () => ({ value: (await platform.getKeepServiceRunning?.()) ?? true, meta: undefined }),
    write: (checked) => platform.setKeepServiceRunning?.(checked),
  })

  const GeneralSection = () => (
    <div class="settings-section">
      <h3 class="settings-section-title">{language.t("settings.general.section.general")}</h3>
      <SettingsList>
        <Show when={!settings.general.newNavigation()}>
          <InterfaceModeSetting />
        </Show>
        <LanguageSetting />

        <WorkspaceDestinationSetting />
        <AutoApprovePermissionsSetting />
        <WebSearchSetting controller={webSearch} />

        <SettingsRow
          title={language.t("settings.general.row.showCustomAgents.title")}
          description={language.t("settings.general.row.showCustomAgents.description")}
        >
          <div data-action="settings-show-custom-agents">
            <Switch
              checked={settings.general.showCustomAgents()}
              onChange={(checked) => settings.general.setShowCustomAgents(checked)}
            />
          </div>
        </SettingsRow>

        <FollowUpBehaviorSetting />

        <SettingsRow
          title={language.t("settings.general.row.sharedSidePanel.title")}
          description={language.t("settings.general.row.sharedSidePanel.description")}
        >
          <div data-action="settings-shared-side-panel">
            <Switch
              checked={settings.general.sharedSidePanel()}
              onChange={(checked) => settings.general.setSharedSidePanel(checked)}
            />
          </div>
        </SettingsRow>

        <Show when={!settings.general.questionComposer()}>
          <QuestionSubmitKeySetting />
        </Show>

        <Show when={desktop()}>
          <SettingsRow
            title={language.t("settings.general.row.pinchZoom.title")}
            description={language.t("settings.general.row.pinchZoom.description")}
          >
            <div data-action="settings-pinch-zoom">
              <Switch checked={pinchZoom.value()} onChange={pinchZoom.select} />
            </div>
          </SettingsRow>
          <SettingsRow
            title={language.t("settings.general.row.spellcheck.title")}
            description={language.t("settings.general.row.spellcheck.description")}
          >
            <div data-action="settings-spellcheck">
              <Switch checked={spellcheck.value()} onChange={spellcheck.select} />
            </div>
          </SettingsRow>
          <SettingsRow
            title={language.t("settings.general.row.keepServiceRunning.title")}
            description={language.t("settings.general.row.keepServiceRunning.description")}
          >
            <div data-action="settings-keep-service-running">
              <Switch checked={keepServiceRunning.value()} onChange={keepServiceRunning.select} />
            </div>
          </SettingsRow>
        </Show>

        <Show when={linux()}>
          <SettingsRow
            title={language.t("settings.general.row.smoothScrolling.title")}
            description={language.t("settings.general.row.smoothScrolling.description")}
          >
            <div data-action="settings-smooth-scrolling">
              <Switch checked={smoothScrolling.value()} onChange={smoothScrolling.select} />
            </div>
          </SettingsRow>
        </Show>

        <PluginSettingsSections page="general" section="general" />

        <Show when={mobile()}>
          <SettingsRow
            title={language.t("settings.general.row.mobileTitlebarBottom.title")}
            description={language.t("settings.general.row.mobileTitlebarBottom.description")}
          >
            <div data-action="settings-mobile-titlebar-bottom">
              <Switch
                checked={settings.general.mobileTitlebarPosition() === "bottom"}
                onChange={(checked) => settings.general.setMobileTitlebarPosition(checked ? "bottom" : "top")}
              />
            </div>
          </SettingsRow>
        </Show>
      </SettingsList>
    </div>
  )

  return (
    <>
      <div class="settings-tab-header">
        <div class="settings-tab-header-row">
          <div class="flex flex-col gap-1">
            <h2 class="settings-tab-title">{language.t("settings.tab.preferences")}</h2>
            <span class="text-11-regular text-v2-text-text-muted">
              {language.t("settings.preferences.description")}
            </span>
          </div>
          <div class="settings-tab-header-actions">
            <ExternalLink
              data-action="settings-help-feedback"
              href="https://opencode.ai/desktop-feedback"
              class="inline-flex items-center gap-1.5 text-13-regular text-v2-text-text-muted no-underline hover:text-v2-text-text-base hover:underline"
            >
              {language.t("settings.helpFeedback")}
              <Icon name="arrow-up-right" size="small" />
            </ExternalLink>
          </div>
        </div>
      </div>
      <div class="settings-tab-body settings-tab-body--sectioned">
        <GeneralSection />

        <SettingsLockSection />

        <ServeriaSection />

        <RolesSection />

        <RefineDefaultsSection />

        <Show when={settings.general.newNavigation()}>
          <NavigationSettingsSection />
        </Show>

        <section class="settings-section" aria-label={language.t("settings.timeline.title")}>
          <h3 class="settings-section-title">{language.t("settings.timeline.title")}</h3>
          <SettingsList>
            <div class="border-b-[0.5px] border-v2-border-border-base py-5">
              <TimelineDetailControl
                value={settings.general.timelineDetail()}
                onChange={settings.general.setTimelineDetail}
              />
            </div>
            <TimelineWidthSetting />
            <BackgroundActivitySetting />
            <SettingsRow
              title={language.t("settings.timeline.row.foldUserMessages.title")}
              description={language.t("settings.timeline.row.foldUserMessages.description")}
            >
              <div data-action="settings-fold-user-messages">
                <Switch
                  checked={settings.general.foldUserMessages()}
                  onChange={(checked) => settings.general.setFoldUserMessages(checked)}
                  hideLabel
                >
                  {language.t("settings.timeline.row.foldUserMessages.title")}
                </Switch>
              </div>
            </SettingsRow>
            <SettingsRow
              title={language.t("settings.timeline.row.turnDiffs.title")}
              description={language.t("settings.timeline.row.turnDiffs.description")}
            >
              <div data-action="settings-show-turn-diffs">
                <Switch
                  checked={settings.general.showTurnDiffs()}
                  onChange={(checked) => settings.general.setShowTurnDiffs(checked)}
                />
              </div>
            </SettingsRow>
            <SettingsRow
              title={language.t("settings.timeline.row.wrapCodeBlocks.title")}
              description={language.t("settings.timeline.row.wrapCodeBlocks.description")}
            >
              <div data-action="settings-wrap-code-blocks">
                <Switch
                  checked={settings.general.wrapCodeBlocks()}
                  onChange={(checked) => settings.general.setWrapCodeBlocks(checked)}
                />
              </div>
            </SettingsRow>
          </SettingsList>
        </section>

        <PluginSettingsSections page="general" />
      </div>
    </>
  )
}
