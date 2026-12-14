import { useLanguage } from "@/runtime/i18n/language"
import { useServers } from "@/runtime/server/registry"
import { useServerCtx } from "@/runtime/server/runtime"
import { createOptimisticSetting, notifyServerSettingError } from "@/settings/general/controllers"

/**
 * The `sidebar_multi_select` flag of this computer's server, written to its global config. The sidebar reads the
 * flag when the server reports it, so a change reloads its locations to apply at once.
 */
export function createSidebarMultiSelectController() {
  const language = useLanguage()
  const servers = useServers()
  const source = useServerCtx(() => servers.list.find(servers.current))

  const setting = createOptimisticSetting({
    source,
    initial: false,
    initialMeta: undefined,
    load: async (context) => ({
      meta: undefined,
      value: (await context.sdk.api.experimental.flag.get()).data.sidebar_multi_select === true,
    }),
    write: async (value, context) => {
      await context.sdk.api.experimental.config.update({ experimental: { sidebar_multi_select: value } })
      await context.sdk.api.location.reload()
      const flags = await context.sdk.api.experimental.flag.get()

      // OPENCODE_FLAGS and a project's config outrank the global config, so the flag can keep its value.
      if ((flags.data.sidebar_multi_select === true) !== value)
        throw new Error(language.t("settings.experimental.row.sidebarMultiSelect.overridden"))
    },
    onError: (failure) => notifyServerSettingError(language, failure),
  })

  return {
    available: () => source() !== undefined,
    enabled: setting.value,
    set: setting.select,
  }
}