import { App } from "@opencode/core/app"
import { ServerHandoff } from "@opencode/core/codemode/handoff-signal"
import { ServeriaDocs } from "@opencode/core/docs/serveria"
import { ServeriaMail } from "@opencode/core/mail/serveria"
import { ServeriaRepository } from "@opencode/core/repository/serveria"
import { ServeriaBugReport } from "@opencode/core/repository/bugreport"
import { PersistentPty } from "@opencode/core/persistent-pty"
import { StressTest } from "@opencode/core/stress-test"
import { PtyTicket } from "@opencode/core/pty/ticket"
import { Session } from "@opencode/core/session"
import { Location } from "@opencode/core/location"
import { LocationServiceMap } from "@opencode/core/location-service-map"
import { Global } from "@opencode/util/global"
import { AbsolutePath } from "@opencode/schema/schema"
import { Model } from "@opencode/schema/model"
import { Provider } from "@opencode/schema/provider"
import { StressTest as Contract } from "@opencode/schema/stress-test"
import type { AiRefineMode } from "@opencode/protocol/groups/experimental/ai"
import {
  ForbiddenError,
  InvalidRequestError,
  ModelNotFoundError,
  PtyNotFoundError,
  ServiceUnavailableError,
  StressTestNotFoundError,
} from "@opencode/protocol/errors"
import {
  PTY_CONNECT_TICKET_QUERY,
  PTY_CONNECT_TOKEN_HEADER,
  PTY_CONNECT_TOKEN_HEADER_VALUE,
} from "@opencode/protocol/groups/persistent-pty"
import { Effect, Queue } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api"
import { Socket } from "effect/socket"
import { Api } from "../api"
import { locationErrors } from "../location"
import { ServerAuth } from "../auth"
import { CorsConfig, isAllowedRequestOrigin } from "../cors"
import { authorizedRequest, singleSearchParam } from "../middleware/authorization"
import { makeArtifact } from "./artifact"
import { makeBlob } from "./blob"
import { makeBrowserTunnel } from "./experimental/browser-tunnel"
import { makeAutomation } from "./automation"
import { makeEnvSecret } from "./env-secret"
import { makeJob } from "./job"
import { makeMachine, makeMachineLink } from "./machine"
import { makePersistentPtyHandoff } from "./persistent-pty-handoff"
import { makeMediaGet } from "./media"
import { makePush } from "./push"
import { makeSpace } from "./space"
import { type Outbound, runPtySocket } from "./pty-socket"

const repositoryError = (error: unknown) =>
  error instanceof ServeriaRepository.MissingKeyError
    ? new ServiceUnavailableError({ message: "ServerIA repository needs the API key. Set SERVERIA_API_KEY." })
    : new InvalidRequestError({ message: error instanceof Error ? error.message : String(error) })

const bugReportError = (error: unknown) =>
  error instanceof ServeriaBugReport.MissingKeyError
    ? new ServiceUnavailableError({ message: error.message })
    : new InvalidRequestError({ message: error instanceof Error ? error.message : String(error) })

const stressTestStartError = (error: StressTest.StartError) => {
  switch (error._tag) {
    case "StressTest.InvalidError":
      return new InvalidRequestError({
        message: error.message,
        ...(error.field === undefined ? {} : { field: error.field }),
      })
    case "StressTest.ModelNotFoundError":
      return new ModelNotFoundError({
        providerID: error.providerID,
        modelID: error.modelID,
        message: error.message,
      })
    case "StressTest.UnavailableError":
      return new ServiceUnavailableError({
        message: error.message,
        ...(error.service === undefined ? {} : { service: error.service }),
      })
  }
}

const stressTestNotFoundError = (error: StressTest.NotFoundError) =>
  new StressTestNotFoundError({ id: error.id, message: error.message })

// One improvement pass per enhanced-prompt mode; each answers with the refined text and nothing else.
const REFINE_INSTRUCTIONS: Record<AiRefineMode, string> = {
  "fix-language":
    "Fix spelling, grammar and language mistakes in the user's text. Keep its meaning, tone and intent. Return only the corrected text, with no commentary.",
  "rephrase-context":
    "The message starts with session context, then a line of dashes, then the user's prompt. Rewrite the prompt so it is clearer and more effective, taking that context into account. Return only the rewritten prompt, with no commentary.",
  "translate-en": "Translate the user's text into English. Return only the translation, with no commentary.",
}

// The canonical pass order; a combined request concatenates the instructions in this order.
const REFINE_MODE_ORDER: readonly AiRefineMode[] = ["fix-language", "rephrase-context", "translate-en"]

export const PersistentPtyHandler = HttpApiBuilder.group(Api, "server.experimental", (handlers) =>
  Effect.gen(function* () {
    const tickets = yield* PtyTicket.Service
    const cors = yield* CorsConfig
    const auth = yield* ServerAuth.Config
    const pty = yield* PersistentPty.Service
    const signal = yield* ServerHandoff.Service
    const endpoint = yield* makePersistentPtyHandoff({ pty, handoff: signal })
    const artifact = yield* makeArtifact
    const job = yield* makeJob
    const space = yield* makeSpace
    const mediaGet = yield* makeMediaGet
    const blob = yield* makeBlob
    const automation = yield* makeAutomation
    const machine = yield* makeMachine
    const machineLink = yield* makeMachineLink
    const browserTunnel = yield* makeBrowserTunnel
    const push = yield* makePush
    const envSecret = yield* makeEnvSecret
    const global = yield* Global.Service
    const locations = yield* LocationServiceMap.Service
    // Like Generate, Stress Test is deliberately bound to the server's base Location. All four endpoints use this
    // same layer, so live runs remain visible and cancellable without introducing cross-Location run ownership.
    const services = locations.get(Location.Ref.make({ directory: AbsolutePath.make(global.config) }))

    return handlers
      .handleRaw("media.get", (ctx) => mediaGet(ctx.params.hash, ctx.request))
      .handle("blob.list", (ctx) => blob.list(ctx.query))
      .handleRaw("blob.create", (ctx) => blob.create(ctx.query, ctx.request))
      .handle("blob.get", (ctx) => blob.get(ctx.params.blobID))
      .handleRaw("blob.content", (ctx) => blob.content(ctx.params.blobID, ctx.request))
      .handle("blob.update", (ctx) => blob.update(ctx.params.blobID, ctx.payload))
      .handle("blob.remove", (ctx) => blob.remove(ctx.params.blobID))
      .handleRaw("browser.tunnel", (ctx) => browserTunnel(ctx.request))
      .handle("job.list", (ctx) => job.list(ctx.query))
      .handle("job.cancel", (ctx) => job.cancel(ctx.params.id))
      .handle(
        "stressTest.run",
        Effect.fn("server.experimental.stressTest.run")(
          function* (ctx: { readonly payload: Contract.Config }) {
            const stressTest = yield* StressTest.Service
            return {
              data: yield* stressTest.start(ctx.payload).pipe(Effect.mapError(stressTestStartError)),
            }
          },
          Effect.provide(services),
          locationErrors,
        ),
      )
      .handle(
        "stressTest.get",
        Effect.fn("server.experimental.stressTest.get")(
          function* (ctx: { readonly params: { readonly id: string } }) {
            const stressTest = yield* StressTest.Service
            return {
              data: yield* stressTest.get(ctx.params.id).pipe(Effect.mapError(stressTestNotFoundError)),
            }
          },
          Effect.provide(services),
          locationErrors,
        ),
      )
      .handle(
        "stressTest.cancel",
        Effect.fn("server.experimental.stressTest.cancel")(
          function* (ctx: { readonly params: { readonly id: string } }) {
            const stressTest = yield* StressTest.Service
            yield* stressTest.cancel(ctx.params.id).pipe(Effect.mapError(stressTestNotFoundError))
            return HttpApiSchema.NoContent.make()
          },
          Effect.provide(services),
          locationErrors,
        ),
      )
      .handle(
        "stressTest.history",
        Effect.fn("server.experimental.stressTest.history")(
          function* () {
            const stressTest = yield* StressTest.Service
            return { data: yield* stressTest.history }
          },
          Effect.provide(services),
          locationErrors,
        ),
      )
      .handleRaw("machine.link", (ctx) => machineLink(ctx.request))
      .handle("machine.list", () => machine.list())
      .handle("machine.add", (ctx) => machine.add(ctx.payload))
      .handle("machine.remove", (ctx) => machine.remove(ctx.params.name))
      .handle("machine.update", (ctx) => machine.update(ctx.params.name, ctx.payload))
      .handle("machine.file.ticket", (ctx) => machine.fileTicket(ctx.query.path))
      .handleRaw("machine.file.read", (ctx) => machine.fileRead(ctx.query.path, ctx.request, ctx.query.ticket))
      .handle("machine.file.list", (ctx) => machine.fileList(ctx.query.path))
      .handle("push.get", () => push.get())
      .handle("push.device.register", (ctx) => push.register(ctx.params.deviceID, ctx.payload))
      .handle("push.device.remove", (ctx) => push.remove(ctx.params.deviceID))
      .handle("push.device.update", (ctx) => push.update(ctx.params.deviceID, ctx.payload))
      .handle("push.device.session.set", (ctx) =>
        push.setDeviceBell(ctx.params.deviceID, ctx.params.sessionID, ctx.payload),
      )
      .handle("push.device.session.remove", (ctx) => push.removeDeviceBell(ctx.params.deviceID, ctx.params.sessionID))
      .handle("push.session.set", (ctx) => push.setSessionBell(ctx.params.sessionID, ctx.payload))
      .handle("push.session.remove", (ctx) => push.removeSessionBell(ctx.params.sessionID))
      .handle("push.settings.set", (ctx) => push.setSettings(ctx.payload))
      .handle("space.write", (ctx) => space.write(ctx.payload.changes))
      .handle("space.sync", (ctx) => space.sync(ctx.payload.spaces))
      .handle("space.subscribe", (ctx) => space.subscribe(ctx.payload))
      .handle("space.unsubscribe", (ctx) => space.unsubscribe(ctx.payload))
      .handle("space.reset", () => space.reset())
      .handle("secret.list", (ctx) => envSecret.list(ctx.query, ctx.request))
      .handle("secret.set", (ctx) => envSecret.set(ctx.payload, ctx.request))
      .handle("secret.remove", (ctx) => envSecret.remove(ctx.query, ctx.request))
      .handle("artifacts.providers", (ctx) => artifact.providers(ctx.query, ctx.request))
      .handle("artifacts.list", (ctx) => artifact.list(ctx.query, ctx.request))
      .handle("artifacts.create", (ctx) => artifact.create(ctx.query, ctx.payload, ctx.request))
      .handle("artifacts.get", (ctx) => artifact.get(ctx.params.artifactID, ctx.query, ctx.request))
      .handle("artifacts.update", (ctx) => artifact.update(ctx.params.artifactID, ctx.query, ctx.payload, ctx.request))
      .handle("artifacts.delete", (ctx) => artifact.remove(ctx.params.artifactID, ctx.query, ctx.request))
      .handleRaw("artifacts.view", (ctx) => artifact.view(ctx.params.artifactID, ctx.query, ctx.request))
      .handle(
        "mail.send",
        Effect.fnUntraced(function* (ctx) {
          const app = yield* App.Service
          return {
            data: yield* ServeriaMail.send(ctx.payload, app).pipe(
              Effect.mapError((error) =>
                error instanceof ServeriaMail.MissingKeyError
                  ? new ServiceUnavailableError({
                      message: "ServerIA mail needs the API key. Set SERVERIA_API_KEY.",
                    })
                  : new InvalidRequestError({ message: error.message }),
              ),
            ),
          }
        }),
      )
      .handle(
        "repository.list",
        Effect.fnUntraced(function* () {
          return { data: yield* ServeriaRepository.list().pipe(Effect.mapError(repositoryError)) }
        }),
      )
      .handle(
        "repository.get",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* ServeriaRepository.get(ctx.query.id).pipe(Effect.mapError(repositoryError)) }
        }),
      )
      .handle(
        "repository.publish",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* ServeriaRepository.publish(ctx.payload).pipe(Effect.mapError(repositoryError)) }
        }),
      )
      .handle(
        "repository.delete",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* ServeriaRepository.del(ctx.query.id).pipe(Effect.mapError(repositoryError)) }
        }),
      )
      .handle(
        "bugreport.list",
        Effect.fnUntraced(function* (ctx) {
          return {
            data: yield* ServeriaBugReport.list(ctx.query.limit, ctx.query.offset).pipe(
              Effect.mapError(bugReportError),
            ),
          }
        }),
      )
      .handle(
        "bugreport.publish",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* ServeriaBugReport.publish(ctx.payload).pipe(Effect.mapError(bugReportError)) }
        }),
      )
      .handle(
        "bugreport.update",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* ServeriaBugReport.update(ctx.payload).pipe(Effect.mapError(bugReportError)) }
        }),
      )
      .handle(
        "bugreport.delete",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* ServeriaBugReport.del(ctx.payload).pipe(Effect.mapError(bugReportError)) }
        }),
      )
      .handle(
        "bugreport.verify",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* ServeriaBugReport.verify(ctx.payload.adminKey).pipe(Effect.mapError(bugReportError)) }
        }),
      )
      .handle(
        "bugreport.poll",
        Effect.fnUntraced(function* () {
          return { data: yield* ServeriaBugReport.poll().pipe(Effect.mapError(bugReportError)) }
        }),
      )
      .handle(
        "ai.refine",
        Effect.fnUntraced(function* (ctx) {
          const sessions = yield* Session.Service
          // The client reads the Settings default model; without one the session's own model serves the passes.
          const selection = ctx.payload.model
          const model = selection
            ? Model.Ref.make({
                providerID: Provider.ID.make(selection.providerID),
                id: Model.ID.make(selection.model),
                ...(selection.variant === undefined ? {} : { variant: Model.VariantID.make(selection.variant) }),
              })
            : undefined
          const modes = REFINE_MODE_ORDER.filter((mode) => ctx.payload.modes.includes(mode))

          if (modes.length === 0)
            return yield* Effect.fail(new InvalidRequestError({ message: "No refinement modes selected." }))

          const prompt =
            modes.includes("rephrase-context") && ctx.payload.context
              ? `${ctx.payload.context}\n\n---\n\n${ctx.payload.text}`
              : ctx.payload.text
          const result = yield* sessions
            .generate({
              sessionID: ctx.payload.sessionID,
              prompt,
              system: modes.map((mode) => REFINE_INSTRUCTIONS[mode]).join("\n\n"),
              history: false,
              model,
            })
            .pipe(
              Effect.mapError((error) =>
                error._tag === "Session.NotFoundError"
                  ? new InvalidRequestError({ message: "Session not found." })
                  : new InvalidRequestError({ message: error.message }),
              ),
            )

          return { data: { text: result.text } }
        }),
      )
      .handle(
        "docs.extract",
        Effect.fnUntraced(function* (ctx) {
          return {
            data: yield* ServeriaDocs.extract(ctx.payload).pipe(
              Effect.mapError((error) =>
                error instanceof ServeriaDocs.MissingKeyError
                  ? new ServiceUnavailableError({
                      message: "ServerIA docs needs the API key. Set SERVERIA_API_KEY.",
                    })
                  : new InvalidRequestError({ message: error.message }),
              ),
            ),
          }
        }),
      )
      .handle("automation.create", (ctx) => automation.create(ctx.payload))
      .handle("automation.update", (ctx) => automation.update(ctx.params.automationID, ctx.payload))
      .handle("automation.list", (ctx) => automation.list(ctx.query))
      .handle("automation.get", (ctx) => automation.get(ctx.params.automationID))
      .handle("automation.pause", (ctx) => automation.pause(ctx.params.automationID))
      .handle("automation.resume", (ctx) => automation.resume(ctx.params.automationID))
      .handle("automation.run", (ctx) => automation.run(ctx.params.automationID))
      .handle("automation.delete", (ctx) => automation.remove(ctx.params.automationID))
      .handle(
        "persistentPty.read",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* pty.read(ctx.params.sessionID, ctx.query.lines).pipe(mapUnavailable) }
        }),
      )
      .handle(
        "persistentPty.list",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* pty.list(ctx.params.sessionID).pipe(mapUnavailable) }
        }),
      )
      .handle(
        "persistentPty.create",
        Effect.fnUntraced(function* (ctx) {
          return {
            data: yield* pty
              .create(ctx.params.sessionID, {
                command: ctx.payload.command,
                args: ctx.payload.args,
                cwd: ctx.payload.cwd,
                title: ctx.payload.title,
                env: ctx.payload.env,
                cols: ctx.payload.size?.cols,
                rows: ctx.payload.size?.rows,
              })
              .pipe(
                Effect.catchTags({
                  "PersistentPty.InvalidCwdError": (error) =>
                    new InvalidRequestError({ message: error.message, kind: "invalid_cwd", field: "cwd" }),
                  "PersistentPty.UnavailableError": unavailable,
                }),
              ),
          }
        }),
      )
      .handle(
        "persistentPty.shutdown",
        Effect.fnUntraced(function* () {
          yield* endpoint.shutdown
          yield* pty.shutdown().pipe(mapUnavailable)
          return HttpApiSchema.NoContent.make()
        }),
      )
      .handle(
        "persistentPty.handoff",
        Effect.fnUntraced(function* () {
          return yield* endpoint.handoff.pipe(mapUnavailable)
        }),
      )
      .handle(
        "persistentPty.get",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* pty.get(ctx.params.ptyID).pipe(mapTerminalError) }
        }),
      )
      .handle(
        "persistentPty.update",
        Effect.fnUntraced(function* (ctx) {
          if (ctx.payload.size)
            yield* pty
              .resize(ctx.params.ptyID, ctx.payload.size.cols, ctx.payload.size.rows, ctx.payload.attachmentID)
              .pipe(mapTerminalError)
          if (ctx.payload.title === undefined) return { data: yield* pty.get(ctx.params.ptyID).pipe(mapTerminalError) }
          return { data: yield* pty.rename(ctx.params.ptyID, ctx.payload.title).pipe(mapTerminalError) }
        }),
      )
      .handle(
        "persistentPty.snapshot",
        Effect.fnUntraced(function* (ctx) {
          return { data: yield* pty.snapshot(ctx.params.ptyID).pipe(mapTerminalError) }
        }),
      )
      .handle(
        "persistentPty.remove",
        Effect.fnUntraced(function* (ctx) {
          yield* pty.remove(ctx.params.ptyID).pipe(mapTerminalError)
          return HttpApiSchema.NoContent.make()
        }),
      )
      .handle(
        "persistentPty.connectToken",
        Effect.fnUntraced(function* (ctx) {
          const request = yield* HttpServerRequest.HttpServerRequest
          if (
            request.headers[PTY_CONNECT_TOKEN_HEADER] !== PTY_CONNECT_TOKEN_HEADER_VALUE ||
            !isAllowedRequestOrigin(request.headers.origin, request.headers.host, cors)
          )
            return yield* new ForbiddenError({ message: "Invalid persistent PTY connect token request" })
          yield* pty.get(ctx.params.ptyID).pipe(mapTerminalError)
          return { data: yield* tickets.issue({ ptyID: ctx.params.ptyID }) }
        }),
      )
      .handleRaw(
        "persistentPty.connect",
        Effect.fn("PersistentPtyHandler.connect")(function* (ctx) {
          if (!isAllowedRequestOrigin(ctx.request.headers.origin, ctx.request.headers.host, cors))
            return HttpServerResponse.empty({ status: 403 })

          const params = yield* HttpServerRequest.ParsedSearchParams
          const ticket = singleSearchParam(params, PTY_CONNECT_TICKET_QUERY)
          if (ticket !== undefined && !(yield* tickets.consume({ ticket, ptyID: ctx.params.ptyID })))
            return HttpServerResponse.empty({ status: 403 })
          if (ticket === undefined && ServerAuth.required(auth) && !(yield* authorizedRequest(ctx.request, auth)))
            return HttpServerResponse.empty({ status: 401 })

          const cursor = Number(singleSearchParam(params, "cursor") ?? "0")
          const role = singleSearchParam(params, "role") === "observer" ? "observer" : "controller"
          const framedInput = singleSearchParam(params, "input_protocol") === "1"
          const attachmentID = singleSearchParam(params, "attachment_id") ?? crypto.randomUUID()
          const takeover = singleSearchParam(params, "takeover") === "true"
          if (!Number.isSafeInteger(cursor) || cursor < 0) return HttpServerResponse.empty({ status: 400 })

          const socket = yield* Effect.orDie(ctx.request.upgrade)
          const outbox = yield* Queue.unbounded<Outbound>()
          let attachment: PersistentPty.Attachment | undefined
          // Bun's native ws upgrade must start before asynchronous daemon I/O.
          const onOpen = Effect.gen(function* () {
            attachment = yield* pty
              .attach(ctx.params.ptyID, {
                cursor,
                attachmentID,
                role,
                takeover,
                onEvent: (event) => {
                  if (event.type === "output") Queue.offerUnsafe(outbox, event.data)
                  if (event.type === "resized")
                    Queue.offerUnsafe(
                      outbox,
                      JSON.stringify({ ...event, checkpoint: Buffer.from(event.checkpoint).toString("base64") }),
                    )
                  if (event.type !== "output" && event.type !== "resized")
                    Queue.offerUnsafe(outbox, JSON.stringify(event))
                },
                onEnd: () => Queue.offerUnsafe(outbox, new Socket.CloseEvent(1000)),
              })
              .pipe(
                Effect.catchTags({
                  "PersistentPty.NotFoundError": () => Effect.succeed(undefined),
                  "PersistentPty.UnavailableError": () => Effect.succeed(undefined),
                }),
              )
            if (!attachment) {
              Queue.offerUnsafe(outbox, new Socket.CloseEvent(4404, "terminal unavailable"))
              return
            }

            Queue.offerUnsafe(
              outbox,
              JSON.stringify({
                type: "attached",
                attachmentID,
                inputProtocol: framedInput ? 1 : 0,
                info: attachment.info,
                role: attachment.role,
                generation: attachment.generation,
                replay: {
                  requestedOffset: attachment.replay.requestedOffset,
                  availableOffset: attachment.replay.availableOffset,
                  endOffset: attachment.replay.endOffset,
                  truncated: attachment.replay.truncated,
                },
              }),
            )
            if (attachment.replay.data.length > 0) Queue.offerUnsafe(outbox, attachment.replay.data)
            Queue.offerUnsafe(
              outbox,
              JSON.stringify({ type: "replay_complete", endOffset: attachment.replay.endOffset }),
            )
            attachment.activate()
          })

          yield* runPtySocket({
            socket,
            outbox,
            onOpen,
            onMessage: (message) => {
              if (!attachment) return Effect.void
              const data = typeof message === "string" ? Buffer.from(message) : message
              if (!framedInput)
                return pty
                  .input(ctx.params.ptyID, attachmentID, attachment.info.size.cols, attachment.info.size.rows, data)
                  .pipe(Effect.ignore)
              if (data.byteLength < 5) return Effect.void
              const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
              const type = data[0]
              const cols = view.getUint16(1)
              const rows = view.getUint16(3)
              if ((type !== 0 && type !== 1) || cols === 0 || rows === 0) return Effect.void
              if (type === 0) return pty.control(ctx.params.ptyID, attachmentID, cols, rows).pipe(Effect.ignore)
              return pty.input(ctx.params.ptyID, attachmentID, cols, rows, data.subarray(5)).pipe(Effect.ignore)
            },
            detach: () => attachment?.detach(),
            // Clients ignore text messages they do not know, so this only keeps a proxy from dropping an idle terminal.
            keepalive: { frame: JSON.stringify({ type: "keepalive" }), interval: "20 seconds" },
          })
          return HttpServerResponse.empty()
        }),
      )
  }),
)

const mapUnavailable = <A>(effect: Effect.Effect<A, PersistentPty.UnavailableError>) =>
  effect.pipe(Effect.catchTag("PersistentPty.UnavailableError", unavailable))

const mapTerminalError = <A>(effect: Effect.Effect<A, PersistentPty.NotFoundError | PersistentPty.UnavailableError>) =>
  effect.pipe(
    Effect.catchTags({
      "PersistentPty.NotFoundError": notFound,
      "PersistentPty.UnavailableError": unavailable,
    }),
  )

const notFound = (error: PersistentPty.NotFoundError) =>
  new PtyNotFoundError({ ptyID: error.ptyID, message: `PTY session not found: ${error.ptyID}` })

const unavailable = (error: PersistentPty.UnavailableError) =>
  new ServiceUnavailableError({ message: error.message, service: "opencode-pty" })
