import { Docs } from "@opencode/schema/docs"
import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/http-api"
import { InvalidRequestError, ServiceUnavailableError } from "../../errors.js"

const EXPERIMENTAL = "Experimental: may change without compatibility guarantees."

/** One POST to the ServerIA docs extraction API, shared by the composer's doc and pdf attachments. */
export const DocsExtractEndpoint = HttpApiEndpoint.post("docs.extract", "/api/experimental/docs/extract", {
  payload: Docs.ExtractInput,
  success: Schema.Struct({ data: Docs.ExtractResult }),
  error: [InvalidRequestError, ServiceUnavailableError],
}).annotateMerge(
  OpenApi.annotations({
    identifier: "experimental.docs.extract",
    summary: "Extract a document",
    description: `Extract the text, tables and images of a document through the ServerIA docs API. ${EXPERIMENTAL}`,
    transform: (operation) => ({ ...operation, tags: ["experimental"] }),
  }),
)