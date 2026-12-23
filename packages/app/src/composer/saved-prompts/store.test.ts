import { expect, test } from "bun:test"
import { deleteFolderFrom, folderAncestors, folderPath, folderRows, promptGroups } from "./tree"

const folders = {
  work: { name: "Work" },
  templates: { name: "Templates", parentId: "work" },
  personal: { name: "Personal" },
}

const prompts = {
  root: { title: "Root prompt", text: "root" },
  inWork: { title: "Work prompt", text: "work", folderId: "work" },
  inTemplates: { title: "Template", text: "tpl", folderId: "templates" },
}

test("folderPath joins the ancestor chain root down to the folder", () => {
  expect(folderAncestors(folders, "templates")).toEqual(["work"])
  expect(folderPath(folders, "templates")).toBe("Work / Templates")
  expect(folderPath(folders, "personal")).toBe("Personal")
})

test("deleting a folder promotes its child folders and prompts to the deleted folder's parent", () => {
  const next = deleteFolderFrom(folders, prompts, "work")

  expect(next.folders.templates).toEqual({ name: "Templates" })
  expect(next.prompts.inWork.folderId).toBeUndefined()
  // Siblings and unrelated entries stay untouched.
  expect(next.folders.personal).toEqual({ name: "Personal" })
  expect(next.prompts.inTemplates.folderId).toBe("templates")
  expect(next.prompts.root.title).toBe("Root prompt")
})

test("deleting a nested folder promotes its contents one level, not to the root", () => {
  const next = deleteFolderFrom(folders, prompts, "templates")

  expect(next.folders.templates).toBeUndefined()
  expect(next.prompts.inTemplates.folderId).toBe("work")
})

test("promptGroups lists root prompts first, then one group per folder that holds prompts", () => {
  const groups = promptGroups(folders, prompts)

  expect(groups.map((group) => group.path)).toEqual(["", "Work", "Work / Templates"])
  expect(groups[0]?.prompts.map((row) => row.id)).toEqual(["root"])
  expect(groups[1]?.folderId).toBe("work")
  expect(groups[2]?.prompts.map((row) => row.entry.title)).toEqual(["Template"])
})

test("a prompt whose folder is gone groups at the root", () => {
  const groups = promptGroups(folders, { orphan: { title: "Orphan", text: "", folderId: "missing" } })

  expect(groups).toHaveLength(1)
  expect(groups[0]?.folderId).toBeUndefined()
  expect(groups[0]?.prompts.map((row) => row.id)).toEqual(["orphan"])
})

test("folderRows walks the tree depth-first with depths and child flags", () => {
  const rows = folderRows(folders)

  expect(rows).toEqual([
    { id: "work", name: "Work", depth: 0, hasChildren: true },
    { id: "templates", name: "Templates", depth: 1, hasChildren: false },
    { id: "personal", name: "Personal", depth: 0, hasChildren: false },
  ])
})

test("a folder cycle stops the walk instead of looping forever", () => {
  const cyclic = { a: { name: "A", parentId: "b" }, b: { name: "B", parentId: "a" } }

  expect(folderRows(cyclic)).toEqual([])
  expect(folderAncestors(cyclic, "a")).toEqual(["b"])
})