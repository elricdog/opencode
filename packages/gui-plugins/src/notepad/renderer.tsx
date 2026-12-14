import { createMemo, lazy, onCleanup, Suspense } from "solid-js"
import { Command, createKeyed, type PanelTab, type Plugin } from "@opencode/plugin/gui"
import { BuiltinPanel, onIdle } from "@opencode/plugin/gui/builtin"
import type Notepad from "./index"
import { createNotepad } from "./model"

const setup: Plugin.Setup<typeof Notepad> = (ctx) => {
  const NotepadPanel = lazy(() => import("./panel"))
  onCleanup(onIdle(() => void NotepadPanel.preload()))
  const notepad = createNotepad()
  const sessions = ctx.sessions
  const mounted = createMemo(() => !!sessions.current())

  // One stable tab object; its title stays reactive through the getter.
  const tab: PanelTab = {
    id: "main",
    get title() {
      return ctx.t("tab.title")
    },
  }

  ctx.add(Command, (): Command => ({
    id: "toggle",
    title: ctx.t("command.title"),
    description: ctx.t("command.description"),
    group: ctx.t("command.category.session"),
    section: "session",
    enabled: !ctx.layout.narrow() && mounted(),
    run: () => {
      const session = sessions.current()

      if (!session) return
      ctx.layout.toggle(`${ctx.id}:main`, session)
    },
  }))

  ctx.add(BuiltinPanel, {
    id: "main",
    region: "side",
    list: (input) => input.open.flatMap((id) => (id === "main" ? [tab] : [])),
    render: (props) => {
      createKeyed(() => props.session.key, () => notepad.load(props.session))

      return (
        <Suspense>
          <NotepadPanel notepad={notepad} session={props.session} />
        </Suspense>
      )
    },
  })
}

export default setup