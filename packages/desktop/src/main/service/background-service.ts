import { app } from "electron"
import type { Endpoint } from "@opencode/client/service"
import { Context, Effect, FileSystem, Layer, Option, Path, Schema } from "effect"
import { SidecarChanged } from "../../shared/ipc-rpc/events"
import { CHANNEL } from "../constants"
import { emitIpcEvent } from "../ipc-events"
import { ApplicationLifecycle } from "../lifecycle"
import { stopsService } from "../lifecycle/machine"
import { Shutdown } from "../lifecycle/shutdown"
import { getRendererWindows } from "../windows"
import { DesktopStorage } from "../storage"
import { BackgroundServiceMachine } from "./background-service-machine"
import { cleanStages } from "./cli-stages"
import { keptStages, serviceVersion, shouldRetryEnsure } from "./cli-version"
import { DesktopCli } from "./desktop-cli"
import { getKeepServiceRunning } from "./keep-running"
import { ServiceOptions } from "./service-options"
import { SidecarCredentials } from "./sidecar-credentials"
import { channelServiceFile } from "./service-file"
import { takeSidecarProbe } from "./sidecar-probe"

export * as BackgroundService from "./background-service"

const RegisteredService = Schema.Struct({ version: Schema.optional(Schema.String) })

export interface Interface {
  readonly connection: Effect.Effect<SidecarCredentials.Data>
  readonly reconnect: Effect.Effect<SidecarCredentials.Data>
}

export class Service extends Context.Service<Service, Interface>()("opencode/desktop/BackgroundService") {}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const context = yield* Effect.context<
      FileSystem.FileSystem | Path.Path | DesktopCli.Service | DesktopStorage.Service
    >()

    const lifecycle = yield* ApplicationLifecycle.Service
    const shutdown = yield* Shutdown.Service

    const machine = yield* BackgroundServiceMachine.make({
      probe: probe().pipe(Effect.provide(context)),
      ensure: (mode) => ensure(mode).pipe(Effect.provide(context)),
      publish: (data) => {
        SidecarCredentials.set(data)
        // Every window moves its requests and event stream to the new origin, not only the one that reconnected.
        const event = new SidecarChanged({ url: data.url })
        getRendererWindows().forEach((win) => emitIpcEvent(win.webContents, event))
      },
    })

    // The service outlives the app unless the user turned that off or the quit is a full stop. A relaunch or an update
    // handoff keeps it either way: the next app adopts it, or replaces it when its version differs.
    const remove = yield* shutdown.add({
      stop: Effect.suspend(() =>
        stopsService(lifecycle.state(), getKeepServiceRunning())
          ? machine.dispose.pipe(Effect.andThen(stop()), Effect.provide(context))
          : Effect.void,
      ),
      resume: Effect.void,
    })

    yield* Effect.addFinalizer(() => Effect.sync(remove))

    return Service.of({ connection: machine.connection, reconnect: machine.reconnect })
  }),
)

// A compatible service the entry module already found is adopted at once; the machine still verifies it with
// `ensure("initial")` (which also completes a terminal handoff), off the renderer's path.
const probe = Effect.fn("BackgroundService.probe")(function* () {
  const service = yield* Effect.promise(takeSidecarProbe)

  if (!service) return undefined
  const setup = yield* prepare("initial")

  return (yield* adopt(setup, service, true)).credentials
})

const ensure = Effect.fn("BackgroundService.ensure")(function* (mode: BackgroundServiceMachine.ConnectMode) {
  const runFork = Effect.runForkWith(yield* Effect.context<FileSystem.FileSystem | Path.Path>())
  const setup = yield* prepare(mode)

  const run = (version = setup.version) =>
    setup.client.Service.ensure(
      ServiceOptions.ensure({
        ...setup,
        version,
        onStart: (reason, previousVersion) =>
          runFork(
            Effect.logInfo("v2 CLI background service starting", {
              reason,
              previousVersion,
              env: Object.keys(setup.env ?? {}),
            }),
          ),
      }),
    )

  const service = yield* Effect.tryPromise(() =>
    run().catch((error) => {
      if (!shouldRetryEnsure(setup.version, error instanceof Error ? error.message : String(error))) throw error

      return run(setup.cli.version)
    }),
  )

  const ready = yield* adopt(setup, service, false)

  // Only packaged and isolated builds run a staged copy; any other binary sits in the source tree.
  // Keep both the bundled stage and the running server's stage so its executable stays on disk. This runs only
  // once `Service.ensure` settled which server runs, never for a probed one it may still replace.
  if (mode === "initial" && (app.isPackaged || setup.isolated) && setup.cli.binary && ready.runningVersion)
    runFork(
      cleanStages(setup.cli.binary, { keep: keptStages(setup.cli.version, ready.runningVersion) }).pipe(
        Effect.catch((error) => Effect.logError("failed to clean staged v2 CLIs", { error })),
      ),
    )

  return ready.credentials
})

const stop = Effect.fn("BackgroundService.stop")(function* () {
  const reuse = !app.isPackaged && process.env.OPENCODE_DESKTOP_REUSE_SERVER === "1"

  // A reused development server belongs to whoever started it.
  if (reuse) return
  const client = yield* Effect.promise(() => import("@opencode/client/service"))
  yield* Effect.logInfo("stopping v2 background service on quit")
  yield* Effect.tryPromise(() => client.Service.stop({ file: serviceFile(false), pty: "clear" })).pipe(
    Effect.catch((error) => Effect.logError("failed to stop v2 background service on quit", { error })),
  )
})

const prepare = Effect.fn("BackgroundService.prepare")(function* (mode: BackgroundServiceMachine.ConnectMode) {
  yield* Effect.logInfo("starting v2 background service")
  const desktopCli = yield* DesktopCli.Service
  const storage = yield* DesktopStorage.Service
  const reuse = !app.isPackaged && process.env.OPENCODE_DESKTOP_REUSE_SERVER === "1"
  const isolated = !app.isPackaged && !reuse && process.env.OPENCODE_DESKTOP_ISOLATED_SERVER === "1"
  const cli = yield* desktopCli.resolve
  const version = reuse ? undefined : serviceVersion({ channel: CHANNEL, isolated, mode, version: cli.version })

  if (isolated) process.env.XDG_STATE_HOME = app.getPath("userData")
  const client = yield* Effect.promise(() => import("@opencode/client/service"))

  const file = serviceFile(reuse)
  // The prod channel roots config, state and data under userData in configure(); the spawn inherits it.
  const env = yield* ServiceOptions.env(file ?? client.fallback())
  // Settings live in the `default.dat` namespace under `settings.v3`, the name the renderer's
  // platform storage persists them with; `items("Settings")` would always come back empty.
  const stored = yield* Effect.sync(() => storage.state.items("default.dat").items["settings.v3"])
  const settingsKey = serveriaKey(stored)

  // The key file is the service's fallback for spawns that predate the settings key, so it must
  // exist whenever the settings hold one, not only after a settings edit rewrites it.
  if (settingsKey !== undefined) {
    const fs = yield* FileSystem.FileSystem
    const p = yield* Path.Path
    const keyFile = p.join(ServiceOptions.configDirectory(), "serveria-api-key")

    yield* fs.makeDirectory(p.dirname(keyFile), { recursive: true })

    const current = yield* fs.readFileString(keyFile).pipe(Effect.option)

    if (Option.getOrUndefined(current) !== settingsKey) yield* fs.writeFileString(keyFile, settingsKey)
  }

  return {
    cli,
    client,
    file,
    isolated,
    version,
    // The settings key covers machines without the OS variable; the OS variable wins when set.
    env: settingsKey && process.env.SERVERIA_API_KEY === undefined ? { ...env, SERVERIA_API_KEY: settingsKey } : env,
  }
})

const ServeriaSettings = Schema.Struct({
  general: Schema.Struct({ serveriaApiKey: Schema.optional(Schema.String) }),
})

function serveriaKey(stored: string | undefined) {
  if (stored === undefined) return undefined

  return Option.getOrUndefined(Schema.decodeUnknownOption(Schema.fromJsonString(ServeriaSettings))(stored))?.general
    ?.serveriaApiKey
}

function serviceFile(reuse: boolean) {
  if (reuse) return process.env.OPENCODE_DESKTOP_REUSE_SERVICE_FILE || undefined

  const channel = process.env.OPENCODE_DESKTOP_SERVER_CHANNEL === "local" ? "local" : CHANNEL

  return channelServiceFile(channel, app.getPath("home"))
}

const adopt = Effect.fn("BackgroundService.adopt")(function* (
  setup: Effect.Success<ReturnType<typeof prepare>>,
  service: Endpoint,
  probed: boolean,
) {
  const fs = yield* FileSystem.FileSystem

  if (service.auth?.type !== "basic") throw new Error("V2 CLI background service did not provide authentication")
  const url = new URL(service.url)

  if (url.hostname === "0.0.0.0") url.hostname = "127.0.0.1"

  const runningVersion = yield* fs.readFileString(setup.file ?? setup.client.fallback()).pipe(
    Effect.map(
      (text) =>
        Option.getOrUndefined(Schema.decodeUnknownOption(Schema.fromJsonString(RegisteredService))(text))?.version,
    ),
    Effect.orElseSucceed(() => undefined),
  )

  yield* Effect.logInfo("v2 CLI background service ready", {
    version: setup.version,
    runningVersion,
    probed,
    ...endpoint(url.origin),
  })

  return {
    credentials: { url: url.origin, password: service.auth.password } satisfies SidecarCredentials.Data,
    runningVersion,
  }
})

function endpoint(url: string | undefined) {
  if (!url || !URL.canParse(url)) return {}
  const parsed = new URL(url)

  return { url, hostname: parsed.hostname, port: parsed.port }
}
