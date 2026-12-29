import { describe, expect, test } from "bun:test"
import { ClientError } from "@opencode/client"
import { formatRequestError, serverErrorInfo } from "./errors"

describe("request error causes", () => {
  test("finds abort and timeout causes wrapped by the SDK", () => {
    const abort = new ClientError("Transport", {
      cause: new DOMException("The operation was aborted.", "AbortError"),
    })

    const timeout = new ClientError("Transport", {
      cause: new DOMException("Timed out", "TimeoutError"),
    })

    expect(serverErrorInfo(abort)).toEqual({ kind: "abort", retryable: false })
    expect(serverErrorInfo(timeout)).toEqual({ kind: "timeout", retryable: true })
    expect(formatRequestError(abort, undefined, "Request failed")).toBe("Request failed")
    expect(formatRequestError(timeout, undefined, "Request failed")).toBe("Request failed")
  })

  test("preserves HTTP status and distinguishes permanent from transient responses", () => {
    expect(serverErrorInfo(new ClientError("UnexpectedStatus", { cause: { status: 404 } }))).toEqual({
      kind: "http",
      status: 404,
      retryable: false,
    })
    expect(serverErrorInfo(new ClientError("UnexpectedStatus", { cause: { status: 503 } }))).toEqual({
      kind: "http",
      status: 503,
      retryable: true,
    })

    const declared = Object.assign(new Error("Missing run"), { name: "LocationNotFoundError" })
    const tagged: unknown = JSON.parse('{"_tag":"LocationNotFoundError","message":"Missing run"}')

    expect(serverErrorInfo(declared)).toEqual({ kind: "http", status: 404, retryable: false })
    expect(serverErrorInfo(tagged)).toEqual({ kind: "http", status: 404, retryable: false })
    expect(formatRequestError(tagged, undefined, "Request failed")).toBe("Missing run")
  })
})
