export * as SessionTranscript from "./transcript.js"

import type { SessionInfo, SessionMessageInfo } from "@opencode/client/promise"
import { withTimestampedFallback } from "@opencode/util/session-title-fallback"

/** The transcript markdown every surface exports or emails: prompts, assistant text, reasoning and tools as toggled. */
export function formatSessionTranscript(
  session: SessionInfo,
  messages: SessionMessageInfo[],
  thinking = true,
  tools = true,
) {
  const body = messages.flatMap((message) => {
    if (message.type === "user") return [`## User\n\n${message.text}`]

    if (message.type === "shell")
      return [`## Shell\n\n\`\`\`\n$ ${message.command}\n${message.output?.output ?? ""}\n\`\`\``]

    if (message.type !== "assistant") return []

    const content = message.content.flatMap((item) => {
      if (item.type === "text") return [item.text]

      if (item.type === "reasoning") return thinking ? [`_Thinking:_\n\n${item.text}`] : []

      if (!tools) return []

      const state = item.state
      const input = state.status === "streaming" ? state.input : JSON.stringify(state.input, null, 2)

      const output =
        state.status === "error"
          ? state.error.message
          : state.status === "streaming" || state.status === "running"
            ? ""
            : (state.content ?? [])
                .flatMap((entry) => (entry.type === "text" ? [entry.text] : [entry.name ?? entry.uri]))
                .join("\n")

      return [`**Tool: ${item.name}**\n\n**Input:**\n\`\`\`json\n${input}\n\`\`\`\n\n${output}`]
    })

    if (content.length === 0) return []

    return [`## Assistant\n\n${content.join("\n\n")}`]
  })

  return `# ${withTimestampedFallback(session)}\n\n**Session ID:** ${session.id}\n**Created:** ${new Date(session.time.created).toLocaleString()}\n**Updated:** ${new Date(session.time.updated).toLocaleString()}\n\n---\n\n${body.join("\n\n---\n\n")}\n`
}