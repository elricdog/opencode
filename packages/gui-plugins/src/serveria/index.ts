import { Plugin } from "@opencode/plugin/gui"
import stats from "./icons/stats.svg?raw"
import { builtinCatalog } from "@opencode/plugin/gui/builtin"
import en from "./i18n/en"

export default Plugin.define({
  icons: { stats },
  i18n: builtinCatalog({
    en,
    ca: () => import("./i18n/ca"),
    es: () => import("./i18n/es"),
  }),
})