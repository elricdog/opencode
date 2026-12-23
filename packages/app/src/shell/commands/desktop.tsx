import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useCommand, type CommandOption } from "./command"

export const exportLogsCommand = { id: "logs.export" }

export const exitCommand = { id: "app.exit" }

export const openConfigLocationCommand = { id: "app.openConfigLocation" }

export function DesktopCommands() {
  const command = useCommand()
  const language = useLanguage()
  const platform = usePlatform()
  const dialog = useDialog()

  command.register("desktop", () => {
    const commands: CommandOption[] = []

    if (platform.platform !== "desktop") return commands

    if (platform.exportDebugLogs)
      commands.push({
        ...exportLogsCommand,
        title: language.t("command.logs.export"),
        category: language.t("command.category.settings"),
        onSelect: () => void platform.exportDebugLogs?.(),
      })

    // The menu's Exit asks for confirmation first: a full stop also takes the background service down.
    if (platform.exit)
      commands.push({
        ...exitCommand,
        title: language.t("desktop.menu.exit"),
        category: language.t("command.category.settings"),
        onSelect: () =>
          void dialog.push(() => (
            <DialogConfirmExit
              title={language.t("desktop.exit.confirm.title")}
              description={language.t("desktop.exit.confirm.description")}
              action={language.t("desktop.exit.confirm.action")}
              onConfirm={() => void platform.exit?.()}
            />
          )),
      })

    if (platform.openConfigLocation)
      commands.push({
        ...openConfigLocationCommand,
        title: language.t("desktop.menu.openConfigLocation"),
        category: language.t("command.category.settings"),
        onSelect: () => void platform.openConfigLocation?.(),
      })

    return commands
  })

  return null
}

function DialogConfirmExit(props: { title: string; description: string; action: string; onConfirm: () => void }) {
  const dialog = useDialog()
  const language = useLanguage()

  const confirm = () => {
    if (dialog.closing) return
    dialog.close()
    props.onConfirm()
  }

  return (
    <Dialog fit>
      <DialogHeader hideClose>
        <DialogTitleGroup title={props.title} description={props.description} />
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" autofocus disabled={dialog.closing} onClick={() => dialog.close()}>
          {language.t("common.cancel")}
        </Button>
        <Button variant="neutral" disabled={dialog.closing} onClick={confirm}>
          {props.action}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
