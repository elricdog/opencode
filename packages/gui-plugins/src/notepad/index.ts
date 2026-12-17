import { Plugin } from "@opencode/plugin/gui"
import notepad from "./icons/notepad.svg?raw"
import { builtinCatalog } from "@opencode/plugin/gui/builtin"
import en from "./i18n/en"

export default Plugin.define({
  icons: { notepad },
  i18n: builtinCatalog({
    en,
    ca: () => import("./i18n/ca"),
    es: () => import("./i18n/es"),
  }),
})