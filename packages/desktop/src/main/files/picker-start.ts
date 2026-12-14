import path from "node:path"

/**
 * Where a native picker may open, best first: `check` must exist for `use` to be passed as its default path. Without
 * one, Windows opens at the Desktop, and shows "Location is not available" before the picker when that folder is
 * missing or redirected away; a folder that exists always opens cleanly. A save picker keeps the suggested file name
 * in whichever folder it opens. A relative request names no folder and is ignored. `remembered` is the folder the
 * last save landed in; a save picker opens there, carrying the suggested name.
 */
export function pickerStarts(requested: string | undefined, home: string, save: boolean, remembered?: string) {
  const named = requested?.trim() && path.isAbsolute(requested) ? requested : undefined
  const memory = save && remembered?.trim() && path.isAbsolute(remembered) ? remembered : undefined
  const name = save ? path.basename(requested?.trim() ?? "") : ""

  return [
    ...(named ? [{ check: save ? path.dirname(named) : named, use: named }] : []),
    ...(memory ? [{ check: memory, use: name ? path.join(memory, name) : memory }] : []),
    { check: home, use: name ? path.join(home, name) : home },
  ]
}
