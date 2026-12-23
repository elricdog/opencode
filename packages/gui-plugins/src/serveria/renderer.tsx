import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Tooltip } from "@opencode/ui/tooltip"
import { MenuItem, type Plugin } from "@opencode/plugin/gui"
import { Browser } from "@opencode/plugin/gui/browser"
import { BuiltinSlot } from "@opencode/plugin/gui/builtin"
import type Serveria from "./index"

const DEFAULT_URL = "https://serveria.smi2000.net:9090"

/** Strips a trailing /v1 and slashes so an OpenAI endpoint's root page opens. */
function rootURL(base: string): string {
  return base.replace(/\/+$/, "").replace(/\/v1$/, "") || DEFAULT_URL
}

const setup: Plugin.Setup<typeof Serveria> = (ctx) => {
  const browser = ctx.use(Browser)

  /** The session's selected custom OpenAI endpoint root, or the built-in default. */
  const statsURL = (): string => {
    const screen = ctx.screen.current()
    const model = screen?.composer.model()
    const session = ctx.sessions.current()

    if (screen && model && session) {
      const providers = session.server.data.location.provider.list({ directory: session.directory })
      const provider = providers?.findLast((item) => item.id === model.providerID)
      // SAFETY: provider.list entries carry the configured provider options; baseURL is the OpenAI-compatible endpoint.
      const base = (provider as { options?: { baseURL?: string } } | undefined)?.options?.baseURL

      if (base && /^https?:\/\//.test(base)) return rootURL(base)
    }

    return DEFAULT_URL
  }

  const open = () => {
    const session = ctx.sessions.current()

    if (!session) return

    const pane = browser()

    if (pane.status === "active" && pane.value.canOpen(session)) {
      pane.value.open(session, statsURL())

      return
    }

    ctx.system.openExternal(statsURL())
  }

  ctx.add(MenuItem, (): MenuItem | undefined => ({
    menu: "session.panel",
    id: "stats",
    title: ctx.t("title"),
    icon: ctx.icons.stats,
    order: 25,
    run: open,
  }))

  ctx.add(BuiltinSlot, {
    at: "sidebar.footer",
    render: () => (
      <Tooltip value={ctx.t("description")} placement="top">
        <IconButton
          icon={<Icon name={ctx.icons.stats} />}
          size="small"
          variant="ghost-muted"
          label={ctx.t("title")}
          onClick={open}
        />
      </Tooltip>
    ),
  })
}

export default setup