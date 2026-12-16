import type { ParentProps } from "solid-js"
import { Schema } from "effect"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { Persistence } from "@/runtime/persistence/schema"
import { TurnPanelGeometryProvider, type TurnPanelGeometry } from "@opencode/session-ui/turn-summary"

const GeometryState = Persistence.struct({
  x: Persistence.optional(Schema.Number),
  y: Persistence.optional(Schema.Number),
  w: Persistence.optional(Schema.Number),
  h: Persistence.optional(Schema.Number),
  maximized: Persistence.optional(Schema.Boolean),
})

/** Persists the turn diff panel's geometry across opens; the panel falls back to centered when nothing is stored. */
export function TurnPanelGeometryHost(props: ParentProps) {
  const [store, setStore] = persisted(Persist.global("turn-panel-geometry"), GeometryState, {})

  return (
    <TurnPanelGeometryProvider
      get={() =>
        store.x === undefined
          ? undefined
          : { x: store.x, y: store.y ?? 0, w: store.w ?? 640, h: store.h ?? 560, maximized: store.maximized ?? false }
      }
      set={(geometry: TurnPanelGeometry) =>
        setStore({ x: geometry.x, y: geometry.y, w: geometry.w, h: geometry.h, maximized: geometry.maximized })
      }
    >
      {props.children}
    </TurnPanelGeometryProvider>
  )
}