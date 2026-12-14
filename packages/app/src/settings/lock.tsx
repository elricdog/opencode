import { Show, createSignal } from "solid-js"
import { Button } from "@opencode/ui/button"
import { Checkbox } from "@opencode/ui/checkbox"
import { Dialog, DialogBody, DialogTitle } from "@opencode/ui/dialog"
import { useDialog } from "@opencode/ui/context/dialog"
import { TextInput } from "@opencode/ui/text-input"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "./model"
import { LOCK_SNOOZE_MS, lockGated, lockVerify } from "./lock-model"

const SettingsLockDialog = (props: { onUnlock: (snooze: boolean) => void }) => {
  const language = useLanguage()
  const settings = useSettings()
  const dialog = useDialog()
  const [password, setPassword] = createSignal("")
  const [snooze, setSnooze] = createSignal(false)
  const [wrong, setWrong] = createSignal(false)

  const confirm = () => {
    if (!lockVerify(password(), settings.general.lockPassword())) {
      setWrong(true)

      return
    }

    props.onUnlock(snooze())
    dialog.close()
  }

  return (
    <Dialog class="settings-lock-dialog" fit>
      <DialogTitle>{language.t("settings.lock.title")}</DialogTitle>
      <DialogBody class="flex flex-col gap-3 px-4 pb-4">
        <span class="text-13-regular leading-[var(--line-height-compact)] text-v2-text-text-muted">
          {language.t("settings.lock.description")}
        </span>
        <TextInput
          type="password"
          value={password()}
          onInput={(event) => {
            setPassword(event.currentTarget.value)
            setWrong(false)
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") confirm()
          }}
          aria-label={language.t("settings.lock.title")}
          placeholder={language.t("settings.lock.placeholder")}
          invalid={wrong()}
          autofocus
        />
        <Show when={wrong()}>
          <span class="text-11-regular leading-[var(--line-height-tight)] text-v2-state-fg-danger" role="alert">
            {language.t("settings.lock.wrong")}
          </span>
        </Show>
        <Checkbox appearance="compact" checked={snooze()} onChange={setSnooze}>
          {language.t("settings.lock.snooze")}
        </Checkbox>
        <div class="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="ghost-muted" onClick={() => dialog.close()}>
            {language.t("common.cancel")}
          </Button>
          <Button type="button" variant="contrast" onClick={confirm}>
            {language.t("settings.lock.unlock")}
          </Button>
        </div>
      </DialogBody>
    </Dialog>
  )
}

/**
 * Gates opening Settings behind the password. Returns the check to run before a navigation: it proceeds at once when
 * the lock is off or snoozed, and otherwise asks in a dialog, running `proceed` only after the right password.
 */
export function useSettingsLock() {
  const settings = useSettings()
  const dialog = useDialog()

  return (proceed: () => void) => {
    if (!lockGated(settings.general.lockPassword(), settings.general.lockSnoozedUntil(), Date.now())) return proceed()

    dialog.show(() => (
      <SettingsLockDialog
        onUnlock={(snooze) => {
          if (snooze) settings.general.setLockSnoozedUntil(Date.now() + LOCK_SNOOZE_MS)

          proceed()
        }}
      />
    ))
  }
}