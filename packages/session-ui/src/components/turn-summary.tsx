import { createEffect, createMemo, createSignal, Show, useContext } from "solid-js"
import { Portal } from "solid-js/web"
import { createTwoFilesPatch, diffLines } from "diff"
import { createSimpleContext } from "@opencode/ui/context"
import { useI18n } from "@opencode/ui/context/i18n"
import { FileDiff } from "@opencode/schema/file-diff"
import type { SessionMessageAssistant, SessionMessageAssistantTool } from "@opencode/client/promise"
import type { TimelineRow } from "../timeline/timeline-row"
import type { TurnDiffSource } from "../context/data"
import { PatchTool } from "../timeline-next/tools/patch"
import { currentToolInput, currentToolMetadata } from "../message/current-tool-state"
import { changedFileDiff } from "./apply-patch-file"
import { toolInput, toolMetadata } from "../tools/tool-renderer"

export type TurnStats = { thoughts: number; thoughtMs: number; tools: number; toolMs: number }

/** What a finished turn spent on thinking and on tools, counted over its assistant messages. */
export function turnStats(messages: readonly SessionMessageAssistant[]): TurnStats {
  const stats: TurnStats = { thoughts: 0, thoughtMs: 0, tools: 0, toolMs: 0 }

  for (const message of messages) {
    for (const part of message.content) {
      if (part.type === "reasoning") {
        stats.thoughts++

        if (part.time?.completed !== undefined) stats.thoughtMs += Math.max(0, part.time.completed - part.time.created)
      } else if (part.type === "tool") {
        stats.tools++

        if (part.time.completed !== undefined) stats.toolMs += Math.max(0, part.time.completed - part.time.created)
      }
    }
  }

  return stats
}

/** The turn's file changes rebuilt from its edit and write calls, for turns whose snapshots never recorded them. */
export function toolFileDiffs(tools: readonly SessionMessageAssistantTool[]): FileDiff.Info[] {
  return tools.flatMap((tool) => {
    const files = toolMetadata(currentToolMetadata(tool)).files ?? []

    if (files.length > 0) return files.filter((value) => changedFileDiff(value))

    const input = toolInput(currentToolInput(tool))

    if (input.path === undefined) return []

    if (tool.name === "edit" && input.oldString !== undefined && input.newString !== undefined) {
      const changes = diffLines(input.oldString, input.newString)
      const additions = changes.filter((change) => change.added).reduce((total, change) => total + (change.count ?? 0), 0)

      const deletions = changes
        .filter((change) => change.removed)
        .reduce((total, change) => total + (change.count ?? 0), 0)

      return [
        {
          file: input.path,
          patch: createTwoFilesPatch(input.path, input.path, input.oldString, input.newString),
          additions,
          deletions,
          status: "modified" as const,
        },
      ]
    }

    if (tool.name === "write" && input.content)
      return [
        {
          file: input.path,
          patch: createTwoFilesPatch(input.path, input.path, "", input.content),
          additions: input.content.split("\n").length - Number(input.content.endsWith("\n")),
          deletions: 0,
          status: "modified" as const,
        },
      ]

    return []
  })
}

const toolPartsOf = (messages: readonly SessionMessageAssistant[]): SessionMessageAssistantTool[] =>
  messages.flatMap((message) => message.content.filter((part): part is SessionMessageAssistantTool => part.type === "tool"))

/** Where the diff panel sits and how big it is; the host persists it across opens. */
export type TurnPanelGeometry = { x: number; y: number; w: number; h: number; maximized: boolean }

type TurnPanelGeometryStore = {
  get: () => TurnPanelGeometry | undefined
  set: (geometry: TurnPanelGeometry) => void
}

export const { context: TurnPanelGeometryContext, provider: TurnPanelGeometryProvider } = createSimpleContext<
  TurnPanelGeometryStore,
  TurnPanelGeometryStore
>({
  name: "TurnPanelGeometry",
  gate: false,
  init: (input) => input,
})

const useTurnPanelGeometry = () => {
  const provided = useContext(TurnPanelGeometryContext)
  const [fallback, setFallback] = createSignal<TurnPanelGeometry | undefined>(undefined)

  return provided ?? { get: fallback, set: setFallback }
}

const MIN_W = 360

const MIN_H = 240

// The maximized panel clears the 36px title bar and keeps a margin on the other edges.
const MAX_MARGIN = 24

const MAX_TOP = 48

/** One entry per file: the same path edited twice must not list (or count) twice. */
const dedupeFileDiffs = (diffs: readonly FileDiff.Info[]): FileDiff.Info[] => {
  const byPath = new Map<string, FileDiff.Info>()

  for (const diff of diffs) {
    const key = diff.file.replaceAll("\\", "/")
    const existing = byPath.get(key)

    if (!existing || (!existing.patch && diff.patch)) byPath.set(key, diff)
  }

  return [...byPath.values()]
}

/** The end-of-turn summary: what the turn thought and did, with the changed files opening a floating diff panel. */
export function TurnSummaryRow(props: {
  row: TimelineRow.TurnDiff
  messages: () => readonly SessionMessageAssistant[]
  turnDiff: TurnDiffSource | undefined
  sessionID: () => string
  onSizeChange?: () => void
}) {
  const i18n = useI18n()
  const [open, setOpen] = createSignal(false)

  const stats = createMemo(() => turnStats(props.messages()))

  // Turns whose snapshots never recorded the files still name them through their edit and write calls.
  const paths = createMemo(() =>
    props.row.files.length > 0 ? props.row.files : dedupeFileDiffs(toolFileDiffs(toolPartsOf(props.messages()))).map((file) => file.file),
  )

  const duration = (ms: number) => {
    const total = Math.round(ms / 1000)
    const numfmt = new Intl.NumberFormat(i18n.locale())

    return total < 60
      ? i18n.t("ui.message.duration.seconds", { count: numfmt.format(total) })
      : i18n.t("ui.message.duration.minutesSeconds", {
          minutes: numfmt.format(Math.floor(total / 60)),
          seconds: numfmt.format(total % 60),
        })
  }

  return (
    <Show when={stats().thoughts > 0 || stats().tools > 0 || paths().length > 0}>
      <div data-slot="session-turn-summary" class="flex h-6 min-w-0 items-center gap-3 pt-4">
        <Show when={stats().thoughts > 0}>
          <span class="shrink-0 text-13-regular leading-text-compact text-v2-text-text-muted tabular-nums">
            {i18n.plural("ui.turnSummary.thoughts", stats().thoughts)}
            <span aria-hidden="true">{" · "}</span>
            {duration(stats().thoughtMs)}
          </span>
        </Show>
        <Show when={stats().tools > 0}>
          <span class="shrink-0 text-13-regular leading-text-compact text-v2-text-text-muted tabular-nums">
            {i18n.plural("ui.turnSummary.tools", stats().tools)}
            <span aria-hidden="true">{" · "}</span>
            {duration(stats().toolMs)}
          </span>
        </Show>
        <Show when={paths().length > 0}>
          <button
            type="button"
            data-slot="session-turn-summary-files"
            class="shrink-0 text-14-medium leading-text-compact text-v2-text-text-accent underline-offset-2 hover:underline"
            onClick={() => setOpen(true)}
          >
            {i18n.plural("ui.sessionTurn.diffs.changed", paths().length)}
          </button>
        </Show>
      </div>
      <Show when={open()}>
        <TurnDiffPanel
          row={props.row}
          messages={props.messages}
          turnDiff={props.turnDiff}
          sessionID={props.sessionID}
          onSizeChange={props.onSizeChange}
          onClose={() => setOpen(false)}
        />
      </Show>
    </Show>
  )
}

/** The floating panel the files badge opens: the turn's diffs, per file, like an opened edit tool. */
function TurnDiffPanel(props: {
  row: TimelineRow.TurnDiff
  messages: () => readonly SessionMessageAssistant[]
  turnDiff: TurnDiffSource | undefined
  sessionID: () => string
  onSizeChange?: () => void
  onClose: () => void
}) {
  const i18n = useI18n()
  const geometryStore = useTurnPanelGeometry()
  const [openFiles, setOpenFiles] = createSignal<Record<string, boolean>>({})
  let panelRef: HTMLDivElement | undefined

  const viewport = () => ({ w: window.innerWidth, h: window.innerHeight })

  const centered = (): TurnPanelGeometry => {
    const { w, h } = viewport()
    const width = Math.min(640, w - 32)
    const height = Math.min(560, h - 32)

    return { x: Math.round((w - width) / 2), y: Math.round((h - height) / 2), w: width, h: height, maximized: false }
  }

  const clamp = (geometry: TurnPanelGeometry): TurnPanelGeometry => {
    const { w: vw, h: vh } = viewport()
    const w = Math.max(MIN_W, Math.min(geometry.w, vw - 32))
    const h = Math.max(MIN_H, Math.min(geometry.h, vh - 32))

    return { ...geometry, w, h, x: Math.min(Math.max(0, geometry.x), vw - w), y: Math.min(Math.max(0, geometry.y), vh - h) }
  }

  const [geometry, setGeometry] = createSignal(clamp(geometryStore.get() ?? centered()))
  const [restore, setRestore] = createSignal<TurnPanelGeometry | undefined>(undefined)

  const shown = createMemo(() => {
    const current = geometry()

    if (!current.maximized) return current

    const { w, h } = viewport()

    return { x: MAX_MARGIN, y: MAX_TOP, w: w - MAX_MARGIN * 2, h: h - MAX_TOP - MAX_MARGIN, maximized: true }
  })

  const commit = () => geometryStore.set(geometry())

  const toggleMaximize = () => {
    const current = geometry()

    if (current.maximized) {
      const previous = restore() ?? centered()

      setRestore(undefined)
      setGeometry(clamp({ ...previous, maximized: false }))
    } else {
      setRestore({ ...current, maximized: false })
      setGeometry({ ...current, maximized: true })
    }

    commit()
  }

  // Dragging moves the panel, the corner resizes it; both persist once the pointer releases.
  const drag = (event: PointerEvent, apply: (dx: number, dy: number, base: TurnPanelGeometry) => TurnPanelGeometry) => {
    event.preventDefault()

    const start = { x: event.clientX, y: event.clientY }
    const base = geometry()

    const move = (moveEvent: PointerEvent) =>
      setGeometry(clamp(apply(moveEvent.clientX - start.x, moveEvent.clientY - start.y, base)))

    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      commit()
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  createEffect(() => {
    if (!panelRef) return

    // Read the live panel node when the press lands: a re-created panel must still count its own clicks as inside.
    const dismiss = (event: PointerEvent) => {
      const element = panelRef

      if (!element) return

      if (!(event.target instanceof Node) || !element.contains(event.target)) props.onClose()
    }

    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose()
    }

    document.addEventListener("pointerdown", dismiss)
    document.addEventListener("keydown", escape)

    return () => {
      document.removeEventListener("pointerdown", dismiss)
      document.removeEventListener("keydown", escape)
    }
  })

  const turn = () => ({ sessionID: props.sessionID(), from: props.row.from })

  const state = createMemo(() => props.turnDiff?.state(turn()))

  const failed = () => state()?.status === "failed"

  const recorded = createMemo(() => {
    const current = state()

    return current?.status === "ready" ? current.diffs : undefined
  })

  const fallback = createMemo(() => toolFileDiffs(toolPartsOf(props.messages())))

  const files = createMemo(() => dedupeFileDiffs(recorded() ?? fallback()))

  // Loads once per open. A failure settles until the reader retries.
  createEffect(() => props.turnDiff?.load(turn()))

  return (
    <Portal>
      <div
        ref={panelRef}
        data-floating-overlay
        data-slot="session-turn-diff-panel"
        class="fixed z-50 flex flex-col gap-2 rounded-[8px] border border-v2-border-border-base bg-v2-background-bg-layer-01 p-4 shadow-lg"
        style={{ left: `${shown().x}px`, top: `${shown().y}px`, width: `${shown().w}px`, height: `${shown().h}px` }}
      >
        <div
          class="flex cursor-grab items-center justify-between gap-2"
          onPointerDown={(event) => drag(event, (dx, dy, base) => ({ ...base, x: base.x + dx, y: base.y + dy }))}
        >
          <span class="text-14-medium text-v2-text-text-base">{i18n.t("ui.turnSummary.title")}</span>
          <div class="flex items-center gap-3" onPointerDown={(event) => event.stopPropagation()}>
            <Show when={failed()}>
              <button
                type="button"
                data-slot="session-turn-diffs-retry"
                class="text-14-regular text-v2-text-text-accent"
                onClick={() => props.turnDiff?.load(turn())}
              >
                {i18n.t("ui.sessionTurn.diffs.retry")}
              </button>
            </Show>
            <button type="button" class="text-14-regular text-v2-text-text-muted" onClick={toggleMaximize}>
              {i18n.t(geometry().maximized ? "ui.turnSummary.restore" : "ui.turnSummary.maximize")}
            </button>
            <button
              type="button"
              class="text-14-regular text-v2-text-text-muted"
              aria-label={i18n.t("ui.common.close")}
              onClick={props.onClose}
            >
              {i18n.t("ui.common.close")}
            </button>
          </div>
        </div>
        <Show
          when={files().length > 0}
          fallback={
            <span class="text-13-regular leading-text-compact text-v2-text-text-faint py-2">
              {i18n.t("ui.turnSummary.empty")}
            </span>
          }
        >
          <div class="min-h-0 flex-1 overflow-y-auto" data-scrollable>
            <PatchTool
              tool="patch"
              input={{}}
              metadata={{ files: files() }}
              status="completed"
              fileOpen={(path: string) => openFiles()[path] === true}
              onFileOpenChange={(path: string, open: boolean) => setOpenFiles({ ...openFiles(), [path]: open })}
              deferContent
              virtualizeDiff={false}
              onContentRendered={props.onSizeChange}
            />
          </div>
        </Show>
        <button
          type="button"
          aria-label={i18n.t("ui.turnSummary.resize")}
          class="absolute right-1 bottom-1 size-3 cursor-nwse-resize"
          onPointerDown={(event) =>
            drag(event, (dx, dy, base) => ({
              ...base,
              w: Math.max(MIN_W, base.w + dx),
              h: Math.max(MIN_H, base.h + dy),
            }))
          }
        />
      </div>
    </Portal>
  )
}