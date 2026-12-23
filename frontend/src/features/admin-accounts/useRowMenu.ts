import { nextTick, shallowRef } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { AccountListItem } from '@/types'

// The shared AccountActionMenu teleports its popup to body. The page owns the
// originating row button and restores focus before a command opens a dialog.
export function useRowMenu() {
  const menu = shallowRef<{ account: AccountListItem; trigger: HTMLElement; rect: DOMRect }>()
  const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.action-menu-content button:not(:disabled)'))
  async function show(account: AccountListItem, event: Event) {
    const trigger = event.currentTarget
    if (!(trigger instanceof HTMLElement)) return
    menu.value = { account, trigger, rect: trigger.getBoundingClientRect() }
    await nextTick()
    if (menu.value?.trigger !== trigger) return
    const items = buttons()
    items[event instanceof KeyboardEvent && event.key === 'ArrowUp' ? items.length - 1 : 0]?.focus({ preventScroll: true })
  }
  function close() {
    menu.value?.trigger.focus({ preventScroll: true })
    menu.value = undefined
  }
  useEventListener(document, 'keydown', event => {
    if (!menu.value || event.defaultPrevented || event.isComposing) return
    if (event.key === 'Tab') { close(); return }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = buttons()
    const current = items.indexOf(event.target as HTMLButtonElement)
    if (current < 0) return
    event.preventDefault()
    const offset = event.key === 'ArrowDown' ? 1 : -1
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + offset + items.length) % items.length
    items[next]?.focus()
  })
  return { menu, show, close }
}
