import { For } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { CHANGELOG } from "./changelog"

export function ChangelogPopover() {
  const language = useLanguage()

  return (
    <div class="titlebar-changelog" data-scrollable>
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