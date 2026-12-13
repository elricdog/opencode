import { Mail } from "@opencode/schema/mail"
import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/http-api"
import { InvalidRequestError, ServiceUnavailableError } from "../../errors.js"

const EXPERIMENTAL = "Experimental: may change without compatibility guarantees."

/** One POST to the ServerIA mail gateway, shared by the desktop email dialog and the send_email tool. */
export const MailSendEndpoint = HttpApiEndpoint.post("mail.send", "/api/experimental/mail/send", {
  payload: Mail.Input,
  success: Schema.Struct({ data: Mail.Result }),
  error: [InvalidRequestError, ServiceUnavailableError],
}).annotateMerge(
  OpenApi.annotations({
    identifier: "experimental.mail.send",
    summary: "Send an email",
    description: `Send one email through the ServerIA mail API. ${EXPERIMENTAL}`,
    transform: (operation) => ({ ...operation, tags: ["experimental"] }),
  }),
)