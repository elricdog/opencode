import { For, Show, type Component } from "solid-js"
import type { Accessor } from "solid-js"
import { Button } from "@opencode/ui/button"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Switch } from "@opencode/ui/switch"
import { TextField } from "@opencode/ui/text-field"
import { useLanguage } from "@/runtime/i18n/language"
import type { CustomEditorEvent, CustomEditorState, ModelDraft } from "./custom-machine"

type Editing = Extract<CustomEditorState, { phase: "editing" }>

const errorKey = (code: string | undefined) => (code ? `settings.providers.custom.error.${code}` : undefined)

export const CustomProviderEditor: Component<{
  state: Accessor<Editing>
  dispatch: (event: CustomEditorEvent) => void
  onClose: () => void
  onSave: () => void
}> = (props) => {
  const language = useLanguage()

  const field = (name: keyof ModelDraft) => (value: string) =>
    props.dispatch({ type: "model.field", field: name, value })

  const toggle = (name: keyof ModelDraft) => (value: boolean) =>
    props.dispatch({ type: "model.field", field: name, value })

  return (
    <Dialog fit>
      <DialogHeader hideClose>
        <DialogTitleGroup
          title={
            props.state().mode === "add"
              ? language.t("settings.providers.custom.editor.title.add")
              : language.t("settings.providers.custom.editor.title.edit", { provider: props.state().provider.name })
          }
          description={language.t("settings.providers.custom.editor.description")}
        />
      </DialogHeader>
      <DialogBody class="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-4">
        <div class="flex flex-col gap-3">
          <TextField
            label={language.t("settings.providers.custom.provider.id")}
            value={props.state().provider.id}
            disabled={props.state().mode === "edit"}
            error={errorKey(props.state().providerErrors.id)}
            onChange={(value) => props.dispatch({ type: "provider.field", field: "id", value })}
          />
          <TextField
            label={language.t("settings.providers.custom.provider.name")}
            value={props.state().provider.name}
            error={errorKey(props.state().providerErrors.name)}
            onChange={(value) => props.dispatch({ type: "provider.field", field: "name", value })}
          />
          <TextField
            label={language.t("settings.providers.custom.provider.baseURL")}
            description={language.t("settings.providers.custom.provider.baseURL.description")}
            value={props.state().provider.baseURL}
            error={errorKey(props.state().providerErrors.baseURL)}
            onChange={(value) => props.dispatch({ type: "provider.field", field: "baseURL", value })}
          />
          <TextField
            label={language.t("settings.providers.custom.provider.apiKey")}
            description={language.t("settings.providers.custom.provider.apiKey.description")}
            type="password"
            revealable
            value={props.state().provider.apiKey}
            onChange={(value) => props.dispatch({ type: "provider.field", field: "apiKey", value })}
          />
        </div>

        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <h4 class="text-13-medium">{language.t("settings.providers.custom.models.title")}</h4>
            <Button
              size="normal"
              variant="neutral"
              icon="plus"
              disabled={props.state().modelEditor !== null}
              onClick={() => props.dispatch({ type: "model.opened", key: null })}
            >
              {language.t("settings.providers.custom.models.add")}
            </Button>
          </div>
          <Show
            when={props.state().provider.models.length > 0}
            fallback={<div class="settings-provider-empty">{language.t("settings.providers.custom.models.empty")}</div>}
          >
            <For each={props.state().provider.models}>
              {(model) => (
                <div class="settings-provider-row">
                  <div class="settings-provider-lead">
                    <div class="settings-provider-main">
                      <span class="settings-provider-name truncate">{model.name || model.key}</span>
                      <span class="text-11-regular text-v2-text-text-muted truncate">{model.modelID}</span>
                    </div>
                  </div>
                  <div class="flex items-center gap-1">
                    <IconButton
                      variant="ghost-muted"
                      size="large"
                      icon={<Icon name="pencil" />}
                      aria-label={language.t("settings.providers.custom.edit")}
                      onClick={() => props.dispatch({ type: "model.opened", key: model.key })}
                    />
                    <IconButton
                      variant="ghost-muted"
                      size="large"
                      icon={<Icon name="trash" />}
                      aria-label={language.t("settings.providers.custom.remove")}
                      onClick={() => props.dispatch({ type: "model.removed", key: model.key })}
                    />
                  </div>
                </div>
              )}
            </For>
          </Show>
        </div>

        <Show when={props.state().modelEditor}>
          {(editor) => (
            <div class="flex flex-col gap-3 rounded-[8px] border border-[var(--v2-border-border-base)] p-3">
              <div class="grid grid-cols-2 gap-3">
                <TextField
                  label={language.t("settings.providers.custom.model.key")}
                  value={editor().draft.key}
                  error={errorKey(editor().errors.key)}
                  onChange={field("key")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.modelID")}
                  description={language.t("settings.providers.custom.model.modelID.description")}
                  value={editor().draft.modelID}
                  error={errorKey(editor().errors.modelID)}
                  onChange={field("modelID")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.name")}
                  value={editor().draft.name}
                  onChange={field("name")}
                />
              </div>
              <div class="flex flex-col gap-2">
                <Switch checked={editor().draft.tools} onChange={toggle("tools")}>
                  {language.t("settings.providers.custom.model.tools")}
                </Switch>
                <Switch checked={editor().draft.vision} onChange={toggle("vision")}>
                  {language.t("settings.providers.custom.model.vision")}
                </Switch>
                <Switch checked={editor().draft.temperatureSupported} onChange={toggle("temperatureSupported")}>
                  {language.t("settings.providers.custom.model.temperatureSupported")}
                </Switch>
                <Switch checked={editor().draft.reasoningSupported} onChange={toggle("reasoningSupported")}>
                  {language.t("settings.providers.custom.model.reasoningSupported")}
                </Switch>
              </div>
              <Show when={editor().draft.reasoningSupported}>
                <div class="grid grid-cols-2 gap-3">
                  <TextField
                    label={language.t("settings.providers.custom.model.effortLevels")}
                    description={language.t("settings.providers.custom.model.effortLevels.description")}
                    value={editor().draft.effortLevels}
                    onChange={field("effortLevels")}
                  />
                  <TextField
                    label={language.t("settings.providers.custom.model.effortDefault")}
                    value={editor().draft.effortDefault}
                    onChange={field("effortDefault")}
                  />
                </div>
              </Show>
              <div class="grid grid-cols-2 gap-3">
                <TextField
                  label={language.t("settings.providers.custom.model.temperature")}
                  value={editor().draft.temperature}
                  onChange={field("temperature")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.topP")}
                  value={editor().draft.topP}
                  onChange={field("topP")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.frequencyPenalty")}
                  value={editor().draft.frequencyPenalty}
                  onChange={field("frequencyPenalty")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.presencePenalty")}
                  value={editor().draft.presencePenalty}
                  onChange={field("presencePenalty")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.context")}
                  value={editor().draft.context}
                  onChange={field("context")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.output")}
                  value={editor().draft.output}
                  onChange={field("output")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.reasoningField")}
                  description={language.t("settings.providers.custom.model.reasoningField.description")}
                  value={editor().draft.reasoningField}
                  onChange={field("reasoningField")}
                />
                <TextField
                  label={language.t("settings.providers.custom.model.maxTokensField")}
                  description={language.t("settings.providers.custom.model.maxTokensField.description")}
                  value={editor().draft.maxTokensField}
                  onChange={field("maxTokensField")}
                />
              </div>
              <div class="flex items-center justify-end gap-2">
                <Button size="normal" variant="ghost" onClick={() => props.dispatch({ type: "model.cancelled" })}>
                  {language.t("common.cancel")}
                </Button>
                <Button size="normal" variant="neutral" onClick={() => props.dispatch({ type: "model.committed" })}>
                  {language.t("settings.providers.custom.model.apply")}
                </Button>
              </div>
            </div>
          )}
        </Show>

        <Show when={props.state().saveError}>
          {(message) => <p class="text-13-regular text-[var(--v2-state-fg-danger)]">{message()}</p>}
        </Show>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" disabled={props.state().saving} onClick={props.onClose}>
          {language.t("common.cancel")}
        </Button>
        <Button variant="submit" disabled={props.state().saving} onClick={props.onSave}>
          {language.t("settings.providers.custom.save")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
