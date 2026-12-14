import { expect, test } from "bun:test"
import {
  FULL_ROLE,
  ROLE_FEATURES,
  ROLE_GROUPS,
  SIMPLE_ROLE,
  SIMPLE_ROLE_OFF,
  builtinRoleFeatures,
  roleVisible,
} from "./roles-model"

test("a feature is visible unless the role map turns it off", () => {
  expect(roleVisible(undefined, "composer.voice")).toBe(true)
  expect(roleVisible({}, "composer.voice")).toBe(true)
  expect(roleVisible({ "composer.voice": false }, "composer.voice")).toBe(false)
  expect(roleVisible({ "composer.voice": true }, "composer.voice")).toBe(true)
  // A key absent from the map stays on even when other keys are off.
  expect(roleVisible({ "nav.groups": false }, "nav.groups")).toBe(false)
  expect(roleVisible({ "nav.groups": false }, "nav.projects")).toBe(true)
})

test("the built-in roles map to full-on and the advanced-off surface", () => {
  expect(builtinRoleFeatures(FULL_ROLE)).toEqual({})
  const simple = builtinRoleFeatures(SIMPLE_ROLE)

  for (const key of SIMPLE_ROLE_OFF) expect(simple[key]).toBe(false)
  // What Senzill keeps on stays visible.
  expect(roleVisible(simple, "composer.utilities")).toBe(true)
  expect(roleVisible(simple, "nav.groups")).toBe(true)
})

test("the catalog covers every group and every simple-off key exists in it", () => {
  const keys = new Set(ROLE_FEATURES.map((feature) => feature.key))

  expect(keys.size).toBe(ROLE_FEATURES.length)

  for (const group of ROLE_GROUPS) expect(ROLE_FEATURES.some((feature) => feature.group === group)).toBe(true)

  for (const key of SIMPLE_ROLE_OFF) expect(keys.has(key)).toBe(true)
})