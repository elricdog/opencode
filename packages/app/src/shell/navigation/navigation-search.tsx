import { Icon } from "@opencode/ui/icon"
import { TextInput } from "@opencode/ui/text-input"
import { useLanguage } from "@/runtime/i18n/language"

/** The sidebar's inline session search: narrows the loaded list to titles containing the query, as you type. */
export function NavigationSearchField(props: { query: string; onQuery: (value: string) => void }) {
  const language = useLanguage()

  return (
    <TextInput
      type="search"
      dir="auto"
      leadingIcon={<Icon name="magnifying-glass" />}
      showClearButton={props.query.length > 0}
      clearIcon="close"
      onClearClick={() => props.onQuery("")}
      aria-label={language.t("navigation.search.placeholder")}
      placeholder={language.t("navigation.search.placeholder")}
      spellcheck={false}
      autocomplete="off"
      value={props.query}
      onInput={(event) => props.onQuery(event.currentTarget.value)}
    />
  )
}