import { AppProcess } from "@opencode/util/process"
import { Duration, Effect } from "effect"
import { ChildProcess } from "effect/process"
import net from "node:net"

export * as PortOwner from "./port-owner"

// Best effort: names the process listening on a TCP port so a failed bind can say who holds it.
// Windows has no lsof; netstat and tasklist name the listener the same way.
export const describe = Effect.fnUntraced(function* (
  port: number,
  hostname?: string,
  timeout: Duration.Input = "1 second",
) {
  const appProcess = yield* AppProcess.Service
  const run = (command: string, args: ReadonlyArray<string>, maxOutputBytes = 4096) =>
    appProcess
      .run(ChildProcess.make(command, args, { stdin: "ignore", killSignal: "SIGKILL" }), {
        timeout,
        maxOutputBytes,
      })
      .pipe(
        Effect.map((result) => (result.exitCode === 0 ? result.stdout.toString("utf8").trim() : "")),
        Effect.orElseSucceed(() => ""),
      )
  if (process.platform === "win32") {
    // netstat lists every connection, so the buffer has to hold the whole table to reach the port's line.
    const pid = listeningPid(yield* run("netstat", ["-ano"], 1_000_000), port, hostname)

    if (pid === undefined) return undefined

    const image = (yield* run("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"])).split(",")[0]

    return image === undefined || image.startsWith("INFO") ? `PID ${pid}` : `PID ${pid} (${image.replace(/"/g, "")})`
  }
  const pid = listeners(yield* run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fpn"])).find((listener) =>
    matches(listener.address, hostname),
  )?.pid
  if (pid === undefined) return undefined
  const command = (yield* run("ps", ["-o", "command=", "-p", pid])).replace(/\s+/g, " ")
  if (!command) return `PID ${pid}`
  return `PID ${pid} (${command.length > 200 ? command.slice(0, 199) + "…" : command})`
})

/** The pid of the LISTENING socket on `port` in `netstat -ano` output, honoring the hostname filter. */
function listeningPid(output: string, port: number, hostname?: string): number | undefined {
  for (const line of output.split("\n")) {
    const fields = line.trim().split(/\s+/)

    // State names stay English in every netstat locale; TCPv6 lines carry the IPv6 sockets.
    if ((fields[0] !== "TCP" && fields[0] !== "TCPv6") || fields[3] !== "LISTENING") continue

    const local = fields[1] ?? ""
    const cut = local.lastIndexOf(":")

    if (cut < 0 || Number(local.slice(cut + 1)) !== port) continue

    if (!matches(local.slice(0, cut).replace(/^\[(.*)\]$/, "$1"), hostname)) continue

    const pid = Number(fields[4])

    if (Number.isInteger(pid) && pid > 0) return pid
  }
  return undefined
}

function listeners(output: string) {
  const found: { pid: string; address: string }[] = []
  let pid: string | undefined
  for (const line of output.split("\n")) {
    if (line.startsWith("p")) pid = /^\d+$/.test(line.slice(1)) ? line.slice(1) : undefined
    if (line.startsWith("n") && pid !== undefined)
      found.push({ pid, address: line.slice(1, line.lastIndexOf(":")).replace(/^\[(.*)\]$/, "$1") })
  }
  return found
}

// lsof shows wildcard listeners as `*`, netstat as `0.0.0.0` or `::`; those also hold the port for any address.
function matches(address: string, hostname: string | undefined) {
  const host = hostname?.replace(/^\[(.*)\]$/, "$1")
  if (host === undefined || net.isIP(host) === 0 || host === "0.0.0.0" || host === "::") return true
  return address === "*" || address === "0.0.0.0" || address === "::" || address === host
}