import { Location } from "@opencode/schema/location"
import { optional } from "@opencode/schema/schema"
import { WebSearch } from "@opencode/schema/websearch"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"
import { InvalidRequestError, ServiceUnavailableError } from "../errors.js"
import { LocationQuery, locationQueryOpenApi } from "./location.js"

export const WebSearchGroup = HttpApiGroup.make("server.websearch")
  .add(
    HttpApiEndpoint.get("websearch.providers", "/api/websearch/provider", {
      query: LocationQuery,
      success: Location.response(Schema.Array(WebSearch.Provider)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "websearch.providers",
          summary: "List web search providers",
          description: "Return the registered web search providers.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.get("websearch.selection", "/api/websearch/provider/selection", {
      query: LocationQuery,
      success: Location.response(Schema.Struct({ selection: WebSearch.Selection.pipe(optional) })),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "websearch.selection",
          summary: "Get the selected web search provider",
          description: "Return the effective web search selection, when one is set.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.post("websearch.select", "/api/websearch/provider/select", {
      query: LocationQuery,
      payload: Schema.Struct({ provider: WebSearch.Selection }),
      success: Location.response(Schema.Struct({ selection: WebSearch.Selection.pipe(optional) })),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "websearch.select",
          summary: "Select the web search provider",
          description: "Persist an explicit web search selection: a provider id, \"random\", or false to disable.",
        }),
      ),
  )
  .add(
    HttpApiEndpoint.post("websearch.query", "/api/websearch", {
      query: LocationQuery,
      payload: Schema.Struct(WebSearch.Input.fields),
      success: Location.response(WebSearch.Response),
      error: [InvalidRequestError, ServiceUnavailableError],
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "websearch.query",
          summary: "Search the web",
          description:
            "Run one web search through the selected provider. Specify a provider to override the configured default.",
        }),
      ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "websearch",
      description: "Location-scoped web search routes.",
    }),
  )
