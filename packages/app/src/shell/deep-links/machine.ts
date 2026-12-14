// `opencode://` links opened with the desktop app:
// - `open-project?directory=<folder>` opens the folder as a project on the app's own server, in a new session.
// - `new-session?directory=<folder>&prompt=<text>` does the same with the prompt typed in, not sent.
// - `session/<id>` opens the session from the app's own server, else the first other server that has it.
// - `open-sessions?directory=<folder>` opens All Sessions scoped to the declared project at the folder.
// - `new-session-setup?directory=<folder>` opens the new-session dialog at the folder.
// URL folder links show their folder and open once the user accepts, one at a time in the order they
// came. Shell menu links (the Windows Explorer right-click) carry a folder the user just chose, so
// they open without asking. A link ready to open before the app can open it (one that started the
// app) waits until it can.

export type FolderDeepLink =
  | { readonly type: "open-project"; readonly directory: string }
  | { readonly type: "new-session"; readonly directory: string; readonly prompt: string | undefined }

export type ShellDeepLink =
  | { readonly type: "open-sessions"; readonly directory: string }
  | { readonly type: "new-session-setup"; readonly directory: string }
  | { readonly type: "import-session"; readonly file: string }

export type SessionDeepLink = { readonly type: "session"; readonly sessionID: string }

export type DeepLink = FolderDeepLink | ShellDeepLink | SessionDeepLink

const isFolderLink = (link: DeepLink): link is FolderDeepLink =>
  link.type === "open-project" || link.type === "new-session"

type DeepLinkConfirm =
  | { readonly status: "idle"; readonly attempt: number }
  | {
      readonly status: "asking"
      readonly attempt: number
      readonly link: FolderDeepLink
      readonly queued: readonly FolderDeepLink[]
    }

type DeepLinkServer =
  | { readonly status: "waiting"; readonly accepted: readonly DeepLink[] }
  | { readonly status: "ready" }

export type DeepLinkState = { readonly confirm: DeepLinkConfirm; readonly server: DeepLinkServer }

export type DeepLinkEvent =
  | { readonly type: "links.received"; readonly urls: readonly string[] }
  | { readonly type: "link.accepted"; readonly attempt: number }
  | { readonly type: "link.declined"; readonly attempt: number }
  | { readonly type: "server.ready" }
  | { readonly type: "server.lost" }

export type DeepLinkEffect =
  | { readonly type: "ask"; readonly attempt: number; readonly link: FolderDeepLink }
  | { readonly type: "open"; readonly link: DeepLink }

export type DeepLinkTransition = { readonly state: DeepLinkState; readonly effects: readonly DeepLinkEffect[] }

const WAITING: DeepLinkServer = { status: "waiting", accepted: [] }

const READY: DeepLinkServer = { status: "ready" }

export const INITIAL_DEEP_LINK_STATE: DeepLinkState = { confirm: { status: "idle", attempt: 0 }, server: WAITING }

export function transitionDeepLinks(state: DeepLinkState, event: DeepLinkEvent): DeepLinkTransition {
  if (event.type === "links.received") {
    const links = event.urls.flatMap((url) => parseDeepLink(url) ?? [])

    if (links.length === 0) return { state, effects: [] }

    const folders = links.filter(isFolderLink)
    const immediate = links.filter((link) => !isFolderLink(link))

    const next =
      folders.length === 0
        ? { state, effects: [] }
        : state.confirm.status === "asking"
          ? {
              state: { ...state, confirm: { ...state.confirm, queued: [...state.confirm.queued, ...folders] } },
              effects: [],
            }
          : ask(state, state.confirm.attempt, folders)

    if (immediate.length === 0) return next

    if (next.state.server.status === "ready") {
      return { state: next.state, effects: [...next.effects, ...immediate.map(open)] }
    }

    const server = { status: "waiting" as const, accepted: [...next.state.server.accepted, ...immediate] }

    return { state: { ...next.state, server }, effects: next.effects }
  }

  if (event.type === "link.accepted" || event.type === "link.declined") {
    if (state.confirm.status !== "asking" || state.confirm.attempt !== event.attempt) return { state, effects: [] }

    const next = ask(state, event.attempt, state.confirm.queued)

    if (event.type === "link.declined") return next

    const link = state.confirm.link

    if (state.server.status === "ready") return { state: next.state, effects: [open(link), ...next.effects] }

    const server = { status: "waiting" as const, accepted: [...state.server.accepted, link] }

    return { state: { ...next.state, server }, effects: next.effects }
  }

  if (event.type === "server.ready") {
    if (state.server.status === "ready") return { state, effects: [] }

    return { state: { ...state, server: READY }, effects: state.server.accepted.map(open) }
  }

  if (state.server.status === "waiting") return { state, effects: [] }

  return { state: { ...state, server: WAITING }, effects: [] }
}

export function parseDeepLink(value: string): DeepLink | undefined {
  if (!URL.canParse(value)) return
  const url = new URL(value)

  if (url.protocol !== "opencode:") return

  if (url.hostname === "session") return parseSessionLink(url)

  if (url.hostname === "import-session") {
    const file = url.searchParams.get("file")

    return file && isLocalPath(file) ? { type: "import-session", file } : undefined
  }

  const directory = url.searchParams.get("directory")

  if (!directory || !isLocalPath(directory)) return

  if (url.hostname === "open-project") return { type: "open-project", directory }

  if (url.hostname === "open-sessions") return { type: "open-sessions", directory }

  if (url.hostname === "new-session-setup") return { type: "new-session-setup", directory }

  if (url.hostname !== "new-session") return

  return { type: "new-session", directory, prompt: url.searchParams.get("prompt") || undefined }
}

// Asks about the first of `links`, or goes idle when there are none.
function ask(state: DeepLinkState, attempt: number, links: readonly FolderDeepLink[]): DeepLinkTransition {
  const link = links[0]

  if (!link) return { state: { ...state, confirm: { status: "idle", attempt } }, effects: [] }

  const confirm = { status: "asking" as const, attempt: attempt + 1, link, queued: links.slice(1) }

  return { state: { ...state, confirm }, effects: [{ type: "ask", attempt: confirm.attempt, link }] }
}

// An absolute path on this computer, for a folder or a file: `/…` or `C:\…`. Not relative (`repo`,
// `~/repo`, `C:repo`, `..` segments), not a share (`\\host\share`, `//host/share`, macOS `/net/<host>`),
// and without control or bidirectional characters, so the dialog shows the path as it opens.
function isLocalPath(path: string) {
  if (/[\u0000-\u001f\u007f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(path)) return false

  if (/^[\\/]{2}/.test(path)) return false

  if (!/^(?:\/|[a-z]:[\\/])/i.test(path)) return false

  const segments = path.split(/[\\/]/)

  if (segments.some((segment) => segment === "." || segment === "..")) return false

  if (path.startsWith("/") && segments[1]?.toLowerCase() === "net") return false

  return true
}

const MAX_SESSION_ID_LENGTH = 256

// One id and nothing else: no traversal (`..`), extra segments or separators, and nothing a link could hide —
// whitespace, control and bidirectional characters are not in the set.
const SESSION_ID_PATTERN = /^ses[A-Za-z0-9._-]+$/

function parseSessionLink(url: URL): SessionDeepLink | undefined {
  const sessionID = url.pathname.slice(1)

  if (sessionID.length > MAX_SESSION_ID_LENGTH) return

  if (sessionID.includes("..") || !SESSION_ID_PATTERN.test(sessionID)) return

  return { type: "session", sessionID }
}

function open(link: DeepLink): DeepLinkEffect {
  return { type: "open", link }
}
