import { nextTick, watch, type ComputedRef } from 'vue'
import { useAppStore } from '@/stores'

export function useValidationToast(message: ComputedRef<string>) {
  const appStore = useAppStore()
  watch(message, (value, _, onCleanup) => {
    if (!value) return
    const id = appStore.showError(value)
    onCleanup(() => appStore.hideToast(id))
  })
}

export async function focusInvalidField(event?: Event) {
  const form = event?.currentTarget
  if (!(form instanceof HTMLFormElement)) return
  await nextTick()
  form.querySelector<HTMLInputElement>('input[aria-invalid="true"]:enabled')?.focus()
}
