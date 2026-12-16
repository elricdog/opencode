import { createEffect, createMemo, createSignal, Show } from "solid-js"
import { Portal } from "solid-js/web"
import { createTwoFilesPatch, diffLines } from "diff"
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

/** The end-of-turn summary: what the turn thought and did, with the changed files opening a floating diff panel. */
export function TurnSummaryRow(props: {
  row: TimelineRow.TurnDiff
  messages: () => readonly SessionMessageAssistant[]
  turnDiff: TurnDiffSource | undefined
  sessionID: () => string
  onSizeChange?: () => void
}) {
  const i18n = useI18n()
  const [panel, setPanel] = createSignal<{ left: number; top: number } | undefined>()

  const stats = createMemo(() => turnStats(props.messages()))

  // Turns whose snapshots never recorded the files still name them through their edit and write calls.
  const paths = createMemo(() =>
    props.row.files.length > 0
      ? props.row.files
      : [...new Set(toolFileDiffs(toolPartsOf(props.messages())).map((file) => file.file))],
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

  const openPanel = (anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect()
    const width = Math.min(640, window.innerWidth - 32)

    setPanel({
      left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
      top: Math.max(16, Math.min(rect.bottom + 8, window.innerHeight - 120)),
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
            onClick={(event) => openPanel(event.currentTarget)}
          >
            {i18n.plural("ui.sessionTurn.diffs.changed", paths().length)}
          </button>
        </Show>
      </div>
      <Show when={panel()}>
        {(position) => (
          <TurnDiffPanel
            position={position()}
            row={props.row}
            messages={props.messages}
            turnDiff={props.turnDiff}
            sessionID={props.sessionID}
            onSizeChange={props.onSizeChange}
            onClose={() => setPanel(undefined)}
          />
        )}
      </Show>
    </Show>
  )
}

/** The floating panel the files badge opens: the turn's diffs, per file, like an opened edit tool. */
function TurnDiffPanel(props: {
  position: { left: number; top: number }
  row: TimelineRow.TurnDiff
  messages: () => readonly SessionMessageAssistant[]
  turnDiff: TurnDiffSource | undefined
  sessionID: () => string
  onSizeChange?: () => void
  onClose: () => void
}) {
  const i18n = useI18n()
  const [openFiles, setOpenFiles] = createSignal<Record<string, boolean>>({})

  const turn = () => ({ sessionID: props.sessionID(), from: props.row.from })

  const state = createMemo(() => props.turnDiff?.state(turn()))

  const failed = () => state()?.status === "failed"

  const recorded = createMemo(() => {
    const current = state()

    return current?.status === "ready" ? current.diffs : undefined
  })

  const fallback = createMemo(() => toolFileDiffs(toolPartsOf(props.messages())))
  const files = createMemo(() => recorded() ?? fallback())

  // Loads once per open. A failure settles until the reader retries.
  createEffect(() => props.turnDiff?.load(turn()))

  let panelRef: HTMLDivElement | undefined

  createEffect(() => {
    if (!props.position) return

    const element = panelRef

    if (!element) return

    const dismiss = (event: PointerEvent) => {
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

  const width = Math.min(640, window.innerWidth - 32)

  return (
    <Portal>
      <div
        ref={panelRef}
        data-floating-overlay
        data-slot="session-turn-diff-panel"
        class="fixed z-50 flex max-h-[70vh] w-[640px] max-w-[calc(100vw-32px)] flex-col gap-2 rounded-[8px] border border-v2-border-border-base bg-v2-background-bg-layer-01 p-4 shadow-lg"
        style={{ left: `${props.position.left}px`, top: `${props.position.top}px`, width: `${width}px` }}
      >
      <div class="flex items-center justify-between gap-2">
        <span class="text-14-medium text-v2-text-text-base">{i18n.t("ui.turnSummary.title")}</span>
        <div class="flex items-center gap-3">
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
        <div class="min-h-0 overflow-y-auto">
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
      </div>
    </Portal>
  )
}