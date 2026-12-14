import { Loader } from "@opencode/ui/loader"
import { Toast, toaster } from "@opencode/ui/toast"
import { createSignal } from "solid-js"

export type ProgressToast = {
  /** Advances the counter by one finished unit. */
  step: () => void
  /** Removes the progress toast; the caller shows its final outcome toast. */
  finish: () => void
}

/**
 * A persistent loading toast for operations that outlive a moment: the counter line re-renders in
 * place under the toast's own owner, so a long publish or import never leaves the user guessing.
 */
export function showProgressToast(title: string, total?: number): ProgressToast {
  const [done, setDone] = createSignal(0)

  const id = toaster.show(
    () => (
      <Toast.Content>
        <Toast.Title>{title}</Toast.Title>
        <Toast.Description>
          <span class="flex items-center gap-2">
            <Loader class="size-3" />
            {total === undefined ? undefined : `${done()} / ${total}`}
          </span>
        </Toast.Description>
      </Toast.Content>
    ),
    { persistent: true },
  )

  return {
    step: () => setDone((value) => value + 1),
    finish: () => toaster.dismiss(id),
  }
}