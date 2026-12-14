#!/usr/bin/env bun
// The GitHub release body for a version: the workflow head line plus the app changelog entry's
// notes, verbatim. A version without an entry falls back to the bare head line.
import { CHANGELOG } from "../../app/src/shell/titlebar/changelog"

const version = process.argv[2]

if (version === undefined) throw new Error("Usage: bun release-notes.ts <version>")

const head = `SMIOpenCode ${version} for Windows. Unsigned build: SmartScreen may warn on first run.`

const entry = CHANGELOG.find((item) => item.version === version)

if (entry === undefined) {
  console.log(head)
} else {
  console.log(`${head}\n\n**What's new**\n${entry.notes.map((note) => `- ${note}`).join("\n")}`)
}