import { createMemo, createSignal, For, Show, type Accessor } from "solid-js"
import type { SessionMessageUser } from "@opencode/client/promise"
import { useLanguage } from "@/runtime/i18n/language"
import { getRelativeTime } from "@/shell/time"
import { selectPromptNavItems, truncatePromptPreview } from "./model"
import "./prompt-nav.css"

/**
 * One dot per sent prompt, down the right edge of the session. Hovering or focusing a dot shows that prompt's
 * text in the single shared preview card; clicking a dot jumps to the prompt. Only the loaded, visible prompts
 * get a dot, so a dot always lands on a row that is already in the transcript.
 */
export function SessionPromptNav(props: {
  messages: Accessor<readonly SessionMessageUser[]>
  activeID: Accessor<string | undefined>
  onJump: (id: string) => void
}) {
  const language = useLanguage()
  const [hoveredID, setHoveredID] = createSignal<string | undefined>()

  const items = createMemo(() => selectPromptNavItems(props.messages(), language.t("common.attachment")))
  const hovered = createMemo(() => items().find((item) => item.id === hoveredID()))

  const clear = () => setHoveredID(undefined)

  return (
    <Show when={items().length > 1}>
      <nav
        data-slot="session-prompt-nav"
        aria-label={language.t("session.promptNav.label")}
        class="pointer-events-none absolute end-3 top-1/2 z-40 -translate-y-1/2"
        onPointerLeave={clear}
        onKeyDown={(event) => {
          if (event.key === "Escape") clear()
        }}
      >
        <Show when={hovered()}>
          {(item) => (
            <div
              data-slot="session-prompt-nav-preview"
              aria-hidden="true"
              style={{ top: `${((items().findIndex((entry) => entry.id === item().id) + 0.5) / items().length) * 100}%` }}
            >
              <p dir="auto">{truncatePromptPreview(item().text)}</p>
              <time dateTime={new Date(item().created).toISOString()}>
                {getRelativeTime(new Date(item().created).toISOString(), language.t, language.intl())}
              </time>
            </div>
          )}
        </Show>
        <div data-slot="session-prompt-nav-dots" class="pointer-events-auto">
          <For each={items()}>
            {(item) => (
              <button
                type="button"
                data-slot="session-prompt-nav-dot"
                data-active={props.activeID() === item.id || undefined}
                data-hovered={hoveredID() === item.id || undefined}
                aria-label={language.t("session.promptNav.goToPrompt", {
                  prompt: item.text.replace(/\s+/g, " ").trim(),
                })}
                aria-current={props.activeID() === item.id ? "true" : undefined}
                onPointerEnter={() => setHoveredID(item.id)}
                onFocus={() => setHoveredID(item.id)}
                onBlur={clear}
                onClick={() => props.onJump(item.id)}
              >
                <span data-slot="session-prompt-nav-glyph" aria-hidden="true" />
              </button>
            )}
          </For>
        </div>
      </nav>
    </Show>
  )
}
