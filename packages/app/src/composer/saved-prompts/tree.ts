export type SavedFolderEntry = { name: string; parentId?: string; order?: number }

export type SavedPromptEntry = { title: string; text: string; folderId?: string; order?: number }

/** The folder ids from the root down to `id`, excluding it: the path a group label shows. A cycle stops at the first repeat. */
export function folderAncestors(folders: Record<string, SavedFolderEntry>, id: string): string[] {
  const chain: string[] = []
  const seen = new Set([id])
  let current = folders[id]?.parentId

  while (current !== undefined && folders[current] !== undefined && !seen.has(current)) {
    chain.unshift(current)
    seen.add(current)
    current = folders[current].parentId
  }

  return chain
}

export function folderPath(folders: Record<string, SavedFolderEntry>, id: string): string {
  return [...folderAncestors(folders, id), id]
    .flatMap((folderId) => {
      const name = folders[folderId]?.name ?? ""

      return name === "" ? [] : [name]
    })
    .join(" / ")
}

/** The folder a prompt really sits in: a dangling folderId reads as the root. */
export function promptFolderKey(entry: SavedPromptEntry, folders: Record<string, SavedFolderEntry>): string {
  return entry.folderId !== undefined && folders[entry.folderId] !== undefined ? entry.folderId : ""
}

/** The parent a folder really sits under: a dangling parentId reads as the root. */
export function folderParentKey(entry: SavedFolderEntry, folders: Record<string, SavedFolderEntry>): string {
  return entry.parentId !== undefined && folders[entry.parentId] !== undefined ? entry.parentId : ""
}

/** Display order of entries without an explicit `order`: record position breaks ties stably. */
function byOrder<T extends { order?: number }>(ids: readonly string[], records: Record<string, T>): string[] {
  return [...ids].sort((a, b) => (records[a]?.order ?? 0) - (records[b]?.order ?? 0))
}

/** The prompt ids in `folderKey` ("" for the root), in display order. */
export function promptSiblingIds(
  prompts: Record<string, SavedPromptEntry>,
  folders: Record<string, SavedFolderEntry>,
  folderKey: string,
): string[] {
  const ids = Object.entries(prompts)
    .filter(([, entry]) => promptFolderKey(entry, folders) === folderKey)
    .map(([id]) => id)

  return byOrder(ids, prompts)
}

/** The folder ids under `parentKey` ("" for the root), in display order. */
export function folderSiblingIds(folders: Record<string, SavedFolderEntry>, parentKey: string): string[] {
  const ids = Object.entries(folders)
    .filter(([, entry]) => folderParentKey(entry, folders) === parentKey)
    .map(([id]) => id)

  return byOrder(ids, folders)
}

/** The new sibling sequence after moving `movedId` by `delta`, or null when it already sits at that edge. */
export function shiftedSiblingIds(ids: readonly string[], movedId: string, delta: -1 | 1): string[] | null {
  const from = ids.indexOf(movedId)
  const to = from + delta

  if (from < 0 || to < 0 || to >= ids.length) return null

  const next = [...ids]
  next.splice(from, 1)
  next.splice(to, 0, movedId)

  return next
}

/** Sequential orders for a sibling sequence: every move rewrites the whole group, so one source of truth stays. */
export function withFolderOrder(ids: readonly string[], folders: Record<string, SavedFolderEntry>) {
  const next = { ...folders }

  ids.forEach((id, index) => {
    next[id] = { ...next[id], order: index }
  })

  return next
}

export function withPromptOrder(ids: readonly string[], prompts: Record<string, SavedPromptEntry>) {
  const next = { ...prompts }

  ids.forEach((id, index) => {
    next[id] = { ...next[id], order: index }
  })

  return next
}

export type FolderPrompts = { folders: Record<string, SavedFolderEntry>; prompts: Record<string, SavedPromptEntry> }

/** Deleting a folder promotes its child folders and prompts to the deleted folder's own parent. */
export function deleteFolderFrom(folders: Record<string, SavedFolderEntry>, prompts: Record<string, SavedPromptEntry>, id: string): FolderPrompts {
  const parentId = folders[id]?.parentId
  const nextFolders: Record<string, SavedFolderEntry> = {}

  for (const [folderId, entry] of Object.entries(folders)) {
    if (folderId === id) continue
    nextFolders[folderId] = entry.parentId === id ? { ...entry, parentId } : entry
  }

  const nextPrompts: Record<string, SavedPromptEntry> = {}

  for (const [promptId, entry] of Object.entries(prompts)) {
    nextPrompts[promptId] = entry.folderId === id ? { ...entry, folderId: parentId } : entry
  }

  return { folders: nextFolders, prompts: nextPrompts }
}

export type PromptGroup = {
  folderId: string | undefined
  path: string
  prompts: readonly { id: string; entry: SavedPromptEntry }[]
}

/** Root prompts first, then one group per folder that holds prompts in tree order. */
export function promptGroups(
  folders: Record<string, SavedFolderEntry>,
  prompts: Record<string, SavedPromptEntry>,
): PromptGroup[] {
  const groups: PromptGroup[] = []
  const root = promptSiblingIds(prompts, folders, "").map((id) => ({ id, entry: prompts[id] }))

  if (root.length > 0) groups.push({ folderId: undefined, path: "", prompts: root })

  for (const row of folderRows(folders)) {
    const rows = promptSiblingIds(prompts, folders, row.id).map((id) => ({ id, entry: prompts[id] }))

    if (rows.length > 0) groups.push({ folderId: row.id, path: folderPath(folders, row.id), prompts: rows })
  }

  return groups
}

export type FolderRow = { id: string; name: string; depth: number; hasChildren: boolean; index: number; count: number }

/** Every folder depth-first in display order, for the manager's tree. */
export function folderRows(folders: Record<string, SavedFolderEntry>): FolderRow[] {
  const rows: FolderRow[] = []

  const walk = (parentKey: string, depth: number) => {
    const ids = folderSiblingIds(folders, parentKey)

    ids.forEach((id, index) => {
      rows.push({ id, name: folders[id]?.name ?? "", depth, hasChildren: folderSiblingIds(folders, id).length > 0, index, count: ids.length })
      walk(id, depth + 1)
    })
  }

  walk("", 0)

  return rows
}