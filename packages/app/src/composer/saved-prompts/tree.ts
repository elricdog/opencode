export type SavedFolderEntry = { name: string; parentId?: string }

export type SavedPromptEntry = { title: string; text: string; folderId?: string }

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

/** Root prompts first, then one group per folder that holds prompts, in record order. A prompt whose folder is gone lands at the root. */
export function promptGroups(
  folders: Record<string, SavedFolderEntry>,
  prompts: Record<string, SavedPromptEntry>,
): PromptGroup[] {
  const root: { id: string; entry: SavedPromptEntry }[] = []
  const byFolder = new Map<string, { id: string; entry: SavedPromptEntry }[]>()

  for (const [id, entry] of Object.entries(prompts)) {
    const folderId = entry.folderId !== undefined && folders[entry.folderId] !== undefined ? entry.folderId : undefined

    if (folderId === undefined) root.push({ id, entry })
    else {
      const rows = byFolder.get(folderId) ?? []
      rows.push({ id, entry })
      byFolder.set(folderId, rows)
    }
  }

  const groups: PromptGroup[] = []

  if (root.length > 0) groups.push({ folderId: undefined, path: "", prompts: root })

  for (const [folderId, rows] of byFolder) {
    groups.push({ folderId, path: folderPath(folders, folderId), prompts: rows })
  }

  return groups
}

export type FolderRow = { id: string; name: string; depth: number; hasChildren: boolean }

/** The root pseudo-row plus every folder depth-first in record order, for the manager's tree. */
export function folderRows(folders: Record<string, SavedFolderEntry>): FolderRow[] {
  const childrenOf = new Map<string | undefined, string[]>()

  for (const [id, entry] of Object.entries(folders)) {
    const parentId = entry.parentId !== undefined && folders[entry.parentId] !== undefined ? entry.parentId : undefined
    const siblings = childrenOf.get(parentId) ?? []
    siblings.push(id)
    childrenOf.set(parentId, siblings)
  }

  const rows: FolderRow[] = []

  const walk = (parentId: string | undefined, depth: number) => {
    for (const id of childrenOf.get(parentId) ?? []) {
      const entry = folders[id]

      if (entry === undefined) continue
      rows.push({ id, name: entry.name, depth, hasChildren: (childrenOf.get(id)?.length ?? 0) > 0 })
      walk(id, depth + 1)
    }
  }

  walk(undefined, 0)

  return rows
}