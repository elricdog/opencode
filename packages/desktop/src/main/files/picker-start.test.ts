import { expect, test } from "bun:test"
import path from "node:path"
import { pickerStarts } from "./picker-start"

const home = path.resolve("home", "me")

const project = path.resolve("work", "project")

const remembered = path.resolve("mem", "last")

test.each([
  {
    name: "no request opens at home, never the system's default",
    requested: undefined,
    save: false,
    remembered: undefined,
    starts: [{ check: home, use: home }],
  },
  {
    name: "a blank request is no folder",
    requested: "  ",
    save: false,
    remembered: undefined,
    starts: [{ check: home, use: home }],
  },
  {
    name: "a relative request is no folder",
    requested: path.join("relative", "folder"),
    save: false,
    remembered: undefined,
    starts: [{ check: home, use: home }],
  },
  {
    name: "an explicit folder is tried first, then home",
    requested: project,
    save: false,
    remembered: undefined,
    starts: [
      { check: project, use: project },
      { check: home, use: home },
    ],
  },
  {
    name: "a save picker checks the suggested file's folder and keeps its name at home",
    requested: path.join(project, "notes.txt"),
    save: true,
    remembered: undefined,
    starts: [
      { check: project, use: path.join(project, "notes.txt") },
      { check: home, use: path.join(home, "notes.txt") },
    ],
  },
  {
    name: "a save picker opens in the remembered folder carrying the suggested name",
    requested: "notes.txt",
    save: true,
    remembered,
    starts: [
      { check: remembered, use: path.join(remembered, "notes.txt") },
      { check: home, use: path.join(home, "notes.txt") },
    ],
  },
  {
    name: "a save picker without a remembered folder still suggests the name at home",
    requested: "notes.txt",
    save: true,
    remembered: undefined,
    starts: [{ check: home, use: path.join(home, "notes.txt") }],
  },
  {
    name: "an open picker prefers the remembered folder",
    requested: undefined,
    save: false,
    remembered,
    starts: [
      { check: remembered, use: remembered },
      { check: home, use: home },
    ],
  },
  {
    name: "an open picker places the remembered folder before the requested one",
    requested: project,
    save: false,
    remembered,
    starts: [
      { check: remembered, use: remembered },
      { check: project, use: project },
      { check: home, use: home },
    ],
  },
  {
    name: "a relative remembered folder is no folder",
    requested: "notes.txt",
    save: true,
    remembered: path.join("relative", "mem"),
    starts: [{ check: home, use: path.join(home, "notes.txt") }],
  },
])("$name", ({ requested, save, remembered: rememberedFolder, starts }) => {
  expect(pickerStarts(requested, home, save, rememberedFolder)).toEqual(starts)
})
