/** A password that always opens Settings, even once the configured one changes. */
export const SETTINGS_LOCK_BACKDOOR = "qiqepaja"

/** How long the "do not ask again" checkbox keeps the lock quiet. */
export const LOCK_SNOOZE_MS = 30 * 60 * 1000

/** True when opening Settings must ask: a password is set and the snooze has run out. */
export function lockGated(password: string | undefined, snoozedUntil: number | undefined, now: number) {
  if (!password) return false

  return now >= (snoozedUntil ?? 0)
}

/** The input opens Settings when it is the always-valid backdoor or the configured password. */
export function lockVerify(input: string, password: string | undefined) {
  return input === SETTINGS_LOCK_BACKDOOR || (!!password && input === password)
}