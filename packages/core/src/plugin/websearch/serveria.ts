export * as WebSearchServeria from "./serveria.js"

import { Effect, Schema } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { ServeriaUserAgent } from "../../serveria/user-agent.js"
import { WebSearchMcp } from "./mcp.js"
import { WebSearchProvider } from "./provider.js"

export const endpoint = "https://serveria.smi2000.net:9090/search/api/search"

const SearchResponse = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      title: Schema.optional(Schema.String),
      url: Schema.String,
      snippet: Schema.optional(Schema.String),
      page_preview: Schema.optional(Schema.String),
    }),
  ),
})

export const Plugin = WebSearchProvider.definePlugin({
  id: "serveria",
  name: "ServerIA Search",
  env: "SERVERIA_API_KEY",
  execute: (input, credential, http, ctx) =>
    Effect.gen(function* () {
      if (credential?.type !== "key")
        return yield* Effect.fail(new Error("ServerIA search needs an API key. Add the ServerIA provider key in Settings."))

      const request = WebSearchMcp.postJson(
        endpoint,
        { query: input.query, max_results: 8, format: "json" },
        {
          "User-Agent": ServeriaUserAgent.bound(ctx.app),
          Authorization: `Bearer ${credential.key}`,
        },
        "application/json",
      )
      const response = yield* HttpClient.withScope(HttpClient.filterStatusOk(http))
        .execute(request)
        .pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(SearchResponse)),
          WebSearchMcp.withTimeout("ServerIA web search"),
        )
      return response.results.map((item) => ({
        url: item.url,
        ...(item.title ? { title: item.title } : {}),
        ...(item.snippet ?? item.page_preview ? { content: item.snippet ?? item.page_preview } : {}),
        time: {},
      }))
    }),
})