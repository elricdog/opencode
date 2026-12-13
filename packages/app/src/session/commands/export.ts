import type { SessionInfo, SessionMessageInfo } from "@opencode/client/promise"
import type { ServerApi } from "@/runtime/server/api"
import type { Platform } from "@/runtime/platform/platform"

export type SessionExportData = {
  info: SessionInfo
  messages: SessionMessageInfo[]
}

/** Bounds each request rather than the whole export, so a long history with large media still exports. */
export const EXPORT_REQUEST_TIMEOUT_MS = 60_000

export async function fetchSessionExport(input: {
  sessionID: string
  api: Pick<ServerApi, "session" | "message">
  signal?: AbortSignal
}): Promise<SessionExportData> {
  const signal = () =>
    input.signal
      ? AbortSignal.any([input.signal, AbortSignal.timeout(EXPORT_REQUEST_TIMEOUT_MS)])
      : AbortSignal.timeout(EXPORT_REQUEST_TIMEOUT_MS)

  const [info, first] = await Promise.all([
    input.api.session.get({ sessionID: input.sessionID }, { signal: signal() }),
    input.api.message.list(
      { sessionID: input.sessionID, limit: 200, order: "asc" },
      { mediaRefs: false, signal: signal() },
    ),
  ])

  const pages = [first]

  while (pages.at(-1)?.cursor.next) {
    pages.push(
      await input.api.message.list(
        {
          sessionID: input.sessionID,
          limit: 200,
          cursor: pages.at(-1)!.cursor.next ?? undefined,
        },
        { mediaRefs: false, signal: signal() },
      ),
    )
  }

  return {
    info,
    messages: pages.flatMap((page) => page.data),
  }
}

export function sessionExportFilename(session: { id: string; title?: string; slug?: string }, extension = "json") {
  const name = session.title || session.slug || session.id

  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/gi, "-")
    .slice(0, 250)
    .replace(/^-+|-+$/g, "")

  return `${clean || session.id}.${extension}`
}

export async function saveSessionText(filename: string, text: string, platform: Pick<Platform, "saveFile">) {
  if (!platform.saveFile) {
    const blob = new Blob([text], { type: "text/plain" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    return true
  }

  return platform.saveFile({ defaultPath: filename }, text)
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

const inlineHtml = (value: string) =>
  escapeHtml(value)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/_([^_]+)_/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")

/** The transcript markdown as printable HTML for the PDF export: headings, fences, lists, emphasis, paragraphs. */
export function transcriptHtml(markdown: string, title: string) {
  const body: string[] = []
  let list = false
  let fence = false

  const closeList = () => {
    if (!list) return
    body.push("</ul>")
    list = false
  }

  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) {
      closeList()

      if (fence) body.push("</code></pre>")
      else body.push("<pre><code>")
      fence = !fence
      continue
    }

    if (fence) {
      body.push(escapeHtml(line))
      continue
    }

    if (line.startsWith("### ")) {
      closeList()
      body.push(`<h3>${inlineHtml(line.slice(4))}</h3>`)
      continue
    }

    if (line.startsWith("## ")) {
      closeList()
      body.push(`<h2>${inlineHtml(line.slice(3))}</h2>`)
      continue
    }

    if (line.startsWith("# ")) {
      closeList()
      body.push(`<h1>${inlineHtml(line.slice(2))}</h1>`)
      continue
    }

    if (line.startsWith("- ")) {
      if (!list) {
        body.push("<ul>")
        list = true
      }

      body.push(`<li>${inlineHtml(line.slice(2))}</li>`)
      continue
    }

    if (line.trim() === "") {
      closeList()
      continue
    }

    closeList()
    body.push(`<p>${inlineHtml(line)}</p>`)
  }

  closeList()

  if (fence) body.push("</code></pre>")

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:monospace;font-size:12px;margin:24px}pre{white-space:pre-wrap}h1{font-size:18px}h2{font-size:15px}h3{font-size:13px}</style></head><body>${body.join("\n")}</body></html>`
}

export function downloadSessionExport(filename: string, data: SessionExportData) {
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export async function saveSessionExport(
  filename: string,
  data: SessionExportData,
  platform: Pick<Platform, "saveFile">,
) {
  if (!platform.saveFile) {
    downloadSessionExport(filename, data)

    return true
  }

  return platform.saveFile({ defaultPath: filename }, JSON.stringify(data, null, 2))
}
