import { useI18n } from "@opencode/ui/context/i18n"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Tooltip } from "@opencode/ui/tooltip"
import { createCopyFeedback } from "./copy"
import "./part-copy.css"

/**
 * The copy control a timeline box offers beside its own content: reasoning text, a tool result, a markdown table or
 * quote. The box shows it on hover or focus; the button copies what the box holds, never a selection.
 */
export function PartCopyButton(props: { text: () => string | undefined }) {
  const i18n = useI18n()
  const copy = createCopyFeedback()
  const label = () => (copy.copied() ? i18n.t("ui.message.copied") : i18n.t("ui.message.copy"))

  return (
    <span data-slot="part-copy-button" data-copied={copy.copied() ? "true" : undefined}>
      <Tooltip placement="top" value={label()} forceOpen={copy.copied() || undefined}>
        <IconButton
          type="button"
          size="normal"
          variant="ghost-muted"
          aria-label={label()}
          icon={
            <>
              <Icon name="copy" data-copy-icon />
              <Icon name="check" data-check-icon />
            </>
          }
          onClick={() => {
            const text = props.text()

            if (text?.trim()) copy.copy(text)
          }}
        />
      </Tooltip>
    </span>
  )
}