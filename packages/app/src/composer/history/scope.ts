/** What the composer's arrow-key recall draws from: the open session, its group, its project, or every session. */
export const PROMPT_HISTORY_SCOPES = ["session", "group", "project", "all"] as const

export type PromptHistoryScopeChoice = (typeof PROMPT_HISTORY_SCOPES)[number]