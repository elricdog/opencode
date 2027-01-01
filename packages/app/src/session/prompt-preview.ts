import type { SessionMessageUser } from "@opencode/client/promise"
import { readPromptPresentation } from "@/composer/comment-note"
import { parseVoiceDelegation } from "./timeline/voice-delegation"

/** A user prompt reduced to what a picker or a preview card shows: its id, display text and creation time. */
export type PromptPreview = { id: string; text: string; created: number }

/** The display text of a user message, with its attachments, agents, skills and comments folded in as labels. */
export function promptPreview(message: SessionMessageUser, attachment: string): PromptPreview {
  const presentation = readPromptPresentation(message.metadata)

  const text = presentation?.displayText ?? message.text

  const voice = parseVoiceDelegation(text)

  const labels = [
    voice?.framing ?? voice?.instruction ?? text,
    ...(presentation?.attachments ?? []).map((file) => file.name),
    ...(message.files ?? []).filter((file) => !file.mention).map((file) => file.name || attachment),
    ...(message.agents ?? []).filter((agent) => !agent.mention).map((agent) => `@${agent.name}`),
    ...(message.skills ?? []).filter((skill) => !skill.mention).map((skill) => skill.name),
    ...(presentation?.comments ?? []).map((comment) => {
      if (comment.comment) return comment.comment

      if (comment.type === "quote") return comment.text

      if (comment.type === "note") return comment.subject

      return comment.path
    }),
  ]

  return {
    id: message.id,
    text: labels.filter(Boolean).join("\n"),
    created: message.time.created,
  }
}
