import { createEffect, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import type { InboxEntry } from "@/shell/titlebar/inbox-model"

/** One session's context occupancy: the tokens the model sees now, against its window. */
export type NavigationContextUsage = {
  measured: number
  limit: number
  /** Undefined when the model's window is unknown, so a ring has nothing to draw. */
  percent: number | undefined
}

type Entry =
  | { status: "loading" }
  | { status: "ready"; usage: NavigationContextUsage }
  | { status: "failed" }

/**
 * The context occupancy behind a sidebar row's Context item. One experimental contextUsage call per
 * session, cached until the session moves a step, changes location or is deleted; the render effect
 * reloads whatever the cache no longer holds. A failed or step-less session simply shows nothing.
 */
export function createNavigationContextUsage() {
  const global = useGlobal()
  const servers = useServers()
  const [entries, setEntries] = createStore<Record<string, Entry>>({})
  const inflight = new Set<string>()

  const load = (list: InboxEntry[]) => {
    for (const entry of list) {
      const id = entry.session.id

      if (entries[id] || inflight.has(id)) continue

      inflight.add(id)
      setEntries(id, { status: "loading" })

      void entry.ctx.sdk.api.experimental.session
        .contextUsage({ sessionID: id, topItems: 1, includeText: false })
        .then((info) => {
          if (entries[id]?.status !== "loading") return

          const { measured, limit } = info.window

          setEntries(id, {
            status: "ready",
            usage: { measured, limit, percent: limit > 0 ? Math.round((measured / limit) * 100) : undefined },
          })
        })
        .catch(() => {
          if (entries[id]?.status !== "loading") return

          setEntries(id, { status: "failed" })
        })
        .finally(() => inflight.delete(id))
    }
  }

  const value = (sessionID: string) => {
    const entry = entries[sessionID]

    return entry?.status === "ready" ? entry.usage : undefined
  }

  // A step end moves the occupancy, a move changes the location, a deletion ends it: all three drop the
  // entry so the next render effect reloads it.
  createEffect(() => {
    servers.visible.forEach((conn) => {
      const server = ServerConnection.key(conn)
      const data = global.serverCtx(server)?.data

      if (!data) return

      const drop = (sessionID: string) =>
        setEntries((prev) => {
          if (!prev[sessionID]) return prev

          const next = { ...prev }

          delete next[sessionID]

          return next
        })

      onCleanup(data.on("session.step.ended", (event) => drop(event.data.sessionID)))
      onCleanup(data.on("session.moved", (event) => drop(event.data.sessionID)))
      onCleanup(data.on("session.deleted", (event) => drop(event.data.sessionID)))
    })
  })

  return { load, value }
}
