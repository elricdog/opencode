import { Location } from "@opencode/schema/location"
import { ToolCatalog } from "@opencode/schema/tool-catalog"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"
import { LocationQuery, locationQueryOpenApi } from "./location.js"

export const ToolGroup = HttpApiGroup.make("server.tool")
  .add(
    HttpApiEndpoint.get("tool.list", "/api/tool", {
      query: LocationQuery,
      success: Location.response(Schema.Array(ToolCatalog.Entry)),
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "tool.list",
          summary: "List tools",
          description:
            "Retrieve the tools the server registers for sessions, with their context definitions, mode availability, and toggle state.",
        }),
      ),
  )
  .annotateMerge(OpenApi.annotations({ title: "tool" }))