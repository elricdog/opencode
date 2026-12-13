import type { ToolCatalogEntry } from "@opencode/client/promise"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { For, Show, type JSX } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"

const placementLabels = {
  direct: "settings.tools.placement.direct",
  codemode: "settings.tools.placement.codemode",
  pinned: "settings.tools.placement.pinned",
} as const

function modeLabel(entry: ToolCatalogEntry) {
  if (entry.modes.build && entry.modes.plan) return "settings.tools.mode.both"

  if (entry.modes.build) return "settings.tools.mode.build"

  if (entry.modes.plan) return "settings.tools.mode.plan"

  return "settings.tools.mode.none"
}

function Detail(props: { label: string; value: string; mono?: boolean }) {
  return (
    <div class="settings-tools-detail-field">
      <span class="settings-tools-detail-label">{props.label}</span>
      <span class={props.mono ? "font-mono" : undefined}>{props.value}</span>
    </div>
  )
}

function DetailSchema(props: { label: string; value: unknown }): JSX.Element {
  return (
    <div class="settings-tools-detail-field settings-tools-detail-schema">
      <span class="settings-tools-detail-label">{props.label}</span>
      <pre class="font-mono">
        <code>{JSON.stringify(props.value, null, 2)}</code>
      </pre>
    </div>
  )
}

export function DialogToolDetails(props: { entries: readonly ToolCatalogEntry[] }) {
  const language = useLanguage()
  const names = () => props.entries.map((entry) => entry.name).join(", ")

  return (
    <Dialog size="large" variant="settings">
      <DialogHeader>
        <DialogTitleGroup
          title={language.t("settings.tools.details.title")}
          description={<span class="font-mono">{names()}</span>}
        />
      </DialogHeader>
      <DialogBody class="settings-tools-details" data-scrollable>
        <For each={props.entries}>
          {(entry) => (
            <section class="settings-tools-detail-entry">
              <h3 class="settings-tools-detail-name font-mono">{entry.name}</h3>
              <Detail label={language.t("settings.tools.detail.description")} value={entry.description} />
              <Show when={entry.codemodeDescription}>
                {(value) => (
                  <Detail label={language.t("settings.tools.detail.codemodeDescription")} value={value()} />
                )}
              </Show>
              <Show when={entry.namespace}>
                {(value) => <Detail label={language.t("settings.tools.detail.namespace")} value={value()} mono />}
              </Show>
              <Detail label={language.t("settings.tools.detail.permissionAction")} value={entry.permissionAction} mono />
              <Detail
                label={language.t("settings.tools.detail.placement")}
                value={language.t(placementLabels[entry.placement])}
              />
              <Detail label={language.t("settings.tools.detail.modes")} value={language.t(modeLabel(entry))} />
              <Show when={entry.disabled}>
                <Detail label={language.t("settings.tools.detail.disabled")} value={language.t("settings.tools.disabled")} />
              </Show>
              <Show when={entry.freeform}>
                <DetailSchema label={language.t("settings.tools.detail.freeform")} value={entry.freeform} />
              </Show>
              <DetailSchema label={language.t("settings.tools.detail.inputSchema")} value={entry.inputSchema} />
              <Show when={entry.outputSchema}>
                {(value) => <DetailSchema label={language.t("settings.tools.detail.outputSchema")} value={value()} />}
              </Show>
            </section>
          )}
        </For>
      </DialogBody>
    </Dialog>
  )
}