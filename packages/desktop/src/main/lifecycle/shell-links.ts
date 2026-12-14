// The Explorer context menu carries the folder as a flag value. The flags become the same deep links
// URLs carry, encoded here so spaces, backslashes and non-ASCII characters survive the trip through
// argv into the URL parser.
const SHELL_FLAGS = {
  "--opencode-open-sessions=": "open-sessions",
  "--opencode-new-session=": "new-session-setup",
} as const

export function shellLinkArguments(argv: readonly string[]): string[] {
  return argv.flatMap((arg) => {
    const entry = Object.entries(SHELL_FLAGS).find(([flag]) => arg.startsWith(flag))
    const directory = entry ? arg.slice(entry[0].length) : undefined

    if (!entry || !directory) return []

    return [`opencode://${entry[1]}?directory=${encodeURIComponent(directory)}`]
  })
}