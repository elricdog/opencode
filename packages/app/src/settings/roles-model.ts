/** The feature catalog and pure role logic for the Settings > Preferences "Rols" section. */

export type RoleFeatureGroup = "composer" | "nav" | "titlebar" | "session" | "settings" | "integrations"

export type RoleFeature = { key: string; group: RoleFeatureGroup }

/** Every surface a role can hide, grouped for the catalog. `label` is the i18n suffix under `settings.roles.feature.`. */
export const ROLE_FEATURES: RoleFeature[] = [
  { key: "composer.utilities", group: "composer" },
  { key: "composer.prompts", group: "composer" },
  { key: "composer.refine", group: "composer" },
  { key: "composer.notepad", group: "composer" },
  { key: "composer.dictation", group: "composer" },
  { key: "composer.voice", group: "composer" },
  { key: "composer.speed", group: "composer" },
  { key: "composer.sessionLocation", group: "composer" },
  { key: "nav.groups", group: "nav" },
  { key: "nav.projects", group: "nav" },
  { key: "nav.filters", group: "nav" },
  { key: "nav.inbox", group: "nav" },
  { key: "nav.search", group: "nav" },
  { key: "titlebar.tabGroups", group: "titlebar" },
  { key: "titlebar.pins", group: "titlebar" },
  { key: "titlebar.recent", group: "titlebar" },
  { key: "session.review", group: "session" },
  { key: "session.terminal", group: "session" },
  { key: "session.browser", group: "session" },
  { key: "session.timelineDetails", group: "session" },
  { key: "session.usage", group: "session" },
  { key: "settings.experimental", group: "settings" },
  { key: "settings.tools", group: "settings" },
  { key: "settings.groups", group: "settings" },
  { key: "settings.workspaces", group: "settings" },
  { key: "settings.secrets", group: "settings" },
  { key: "settings.roles", group: "settings" },
  { key: "settings.extensions", group: "settings" },
  { key: "integrations.mcp", group: "integrations" },
  { key: "integrations.plugins", group: "integrations" },
  { key: "integrations.automations", group: "integrations" },
  { key: "integrations.pairing", group: "integrations" },
]

export const ROLE_GROUPS: RoleFeatureGroup[] = ["composer", "nav", "titlebar", "session", "settings", "integrations"]

/** Built-in role ids; user presets are keyed by their own name. */
export const SIMPLE_ROLE = "simple"

export const FULL_ROLE = "full"

/** The features the built-in "Senzill" role hides: the advanced surface a non-technical user does not need. */
export const SIMPLE_ROLE_OFF = [
  "composer.refine",
  "composer.notepad",
  "composer.voice",
  "composer.speed",
  "composer.sessionLocation",
  "nav.filters",
  "nav.inbox",
  "titlebar.tabGroups",
  "titlebar.pins",
  "titlebar.recent",
  "session.review",
  "session.terminal",
  "session.browser",
  "session.timelineDetails",
  "session.usage",
  "settings.experimental",
  "settings.tools",
  "settings.workspaces",
  "settings.secrets",
  "settings.roles",
  "integrations.mcp",
  "integrations.plugins",
  "integrations.automations",
]

/** A feature is visible unless the role map explicitly turns it off. */
export function roleVisible(features: Record<string, boolean> | undefined, key: string) {
  return features?.[key] ?? true
}

/** The effective map a built-in role applies: "full" keeps everything on, "simple" hides the advanced surface. */
export function builtinRoleFeatures(id: string): Record<string, boolean> {
  if (id === SIMPLE_ROLE) return Object.fromEntries(SIMPLE_ROLE_OFF.map((key) => [key, false]))

  return {}
}