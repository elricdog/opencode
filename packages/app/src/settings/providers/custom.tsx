import { createMemo, createSignal, For, Show, onMount, type Accessor, type Component } from "solid-js"
import { Badge } from "@opencode/ui/badge"
import { Button } from "@opencode/ui/button"
import type { ConfigEntry } from "@opencode/client/promise"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { errorMessage } from "@/shell/layout/helpers"
import { globalConfigDocuments } from "@/settings/general/controllers"
import { SettingsList } from "@/settings/list"
import { showToast } from "@/shell/notifications/toast"
import { CustomProviderEditor } from "./custom-editor"
import {
  draftToProvider,
  emptyProvider,
  initialCustomEditorState,
  OPENAI_COMPATIBLE_PACKAGE,
  providerToDraft,
  transitionCustomEditor,
  type CustomEditorEvent,
  type CustomEditorState,
  type ProviderConfig,
  type ProviderDraft,
} from "./custom-machine"

type CustomProviderPatch = Record<string, ProviderConfig | null>

function useCustomProviders(directory: () => string | undefined) {
  const sdk = useServerSDK()
  const [entries, setEntries] = createSignal<readonly ConfigEntry[]>([])
  const [loading, setLoading] = createSignal(true)

  const refresh = async () => {
    try {
      const result = await sdk.api.config.get(directory() ? { location: { directory: directory() } } : undefined)
      setEntries(Array.isArray(result) ? result : [])
    } catch {
      setEntries([])
    } finally {
      setLoading(false)
    }
  }

  onMount(() => void refresh())

  // Later global documents outrank earlier ones per provider, matching config resolution.
  const providers = createMemo<ProviderDraft[]>(() => {
    const merged = new Map<string, ProviderConfig>()

    for (const entry of globalConfigDocuments(entries())) {
      const record = entry.info.providers

      if (!record) continue

      for (const [id, info] of Object.entries(record)) {
        if (info) merged.set(id, info)
      }
    }

    return [...merged.entries()]
      .flatMap(([id, info]) =>
        info.package === OPENAI_COMPATIBLE_PACKAGE ? [providerToDraft(id, info)] : [],
      )
      .toSorted((a, b) => a.id.localeCompare(b.id))
  })

  const save = async (patch: CustomProviderPatch) => {
    await sdk.api.experimental.config.update({ providers: patch })
    await sdk.api.location.reload()
    await refresh()
  }

  return { providers, loading, save, refresh }
}

export const SettingsCustomProviders: Component<{ directory: string | undefined }> = (props) => {
  const language = useLanguage()
  const dialog = useDialog()
  const custom = useCustomProviders(() => props.directory)
  const [state, setState] = createSignal<CustomEditorState>(initialCustomEditorState)
  let attempt = 0

  const dispatch = (event: CustomEditorEvent) => {
    const result = transitionCustomEditor(state(), event)
    // Effects run before the state write so a saved dialog closes before the machine leaves "editing".
    result.effects.forEach((effect) => {
      if (effect.type === "save.run") {
        void custom
          .save({ [effect.originalID ?? effect.provider.id.trim()]: draftToProvider(effect.provider) })
          .then(
            () => dispatch({ type: "save.succeeded", attempt: effect.attempt }),
            (cause) => dispatch({ type: "save.failed", attempt: effect.attempt, message: errorMessage(cause, "") }),
          )
      }

      if (effect.type === "saved.toast") {
        dialog.close()
        showToast({
          variant: "success",
          icon: "circle-check",
          title: language.t("settings.providers.custom.toast.saved", { provider: effect.name }),
        })
      }
    })
    setState(result.state)
  }

  const close = () => {
    dialog.close()
    dispatch({ type: "closed" })
  }

  const open = (mode: "add" | "edit", provider = emptyProvider()) => {
    dispatch({ type: "opened", mode, provider })
    // SAFETY: the dialog closes before the machine leaves "editing", so the accessor only ever reads editing state.
    void dialog.push(() => (
      <CustomProviderEditor
        state={state as Accessor<Extract<CustomEditorState, { phase: "editing" }>>}
        dispatch={dispatch}
        onClose={close}
        onSave={() => dispatch({ type: "save.requested", attempt: ++attempt })}
      />
    ))
  }

  const remove = (id: string, name: string) => {
    void dialog.push(() => (
      <DialogConfirmCustomRemoval
        title={language.t("settings.providers.custom.remove.title", { provider: name })}
        description={language.t("settings.providers.custom.remove.description")}
        action={language.t("settings.providers.custom.remove")}
        onConfirm={() =>
          void custom
            .save({ [id]: null })
            .then(
              () =>
                showToast({
                  variant: "success",
                  icon: "circle-check",
                  title: language.t("settings.providers.custom.toast.removed", { provider: name }),
                }),
              (cause) =>
                showToast({
                  variant: "error",
                  title: language.t("common.requestFailed"),
                  description: errorMessage(cause, ""),
                }),
            )
        }
      />
    ))
  }

  return (
    <div class="settings-section" data-component="custom-providers-section">
      <h3 class="settings-section-title">{language.t("settings.providers.section.custom")}</h3>
      <SettingsList variant="catalog">
        <Show
          when={custom.providers().length > 0}
          fallback={<div class="settings-provider-empty">{language.t("settings.providers.custom.empty")}</div>}
        >
          <For each={custom.providers()}>
            {(item) => (
              <div class="settings-provider-row group">
                <div class="settings-provider-lead">
                  <div class="settings-provider-copy">
                    <div class="settings-provider-main">
                      <span class="settings-provider-name truncate">{item.name}</span>
                      <Badge>{language.t("settings.providers.tag.custom")}</Badge>
                    </div>
                    <p class="settings-provider-description truncate">
                      {item.baseURL}
                      {item.models.length > 0 ? ` — ${item.models.map((model) => model.key).join(", ")}` : ""}
                    </p>
                  </div>
                </div>
                <div class="flex items-center gap-1">
                  <Button size="normal" variant="ghost-muted" onClick={() => open("edit", item)}>
                    {language.t("settings.providers.custom.edit")}
                  </Button>
                  <IconButton
                    variant="ghost-muted"
                    size="large"
                    icon={<Icon name="trash" />}
                    aria-label={language.t("settings.providers.custom.remove")}
                    onClick={() => remove(item.id, item.name)}
                  />
                </div>
              </div>
            )}
          </For>
        </Show>
      </SettingsList>
      <Button size="normal" variant="neutral" icon="plus" onClick={() => open("add")}>
        {language.t("settings.providers.custom.add")}
      </Button>
    </div>
  )
}

function DialogConfirmCustomRemoval(props: {
  title: string
  description: string
  action: string
  onConfirm: () => void
}) {
  const dialog = useDialog()
  const language = useLanguage()

  const confirm = () => {
    if (dialog.closing) return
    dialog.close()
    props.onConfirm()
  }

  return (
    <Dialog fit>
      <DialogHeader hideClose>
        <DialogTitleGroup title={props.title} description={props.description} />
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" autofocus disabled={dialog.closing} onClick={() => dialog.close()}>
          {language.t("common.cancel")}
        </Button>
        <Button variant="danger" disabled={dialog.closing} onClick={confirm}>
          {props.action}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
