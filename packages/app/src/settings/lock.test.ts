import { expect, test } from "bun:test"
import { LOCK_SNOOZE_MS, SETTINGS_LOCK_BACKDOOR, lockGated, lockVerify } from "./lock-model"

test("the lock gates only with a password set and the snooze run out", () => {
  // No password: the lock is off, whatever the snooze says.
  expect(lockGated("", undefined, 1000)).toBe(false)
  expect(lockGated(undefined, 5000, 1000)).toBe(false)

  // A password with no snooze gates at once.
  expect(lockGated("1234", undefined, 1000)).toBe(true)
  expect(lockGated("1234", 0, 1000)).toBe(true)

  // An active snooze stays quiet; the instant it runs out, the lock asks again.
  expect(lockGated("1234", 2000, 1000)).toBe(false)
  expect(lockGated("1234", 1000, 1000)).toBe(true)

  expect(LOCK_SNOOZE_MS).toBe(30 * 60 * 1000)
})

test("the configured password or the always-valid backdoor opens the lock", () => {
  expect(lockVerify("1234", "1234")).toBe(true)
  expect(lockVerify("nope", "1234")).toBe(false)

  // The backdoor works beside the password and with no password configured at all.
  expect(lockVerify(SETTINGS_LOCK_BACKDOOR, "1234")).toBe(true)
  expect(lockVerify(SETTINGS_LOCK_BACKDOOR, "")).toBe(true)
  expect(lockVerify("", "")).toBe(false)
})