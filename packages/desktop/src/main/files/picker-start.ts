import path from "node:path"

/**
 * Where a native picker may open, best first: `check` must exist for `use` to be passed as its default path. Without
 * one, Windows opens at the Desktop, and shows "Location is not available" before the picker when that folder is
 * missing or redirected away; a folder that exists always opens cleanly. A save picker keeps the suggested file name
 * in whichever folder it opens. A relative request names no folder and is ignored. `remembered` is the folder the
 * user last saved or loaded in: a save picker opens there after the suggested file's folder, an open picker prefers
 * it over the requested folder.
 */
export function pickerStarts(requested: string | undefined, home: string, save: boolean, remembered?: string) {
  const named = requested?.trim() && path.isAbsolute(requested) ? requested : undefined
  const memory = remembered?.trim() && path.isAbsolute(remembered) ? remembered : undefined
  const name = save ? path.basename(requested?.trim() ?? "") : ""

  return save
    ? [
        ...(named ? [{ check: path.dirname(named), use: named }] : []),
        ...(memory ? [{ check: memory, use: name ? path.join(memory, name) : memory }] : []),
        { check: home, use: name ? path.join(home, name) : home },
      ]
    : [
        ...(memory ? [{ check: memory, use: memory }] : []),
        ...(named ? [{ check: named, use: named }] : []),
        { check: home, use: home },
      ]
}
