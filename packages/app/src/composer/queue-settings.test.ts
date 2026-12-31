import { expect, test } from "bun:test"
import { queueMetadata, queueStrict } from "./queue-settings"

test("queueStrict defaults to on when the metadata does not carry the option", () => {
  expect(queueStrict(undefined)).toBe(true)
  expect(queueStrict({})).toBe(true)
  expect(queueStrict({ utilities: {} })).toBe(true)
  expect(queueStrict({ utilities: { queue: {} } })).toBe(true)
})

test("queueStrict reads an explicit boolean and ignores malformed values", () => {
  expect(queueStrict({ utilities: { queue: { strict: false } } })).toBe(false)
  expect(queueStrict({ utilities: { queue: { strict: true } } })).toBe(true)
  expect(queueStrict({ utilities: { queue: { strict: "no" } } })).toBe(true)
})

test("queueMetadata writes the option and keeps every other key", () => {
  const metadata = queueMetadata(
    { theme: "dark", utilities: { refine: { enabled: true }, queue: { strict: true } } },
    false,
  )

  expect(metadata).toEqual({
    theme: "dark",
    utilities: { refine: { enabled: true }, queue: { strict: false } },
  })
  expect(queueStrict(metadata)).toBe(false)
})

test("queueMetadata creates the utilities branch on empty metadata", () => {
  const metadata = queueMetadata(undefined, false)

  expect(metadata).toEqual({ utilities: { queue: { strict: false } } })
  expect(queueStrict(metadata)).toBe(false)
})