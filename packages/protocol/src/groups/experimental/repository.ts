import { SessionRepository } from "@opencode/schema/session-repository"
import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/http-api"
import { InvalidRequestError, ServiceUnavailableError } from "../../errors.js"

const EXPERIMENTAL = "Experimental: may change without compatibility guarantees."

const annotate = (identifier: string, summary: string, description: string) =>
  OpenApi.annotations({
    identifier: `experimental.repository.${identifier}`,
    summary,
    description: `${description} ${EXPERIMENTAL}`,
    transform: (operation) => ({ ...operation, tags: ["experimental"] }),
  })

/** The session repository gallery: list published sessions, fetch one with its export, publish one. */
export const RepositoryListEndpoint = HttpApiEndpoint.get("repository.list", "/api/experimental/repository/list", {
  success: Schema.Struct({ data: SessionRepository.Listing }),
  error: [ServiceUnavailableError],
}).annotateMerge(annotate("list", "List repository sessions", "List the sessions published to the repository."))

export const RepositoryGetEndpoint = HttpApiEndpoint.get("repository.get", "/api/experimental/repository/get", {
  query: Schema.Struct({ id: Schema.String }),
  success: Schema.Struct({ data: SessionRepository.Entry }),
  error: [InvalidRequestError, ServiceUnavailableError],
}).annotateMerge(annotate("get", "Fetch a repository session", "Fetch one published session with its export payload."))

export const RepositoryPublishEndpoint = HttpApiEndpoint.post(
  "repository.publish",
  "/api/experimental/repository/publish",
  {
    payload: SessionRepository.Publish,
    success: Schema.Struct({ data: SessionRepository.Meta }),
    error: [InvalidRequestError, ServiceUnavailableError],
  },
).annotateMerge(annotate("publish", "Publish a session", "Publish one session export to the repository."))

export const RepositoryDeleteEndpoint = HttpApiEndpoint.delete(
  "repository.delete",
  "/api/experimental/repository/delete",
  {
    query: Schema.Struct({ id: Schema.String }),
    success: Schema.Struct({ data: SessionRepository.Meta }),
    error: [InvalidRequestError, ServiceUnavailableError],
  },
).annotateMerge(annotate("delete", "Delete a repository session", "Delete one published session from the repository."))