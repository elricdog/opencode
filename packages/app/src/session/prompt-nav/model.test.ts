import { expect, test } from "bun:test"
import type { SessionMessageUser } from "@opencode/client/promise"
import { selectPromptNavItems, truncatePromptPreview } from "./model"

const user = (id: string, text: string, created = 0): SessionMessageUser => ({
  id,
  type: "user",
  text,
  time: { created },
})

test("keeps loaded prompts oldest first and drops empty ones", () => {
  const items = selectPromptNavItems(
    [user("msg_a", "first", 1), user("msg_b", "   ", 2), user("msg_c", "third", 3)],
    "attachment",
  )

  expect(items.map((item) => item.id)).toEqual(["msg_a", "msg_c"])
  expect(items[0]).toEqual({ id: "msg_a", text: "first", created: 1 })
})

test("deduplicates by id, keeping the first occurrence", () => {
  const items = selectPromptNavItems([user("msg_a", "first"), user("msg_a", "duplicate")], "attachment")

  expect(items).toEqual([{ id: "msg_a", text: "first", created: 0 }])
})

test("folds attachments into the preview text", () => {
  const message = {
    ...user("msg_a", "look at this"),
    files: [{ name: "shot.png", mime: "image/png", data: "", source: { type: "inline" } }],
  } satisfies SessionMessageUser

  expect(selectPromptNavItems([message], "attachment")[0]?.text).toBe("look at this\nshot.png")
})

test("truncates long previews by lines and characters", () => {
  expect(truncatePromptPreview("one\ntwo\nthree\nfour\nfive\nsix", 5, 320)).toBe("one\ntwo\nthree\nfour\nfive…")
  expect(truncatePromptPreview("short")).toBe("short")
  expect(truncatePromptPreview("word ".repeat(100), 5, 20)).toBe("word word word word…")
  expect(truncatePromptPreview("  \n\n")).toBe("")
})
