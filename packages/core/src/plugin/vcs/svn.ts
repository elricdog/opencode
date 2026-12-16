export * as VcsSvnPlugin from "./svn.js"

import { formatPatch, structuredPatch } from "diff"
import path from "path"
import { Effect } from "effect"
import { ChildProcess } from "effect/process"
import { define } from "@opencode/plugin/effect/plugin"
import { FileDiff } from "@opencode/schema/file-diff"
import { FileStatus, Info } from "@opencode/schema/vcs"
import { FSUtil } from "@opencode/util/fs-util"
import { AppProcess } from "@opencode/util/process"
import { Environment } from "../../environment/index.js"
import { Location } from "../../location.js"
import type { Adapter, DiffOptions } from "../../vcs.js"
import { DiffError } from "../../vcs.js"
import { countPatch, emptyPatch, MAX_PATCH_BYTES, MAX_TOTAL_PATCH_BYTES } from "../../vcs/patch.js"

export const Plugin = define({
  id: "opencode.vcs.svn",
  effect: Effect.fn("VcsSvnPlugin")(function* (ctx) {
    const environment = yield* Environment.Service
    if (!environment.local) return
    const location = yield* Location.Service
    // Markerless locations need this definition to serve a Subversion working copy.
    if (location.vcs && location.vcs.type !== "svn") return

    const processes = yield* AppProcess.Service
    const fs = yield* FSUtil.Service
    const adapter = make(processes, fs, {
      directory: location.directory,
      worktree: location.project.directory,
    })

    yield* ctx.vcs.transform((editor) => {
      editor.add({
        id: "svn",
        name: "Subversion",
        info: () => adapter.info(),
        branches: () => Effect.succeed([]),
        status: () => adapter.status(),
        diff: (input) => adapter.diff(input.mode, { context: input.context, base: input.base }),
      })
    })
  }),
})

/**
 * Subversion adapter for the Vcs service. `svn status` lists the working copy's changes; every patch is rebuilt
 * from the BASE revision's content and the working file, since `svn diff`'s own output is not git-format.
 */
function make(
  proc: AppProcess.Interface,
  fs: FSUtil.Interface,
  input: { directory: string; worktree: string },
): Adapter {
  const svn = makeSvn(proc, fs, input.worktree)
  // All commands run from the worktree root (svn prints root-relative paths); this pathspec scopes them.
  const scope = path.relative(input.worktree, input.directory) || "."

  const patchFor = Effect.fnUntraced(function* (item: Item, context: number) {
    const old = item.code === "?" ? "" : (yield* svn.cat(item.file)) ?? ""
    const next = item.code === "D" || item.code === "!" ? "" : (yield* svn.read(item.file)) ?? ""
    if (Buffer.byteLength(old) > MAX_PATCH_BYTES || Buffer.byteLength(next) > MAX_PATCH_BYTES)
      return emptyPatch(item.file)
    return formatPatch(structuredPatch(item.file, item.file, old, next, "", "", { context }))
  })

  const diffAgainst = Effect.fnUntraced(function* (context: number) {
    const items = yield* svn.status(scope)
    const list: FileDiff.Info[] = []
    for (const item of items.toSorted((a, b) => a.file.localeCompare(b.file))) {
      const patch = yield* patchFor(item, context)
      const counts = countPatch(patch)
      list.push({
        file: item.file,
        patch,
        additions: counts.additions,
        deletions: counts.deletions,
        status: item.status,
      })
    }
    return list
  })

  return {
    info: Effect.fn("VcsSvn.info")(function* () {
      const url = yield* svn.url()
      return { branch: { current: branchFromUrl(url), default: "trunk" } } satisfies Info
    }),
    branches: Effect.fn("VcsSvn.branches")(function* () {
      return []
    }),
    status: Effect.fn("VcsSvn.status")(function* () {
      return (yield* diffAgainst(0)).map(
        (item) =>
          ({
            file: item.file,
            additions: item.additions,
            deletions: item.deletions,
            status: item.status,
          }) satisfies FileStatus,
      )
    }),
    diff: Effect.fn("VcsSvn.diff")(function* (mode: string, options?: DiffOptions) {
      if (mode === "working") return yield* diffAgainst(options?.context ?? 3)
      return yield* new DiffError({
        message: "The Subversion provider does not support committed reviews or explicit bases",
      })
    }),
  }
}

type Kind = FileStatus["status"]

interface Item {
  readonly file: string
  readonly code: string
  readonly status: Kind
}

const kind = (code: string): Kind => {
  if (code === "A" || code === "?") return "added"
  if (code === "D" || code === "!") return "deleted"
  return "modified"
}

/** The branch a working copy's URL names: `branches/<x>` and `tags/<x>` win, else the URL's last segment. */
const branchFromUrl = (url: string | undefined) => {
  if (!url) return "trunk"
  const parts = url.split("/").filter(Boolean)
  const index = parts.lastIndexOf("branches") >= 0 ? parts.lastIndexOf("branches") : parts.lastIndexOf("tags")
  if (index >= 0 && parts[index + 1]) return parts[index + 1]!
  return parts.at(-1) ?? "trunk"
}

function makeSvn(proc: AppProcess.Interface, fs: FSUtil.Interface, worktree: string) {
  const run = Effect.fnUntraced(
    function* (args: string[], opts?: { maxOutputBytes?: number }) {
      const result = yield* proc.run(ChildProcess.make("svn", args, { cwd: worktree, extendEnv: true, stdin: "ignore" }), {
        maxOutputBytes: opts?.maxOutputBytes,
      })
      return {
        exitCode: result.exitCode,
        text: () => result.stdout.toString("utf8"),
        truncated: result.stdoutTruncated || result.stderrTruncated,
      }
    },
    Effect.orElseSucceed(() => ({ exitCode: 1, text: () => "", truncated: false })),
  )

  const status = Effect.fn("VcsSvn.statusNames")(function* (scope: string) {
    const result = yield* run(["status", scope], { maxOutputBytes: MAX_TOTAL_PATCH_BYTES })
    if (result.exitCode !== 0) return []
    return result
      .text()
      .split("\n")
      .filter((line) => line.trim() !== "")
      .flatMap((line) => {
        const code = line[0] ?? ""
        const file = line.slice(8).trim()
        if (!file || !code.trim()) return []
        return [{ file, code, status: kind(code) } satisfies Item]
      })
  })

  const cat = Effect.fn("VcsSvn.cat")(function* (file: string) {
    const result = yield* run(["cat", "-r", "BASE", "--", file], { maxOutputBytes: MAX_PATCH_BYTES })
    if (result.exitCode !== 0 || result.truncated) return undefined
    return result.text()
  })

  // The working file's content comes from disk, not from svn.
  const read = Effect.fn("VcsSvn.read")(function* (file: string) {
    return yield* fs
      .readFileString(path.join(worktree, file))
      .pipe(Effect.orElseSucceed(() => undefined))
  })

  const url = Effect.fn("VcsSvn.url")(function* () {
    const result = yield* run(["info", "--show-item", "url"])
    if (result.exitCode !== 0) return undefined
    return result.text().trim() || undefined
  })

  return { status, cat, read, url }
}