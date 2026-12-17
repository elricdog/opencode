import { BugReport } from "@opencode/schema/bug-report"
import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/http-api"
import { InvalidRequestError, ServiceUnavailableError } from "../../errors.js"

const EXPERIMENTAL = "Experimental: may change without compatibility guarantees."

const annotate = (identifier: string, summary: string, description: string) =>
  OpenApi.annotations({
    identifier: `experimental.bugreport.${identifier}`,
    summary,
    description: `${description} ${EXPERIMENTAL}`,
    transform: (operation) => ({ ...operation, tags: ["experimental"] }),
  })

/** The shared bug list: everyone posts and reads; only the moderation key marks or deletes. */
export const BugReportListEndpoint = HttpApiEndpoint.get("bugreport.list", "/api/experimental/bugreport/list", {
  success: Schema.Struct({ data: BugReport.Listing }),
  error: [ServiceUnavailableError],
}).annotateMerge(annotate("list", "List bug reports", "List the shared SMIOpenCode bug reports, newest first."))

export const BugReportPublishEndpoint = HttpApiEndpoint.post(
  "bugreport.publish",
  "/api/experimental/bugreport/publish",
  {
    payload: BugReport.Publish,
    success: Schema.Struct({ data: BugReport.Report }),
    error: [InvalidRequestError, ServiceUnavailableError],
  },
).annotateMerge(annotate("publish", "Post a bug report", "Post one bug report or request to the shared list."))

export const BugReportUpdateEndpoint = HttpApiEndpoint.post(
  "bugreport.update",
  "/api/experimental/bugreport/update",
  {
    payload: Schema.Struct({ id: Schema.String, status: BugReport.Status, adminKey: Schema.String }),
    success: Schema.Struct({ data: BugReport.Report }),
    error: [InvalidRequestError, ServiceUnavailableError],
  },
).annotateMerge(annotate("update", "Mark a bug report", "Mark one report with a moderation status."))

export const BugReportDeleteEndpoint = HttpApiEndpoint.post(
  "bugreport.delete",
  "/api/experimental/bugreport/delete",
  {
    payload: Schema.Struct({ id: Schema.String, adminKey: Schema.String }),
    success: Schema.Struct({ data: Schema.Struct({ id: Schema.String }) }),
    error: [InvalidRequestError, ServiceUnavailableError],
  },
).annotateMerge(annotate("delete", "Delete a bug report", "Delete one report from the shared list."))

export const BugReportVerifyEndpoint = HttpApiEndpoint.post(
  "bugreport.verify",
  "/api/experimental/bugreport/verify",
  {
    payload: Schema.Struct({ adminKey: Schema.String }),
    success: Schema.Struct({ data: Schema.Struct({ ok: Schema.Boolean }) }),
    error: [InvalidRequestError, ServiceUnavailableError],
  },
).annotateMerge(annotate("verify", "Verify the moderation key", "Check a moderation key without changing the list."))