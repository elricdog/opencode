import { createSignal } from "solid-js"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { Switch } from "@opencode/ui/switch"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { DEFAULT_SESSION_EXPORT_OPTIONS, type SessionExportFormat, type SessionExportOptions } from "./export-machine"

const FORMATS: readonly SessionExportFormat[] = ["json", "markdown", "pdf"]

// The switch label is the row's only text; give it the dialog's 13px body metrics instead of the compact 11px default.
const SWITCH_LABEL_CLASS =
  "[&_[data-slot=switch-label]]:text-[13px]! [&_[data-slot=switch-label]]:leading-[var(--line-height-compact)]! [&_[data-slot=switch-label]]:text-v2-text-text-base!"

export function DialogExportOptions(props: { onConfirm: (options: SessionExportOptions) => void }) {
  const dialog = useDialog()
  const language = useLanguage()
  const [options, setOptions] = createSignal(DEFAULT_SESSION_EXPORT_OPTIONS)

  const change = (patch: Partial<SessionExportOptions>) => setOptions({ ...options(), ...patch })

  return (
    <Dialog fit>
      <div class="flex flex-col self-stretch">
        <DialogHeader>
          <DialogTitleGroup title={language.t("dialog.export.title")} />
        </DialogHeader>
        <DialogBody class="flex flex-col gap-4 px-4">
          <div class="flex flex-col gap-2">
            <span class="text-[13px] leading-[var(--line-height-compact)] text-v2-text-text-muted">
              {language.t("dialog.export.format")}
            </span>
            <div class="flex items-center gap-2">
              {FORMATS.map((format) => (
                <Button
                  type="button"
                  variant={options().format === format ? "contrast" : "ghost-muted"}
                  aria-pressed={options().format === format}
                  onClick={() => change({ format })}
                >
                  {language.t(`dialog.export.format.${format}`)}
                </Button>
              ))}
            </div>
          </div>
          <Switch
            checked={options().thinking}
            onChange={(checked) => change({ thinking: checked })}
            class={SWITCH_LABEL_CLASS}
          >
            {language.t("dialog.export.thinking")}
          </Switch>
          <Switch checked={options().tools} onChange={(checked) => change({ tools: checked })} class={SWITCH_LABEL_CLASS}>
            {language.t("dialog.export.tools")}
          </Switch>
          <Switch
            checked={options().sanitize}
            onChange={(checked) => change({ sanitize: checked })}
            class={SWITCH_LABEL_CLASS}
          >
            {language.t("dialog.export.sanitize")}
          </Switch>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" onClick={() => props.onConfirm(options())}>
            {language.t("dialog.export.confirm")}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  )
}