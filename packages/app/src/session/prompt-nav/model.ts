import type { SessionMessageUser } from "@opencode/client/promise"
import { promptPreview, type PromptPreview } from "../prompt-preview"

/**
 * The prompts the rail shows, oldest first: the loaded, visible user messages with display text, deduplicated by
 * id. Reverted and pending prompts never reach here; `visibleUserMessages` already excludes them.
 */
export function selectPromptNavItems(messages: readonly SessionMessageUser[], attachment: string): PromptPreview[] {
  const seen = new Set<string>()
  const items: PromptPreview[] = []

  for (const message of messages) {
    if (seen.has(message.id)) continue
    seen.add(message.id)

    const item = promptPreview(message, attachment)

    if (item.text.trim()) items.push(item)
  }

  return items
}

/**
 * The preview card's text: the prompt with its line breaks kept, cut to `maxLines` lines and `maxChars`
 * characters, with an ellipsis when anything was cut. Whitespace runs inside a line collapse, as in the
 * jump-to-message picker.
 */
export function truncatePromptPreview(text: string, maxLines = 5, maxChars = 320): string {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)

  if (lines.length === 0) return ""

  const truncated = lines.length > maxLines || lines.join("\n").length > maxChars
  const kept = lines.slice(0, maxLines).join("\n")
  const cut = kept.length > maxChars ? kept.slice(0, maxChars).replace(/\s+\S*$/, "").trimEnd() : kept

  return truncated || cut.length < kept.length ? `${cut}…` : cut
}
