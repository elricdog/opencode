import { For } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { CHANGELOG } from "./changelog"

export function ChangelogPopover(props: {
  /** Viewport position of the panel's top-right corner, measured from the titlebar button. */
  position: () => { top: number; right: number }
  panelRef: (element: HTMLDivElement) => void
}) {
  const language = useLanguage()

  return (
    <div
      ref={props.panelRef}
      class="titlebar-changelog"
      data-scrollable
      data-floating-overlay=""
      style={{ top: `${props.position().top}px`, right: `${props.position().right}px` }}
    >
      <p class="titlebar-changelog-title">{language.t("titlebar.window.changelog.title")}</p>
      <For each={CHANGELOG}>
        {(entry) => (
          <div class="titlebar-changelog-entry">
            <p class="titlebar-changelog-version">
              <bdi dir="ltr">{entry.version}</bdi>
              <span class="titlebar-changelog-date">
                <bdi dir="ltr">{entry.date}</bdi>
              </span>
            </p>
            <ul class="titlebar-changelog-notes">
              <For each={entry.notes}>{(note) => <li>{note}</li>}</For>
            </ul>
          </div>
        )}
      </For>
    </div>
  )
}