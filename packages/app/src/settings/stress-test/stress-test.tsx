import type {
  ExperimentalStressTestRunInput,
  StressTestRequestResult,
  StressTestRun,
  StressTestSummary,
} from "@opencode/client/promise"
import { Button } from "@opencode/ui/button"
import { Loader } from "@opencode/ui/loader"
import { Select } from "@opencode/ui/select"
import { Spinner } from "@opencode/ui/spinner"
import { TextInput } from "@opencode/ui/text-input"
import { createEffect, createMemo, For, Index, type Accessor, type JSX, on, onMount, Show, untrack } from "solid-js"
import { useModels } from "@/providers/models/models"
import { useServer } from "@/runtime/server/current"
import { useLanguage } from "@/runtime/i18n/language"
import { formatRequestError } from "@/runtime/server/errors"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { stressTestConfig } from "./config"
import { DEFAULT_STRESS_TEST_FORM, StressTestFormSchema } from "./persistence"
import {
  stressTestCanStart,
  stressTestCurrentRun,
  stressTestError,
  stressTestPolling,
  stressTestRunFailed,
  type StressTestState,
} from "./machine"
import "@/settings/settings.css"
import "./stress-test.css"

const RESULT_PREVIEW_LIMIT = 200

const statusKeys = {
  running: "settings.stressTest.status.running",
  completed: "settings.stressTest.status.completed",
  cancelled: "settings.stressTest.status.cancelled",
  error: "settings.stressTest.status.error",
} as const

type Language = ReturnType<typeof useLanguage>

function Field(props: { label: string; description?: string; children: JSX.Element }) {
  return (
    <div class="settings-stress-test-field">
      <span class="settings-stress-test-field-label">{props.label}</span>
      <Show when={props.description}>
        <span class="settings-stress-test-field-description">{props.description}</span>
      </Show>
      <div class="settings-stress-test-field-control">{props.children}</div>
    </div>
  )
}

function number(language: Language, value: number) {
  return new Intl.NumberFormat(language.intl(), { maximumFractionDigits: 1 }).format(value)
}

function optionalNumber(language: Language, value: number | undefined) {
  return value === undefined ? "—" : number(language, value)
}

function date(language: Language, value: number) {
  return new Intl.DateTimeFormat(language.intl(), { dateStyle: "medium", timeStyle: "short" }).format(value)
}

function statusLabel(language: Language, status: StressTestRun["status"]) {
  return language.t(statusKeys[status])
}

function modelLabel(run: StressTestRun) {
  return `${run.config.model.providerID} / ${run.config.model.id}`
}

const summaryMetricDefinitions = [
  {
    label: "settings.stressTest.metric.requests",
    value: (summary: StressTestSummary, language: Language) => number(language, summary.requests),
  },
  {
    label: "settings.stressTest.metric.succeeded",
    value: (summary: StressTestSummary, language: Language) => number(language, summary.succeeded),
  },
  {
    label: "settings.stressTest.metric.failed",
    value: (summary: StressTestSummary, language: Language) => number(language, summary.failed),
  },
  {
    label: "settings.stressTest.metric.totalMs",
    value: (summary: StressTestSummary, language: Language) => number(language, summary.totalMs),
  },
  {
    label: "settings.stressTest.metric.averageTotalMs",
    value: (summary: StressTestSummary, language: Language) => optionalNumber(language, summary.averageTotalMs),
  },
  {
    label: "settings.stressTest.metric.averageTtftMs",
    value: (summary: StressTestSummary, language: Language) => optionalNumber(language, summary.averageTtftMs),
  },
  {
    label: "settings.stressTest.metric.averagePrefill",
    value: (summary: StressTestSummary, language: Language) =>
      optionalNumber(language, summary.averagePrefillTokensPerSecond),
  },
  {
    label: "settings.stressTest.metric.averageDecode",
    value: (summary: StressTestSummary, language: Language) =>
      optionalNumber(language, summary.averageDecodeTokensPerSecond),
  },
  {
    label: "settings.stressTest.metric.inputTokens",
    value: (summary: StressTestSummary, language: Language) => number(language, summary.inputTokens),
  },
  {
    label: "settings.stressTest.metric.outputTokens",
    value: (summary: StressTestSummary, language: Language) => number(language, summary.outputTokens),
  },
  {
    label: "settings.stressTest.metric.reasoningTokens",
    value: (summary: StressTestSummary, language: Language) => number(language, summary.reasoningTokens),
  },
] as const

const requestMetricDefinitions = [
  {
    label: "settings.stressTest.metric.totalMs",
    value: (result: StressTestRequestResult, language: Language) => number(language, result.totalMs),
  },
  {
    label: "settings.stressTest.metric.ttftMs",
    value: (result: StressTestRequestResult, language: Language) => optionalNumber(language, result.ttftMs),
  },
  {
    label: "settings.stressTest.metric.prefill",
    value: (result: StressTestRequestResult, language: Language) =>
      optionalNumber(language, result.prefillTokensPerSecond),
  },
  {
    label: "settings.stressTest.metric.decode",
    value: (result: StressTestRequestResult, language: Language) =>
      optionalNumber(language, result.decodeTokensPerSecond),
  },
  {
    label: "settings.stressTest.metric.inputTokens",
    value: (result: StressTestRequestResult, language: Language) => optionalNumber(language, result.inputTokens),
  },
  {
    label: "settings.stressTest.metric.outputTokens",
    value: (result: StressTestRequestResult, language: Language) => optionalNumber(language, result.outputTokens),
  },
  {
    label: "settings.stressTest.metric.reasoningTokens",
    value: (result: StressTestRequestResult, language: Language) => optionalNumber(language, result.reasoningTokens),
  },
] as const

function RequestCard(props: { result: Accessor<StressTestRequestResult>; language: Language }) {
  return (
    <article class="settings-stress-test-request">
      <div class="settings-stress-test-request-heading">
        <span>
          {props.language.t("settings.stressTest.requestPosition", {
            cycle: props.result().cycle,
            slot: props.result().slot,
          })}
        </span>
        <span>{statusLabel(props.language, props.result().status)}</span>
      </div>
      <dl class="settings-stress-test-metrics settings-stress-test-request-metrics">
        <For each={requestMetricDefinitions}>
          {(metric) => (
            <div>
              <dt>{props.language.t(metric.label)}</dt>
              <dd>{metric.value(props.result(), props.language)}</dd>
            </div>
          )}
        </For>
      </dl>
      <Show when={props.result().error}>
        <p class="settings-stress-test-error">{props.result().error}</p>
      </Show>
    </article>
  )
}

function CurrentRun(props: { run: Accessor<StressTestRun>; state: Accessor<StressTestState>; language: Language }) {
  const visibleResults = createMemo(() => props.run().results.slice(-RESULT_PREVIEW_LIMIT))

  const status = () => {
    if (props.state().type === "cancelling") return props.language.t("settings.stressTest.status.cancelling")

    if (props.state().type === "runFailed") return statusLabel(props.language, "error")

    return statusLabel(props.language, props.run().status)
  }

  return (
    <section class="settings-section">
      <div class="settings-stress-test-section-heading">
        <h3 class="settings-section-title">{props.language.t("settings.stressTest.current")}</h3>
        <span class="settings-stress-test-status">
          <Show when={props.state().type === "running" && props.run().status === "running"}>
            <Spinner width={14} height={14} />
          </Show>
          {status()}
        </span>
      </div>
      <div class="settings-stress-test-run-meta">
        <bdi>{modelLabel(props.run())}</bdi>
        <Show when={props.run().config.model.variant}>
          <span>{props.run().config.model.variant}</span>
        </Show>
        <time datetime={new Date(props.run().createdAt).toISOString()}>{date(props.language, props.run().createdAt)}</time>
      </div>
      <Show when={props.run().error}>
        <p class="settings-stress-test-error" role="alert">
          {props.run().error}
        </p>
      </Show>
      <Show when={props.run().summary}>
        {(summary) => (
          <div>
            <h4 class="settings-stress-test-subtitle">{props.language.t("settings.stressTest.summary")}</h4>
            <dl class="settings-stress-test-metrics">
              <For each={summaryMetricDefinitions}>
                {(metric) => (
                  <div>
                    <dt>{props.language.t(metric.label)}</dt>
                    <dd>{metric.value(summary(), props.language)}</dd>
                  </div>
                )}
              </For>
            </dl>
          </div>
        )}
      </Show>
      <div>
        <h4 class="settings-stress-test-subtitle">{props.language.t("settings.stressTest.results")}</h4>
        <Show
          when={props.run().results.length > 0}
          fallback={<p class="settings-stress-test-empty">{props.language.t("settings.stressTest.resultsEmpty")}</p>}
        >
          <div class="settings-stress-test-requests">
            <Index each={visibleResults()}>
              {(result) => <RequestCard result={result} language={props.language} />}
            </Index>
          </div>
          <Show when={props.run().results.length > RESULT_PREVIEW_LIMIT}>
            <p class="settings-stress-test-empty">
              {props.language.plural("settings.stressTest.resultsPreview", props.run().results.length, {
                shown: visibleResults().length,
                total: props.run().results.length,
              })}
            </p>
          </Show>
        </Show>
      </div>
    </section>
  )
}

export function SettingsStressTest(props: { headerAction?: JSX.Element }) {
  const language = useLanguage()
  const server = useServer()
  const models = useModels()
  const stressTest = server.ctx.stressTest
  const state = stressTest.state

  const [form, setForm, , formReady] = persisted(
    Persist.serverGlobal(server.ctx.sdk.scope, "settings-v2.stress-test"),
    StressTestFormSchema,
    { ...DEFAULT_STRESS_TEST_FORM },
  )

  const providerIDs = createMemo(() => [...new Set(models.list().map((item) => item.provider.id))])

  const providerModels = createMemo(() =>
    models.list().filter((item) => item.provider.id === form.providerID),
  )

  const selectedModel = createMemo(() => providerModels().find((item) => item.id === form.modelID))

  const variantOptions = createMemo(() => [
    "default",
    ...Object.keys(selectedModel()?.variants ?? {}).filter((value) => value !== "default"),
  ])

  const config = createMemo(() => stressTestConfig(form))

  const canStart = () =>
    stressTestCanStart(state()) &&
    formReady() &&
    !!config() &&
    models.catalogReady() &&
    models.list().length > 0

  const catalogFailure = createMemo(() => {
    const catalog = models.catalogState()

    return !models.catalogReady() && catalog.type === "error" ? catalog : undefined
  })

  const providerName = (id: string) =>
    models.list().find((item) => item.provider.id === id)?.provider.name ?? id

  const modelName = (id: string) => providerModels().find((item) => item.id === id)?.name ?? id

  createEffect(
    on(
      () => ({ items: models.list(), ready: formReady() }),
      ({ items, ready }) => {
        if (!ready) return

        const current = untrack(() => form)
        const providerID = items.find((item) => item.provider.id === current.providerID)?.provider.id ?? items[0]?.provider.id ?? ""
        const providerItems = items.filter((item) => item.provider.id === providerID)
        const model = providerItems.find((item) => item.id === current.modelID) ?? providerItems[0]

        const variant =
          model && current.variant !== "default" && Object.hasOwn(model.variants ?? {}, current.variant)
            ? current.variant
            : "default"

        setForm({ providerID, modelID: model?.id ?? "", variant })
      },
    ),
  )

  onMount(() => stressTest.activate())

  const start = () => {
    const input: ExperimentalStressTestRunInput | undefined = config()

    if (!input || !canStart()) return

    stressTest.start(input)
  }

  const cancel = () => stressTest.cancel()
  const retryHistory = () => stressTest.retryHistory()

  return (
    <>
      <div class="settings-tab-header">
        <div class="settings-tab-header-row">
          <div class="flex min-w-0 flex-col gap-1">
            <h2 class="settings-tab-title">{language.t("settings.tab.stressTest")}</h2>
            <span class="text-11-regular text-v2-text-text-muted">
              {language.t("settings.stressTest.description")}
            </span>
          </div>
          <div class="settings-tab-header-actions">{props.headerAction}</div>
        </div>
      </div>

      <div class="settings-tab-body settings-stress-test">
        <section class="settings-section">
          <div>
            <h3 class="settings-section-title">{language.t("settings.stressTest.configuration")}</h3>
            <p class="settings-stress-test-section-description">
              {language.t("settings.stressTest.configurationDescription")}
            </p>
          </div>
          <div class="settings-stress-test-grid">
            <Field label={language.t("settings.stressTest.provider")}>
              <Select
                appearance="base"
                fitViewport
                aria-label={language.t("settings.stressTest.provider")}
                options={providerIDs()}
                current={form.providerID || undefined}
                placeholder={language.t("settings.stressTest.selectProvider")}
                label={providerName}
                onSelect={(value) => {
                  if (!value) return
                  const first = models.list().find((item) => item.provider.id === value)

                  setForm({ providerID: value, modelID: first?.id ?? "", variant: "default" })
                }}
              />
            </Field>
            <Field label={language.t("settings.stressTest.model")}>
              <Select
                appearance="base"
                fitViewport
                aria-label={language.t("settings.stressTest.model")}
                options={providerModels().map((item) => item.id)}
                current={form.modelID || undefined}
                placeholder={language.t("settings.stressTest.selectModel")}
                label={modelName}
                onSelect={(value) => value && setForm({ modelID: value, variant: "default" })}
              />
            </Field>
            <Field
              label={language.t("settings.stressTest.variant")}
              description={language.t("settings.stressTest.variantDescription")}
            >
              <Select
                appearance="base"
                fitViewport
                aria-label={language.t("settings.stressTest.variant")}
                options={variantOptions()}
                current={form.variant}
                label={(value) => (value === "default" ? language.t("common.default") : value)}
                onSelect={(value) => value !== null && setForm("variant", value)}
              />
            </Field>
            <Field label={language.t("settings.stressTest.slots")}>
              <TextInput
                aria-label={language.t("settings.stressTest.slots")}
                type="number"
                min={1}
                max={32}
                step={1}
                numeric
                value={form.slots}
                onInput={(event) => setForm("slots", event.currentTarget.value)}
              />
            </Field>
            <Field label={language.t("settings.stressTest.contextTokens")}>
              <TextInput
                aria-label={language.t("settings.stressTest.contextTokens")}
                type="number"
                min={1}
                max={131072}
                step={1}
                numeric
                value={form.contextTokens}
                onInput={(event) => setForm("contextTokens", event.currentTarget.value)}
              />
            </Field>
            <Field label={language.t("settings.stressTest.cycles")}>
              <TextInput
                aria-label={language.t("settings.stressTest.cycles")}
                type="number"
                min={1}
                max={100}
                step={1}
                numeric
                value={form.cycles}
                onInput={(event) => setForm("cycles", event.currentTarget.value)}
              />
            </Field>
            <Field
              label={language.t("settings.stressTest.reasoning")}
              description={language.t("settings.stressTest.reasoningDescription")}
            >
              <TextInput
                aria-label={language.t("settings.stressTest.reasoning")}
                placeholder={language.t("settings.stressTest.modelDefault")}
                value={form.reasoning}
                onInput={(event) => setForm("reasoning", event.currentTarget.value)}
              />
            </Field>
            <Field label={language.t("settings.stressTest.maxOutputTokens")}>
              <TextInput
                aria-label={language.t("settings.stressTest.maxOutputTokens")}
                type="number"
                min={1}
                max={32768}
                step={1}
                numeric
                value={form.maxOutputTokens}
                onInput={(event) => setForm("maxOutputTokens", event.currentTarget.value)}
              />
            </Field>
            <Field label={language.t("settings.stressTest.temperature")}>
              <TextInput
                aria-label={language.t("settings.stressTest.temperature")}
                type="number"
                min={0}
                max={2}
                step={0.1}
                numeric
                value={form.temperature}
                onInput={(event) => setForm("temperature", event.currentTarget.value)}
              />
            </Field>
          </div>
          <Show when={models.catalogReady() && models.list().length > 0 && !config()}>
            <p class="settings-stress-test-error" role="alert">
              {language.t("settings.stressTest.invalid")}
            </p>
          </Show>
          <Show when={!models.catalogReady() && models.catalogState().type !== "error"}>
            <div class="settings-stress-test-actions">
              <Loader aria-label={language.t("common.loading")} />
              <span class="settings-stress-test-empty">{language.t("common.loading")}</span>
            </div>
          </Show>
          <Show when={catalogFailure()} keyed>
            {(catalog) => (
              <div class="settings-stress-test-actions settings-stress-test-catalog-error">
                <p class="settings-stress-test-error" role="alert">
                  {formatRequestError(catalog.error, language.t, language.t("common.requestFailed"))}
                </p>
                <Button size="small" variant="outline" onClick={models.retryCatalog}>
                  {language.t("common.retry")}
                </Button>
              </div>
            )}
          </Show>
          <Show when={models.catalogReady() && models.list().length === 0}>
            <p class="settings-stress-test-empty">{language.t("settings.stressTest.modelsEmpty")}</p>
          </Show>
          <div class="settings-stress-test-actions">
            <Show when={stressTestPolling(state())}>
              <Button
                variant="danger"
                icon="close"
                disabled={state().type === "cancelling"}
                onClick={cancel}
              >
                {state().type === "cancelling"
                  ? language.t("settings.stressTest.cancelling")
                  : language.t("settings.stressTest.cancel")}
              </Button>
            </Show>
            <Show when={stressTestRunFailed(state())}>
              <Button variant="outline" onClick={stressTest.retryRun}>
                {language.t("common.retry")}
              </Button>
              <Button variant="danger" icon="close" onClick={cancel}>
                {language.t("settings.stressTest.cancel")}
              </Button>
              <Button variant="outline" onClick={stressTest.dismiss}>
                {language.t("common.dismiss")}
              </Button>
            </Show>
            <Show when={!stressTestPolling(state()) && !stressTestRunFailed(state())}>
              <Button
                variant="submit"
                icon="speed-test"
                disabled={!canStart()}
                onClick={start}
              >
                {state().type === "starting"
                  ? language.t("settings.stressTest.starting")
                  : language.t("settings.stressTest.start")}
              </Button>
              <Show when={state().type === "starting"}>
                <Loader aria-label={language.t("settings.stressTest.starting")} />
              </Show>
            </Show>
          </div>
          <Show when={stressTestError(state())}>
            <p class="settings-stress-test-error" role="alert">
              {stressTestError(state())}
            </p>
          </Show>
        </section>

        <Show when={stressTestCurrentRun(state())}>
          {(run) => <CurrentRun run={run} state={state} language={language} />}
        </Show>
        <Show when={!stressTestCurrentRun(state()) && state().type !== "starting"}>
          <p class="settings-stress-test-empty">{language.t("settings.stressTest.currentEmpty")}</p>
        </Show>

        <section class="settings-section">
          <div class="settings-stress-test-section-heading">
            <h3 class="settings-section-title">{language.t("settings.stressTest.history")}</h3>
            <Show when={state().history.status === "loading"}>
              <Loader aria-label={language.t("common.loading")} />
            </Show>
          </div>
          <Show when={state().history.status === "error"}>
            <div class="settings-stress-test-history-error">
              <p class="settings-stress-test-error" role="alert">
                {state().history.error}
              </p>
              <Button size="small" variant="outline" onClick={retryHistory}>
                {language.t("common.retry")}
              </Button>
            </div>
          </Show>
          <Show
            when={state().history.items.length > 0}
            fallback={
              <Show when={state().history.status === "ready"}>
                <p class="settings-stress-test-empty">{language.t("settings.stressTest.historyEmpty")}</p>
              </Show>
            }
          >
            <div class="settings-stress-test-history">
              <For each={state().history.items}>
                {(run) => (
                  <div class="settings-stress-test-history-row">
                    <div class="settings-stress-test-history-main">
                      <bdi>{modelLabel(run)}</bdi>
                      <time datetime={new Date(run.createdAt).toISOString()}>{date(language, run.createdAt)}</time>
                    </div>
                    <div class="settings-stress-test-history-meta">
                      <span>{statusLabel(language, run.status)}</span>
                      <Show when={run.summary} keyed>
                        {(summary) => (
                          <span>{language.plural("settings.stressTest.historyRequests", summary.requests)}</span>
                        )}
                      </Show>
                    </div>
                    <Show when={run.error}>
                      <p class="settings-stress-test-error">{run.error}</p>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </section>
      </div>
    </>
  )
}
