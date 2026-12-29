import { StressTest } from "@opencode/schema/stress-test"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiSchema, OpenApi } from "effect/http-api"
import {
  InvalidRequestError,
  LocationNotFoundError,
  ModelNotFoundError,
  ServiceUnavailableError,
  StressTestNotFoundError,
} from "../../errors.js"

const EXPERIMENTAL = "Experimental: may change without compatibility guarantees."

const annotate = (identifier: string, summary: string, description: string) =>
  OpenApi.annotations({
    identifier: `experimental.stressTest.${identifier}`,
    summary,
    description: `${description} ${EXPERIMENTAL}`,
    transform: (operation) => ({ ...operation, tags: ["experimental"] }),
  })

/** Start a load run against a model resolved by the server's base Location. */
export const StressTestRunEndpoint = HttpApiEndpoint.post("stressTest.run", "/api/experimental/stress-test/run", {
  payload: StressTest.Config,
  success: Schema.Struct({ data: StressTest.Run }),
  error: [InvalidRequestError, ModelNotFoundError, LocationNotFoundError, ServiceUnavailableError],
}).annotateMerge(
  annotate("run", "Run a model stress test", "Start a concurrent streaming load run and return its current state."),
)

/** Read live progress or a finished result. */
export const StressTestGetEndpoint = HttpApiEndpoint.get("stressTest.get", "/api/experimental/stress-test/run/:id", {
  params: { id: Schema.String },
  success: Schema.Struct({ data: StressTest.Run }),
  error: [StressTestNotFoundError, LocationNotFoundError],
}).annotateMerge(
  annotate(
    "get",
    "Read a stress test",
    "Read the live state or final metrics of one stress test from the base Location.",
  ),
)

/** Interrupt all requests belonging to a running test. */
export const StressTestCancelEndpoint = HttpApiEndpoint.post(
  "stressTest.cancel",
  "/api/experimental/stress-test/run/:id/cancel",
  {
    params: { id: Schema.String },
    success: HttpApiSchema.NoContent,
    error: [StressTestNotFoundError, LocationNotFoundError],
  },
).annotateMerge(
  annotate(
    "cancel",
    "Cancel a stress test",
    "Interrupt a running stress test in the base Location and retain its partial results.",
  ),
)

/** The newest terminal runs, capped at 100 by the server. */
export const StressTestHistoryEndpoint = HttpApiEndpoint.get(
  "stressTest.history",
  "/api/experimental/stress-test/history",
  {
    success: Schema.Struct({ data: Schema.Array(StressTest.Run) }),
    error: [ServiceUnavailableError, LocationNotFoundError],
  },
).annotateMerge(
  annotate(
    "history",
    "List stress test history",
    "List the latest 100 finished stress tests from the base Location, newest first.",
  ),
)

export const StressTestEndpoints = [
  StressTestRunEndpoint,
  StressTestGetEndpoint,
  StressTestCancelEndpoint,
  StressTestHistoryEndpoint,
] as const
