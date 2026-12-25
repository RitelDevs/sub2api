import { nextTick, ref, watch } from 'vue'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import { popoverLayout } from '@/utils/floatingPanel'

interface FloatingMenuOptions {
  width: number
  height: number | ((panel: HTMLElement | null) => number)
  /** A radio menu focuses its selection even when opened with a pointer. */
  selectedIndex?: () => number
  /** A teleported menu needs to leave via its trigger's logical tab order. */
  teleported?: boolean
}

export function useFloatingMenu(options: FloatingMenuOptions) {
  const trigger = ref<HTMLButtonElement | null>(null)
  const panel = ref<HTMLElement | null>(null)
  const open = ref(false)
  const activeIndex = ref(0)
  const position = ref<ReturnType<typeof popoverLayout>>({})

  function close() { open.value = false }
  function closeAndFocus() {
    close()
    trigger.value?.focus({ preventScroll: true })
  }
  const owner = useOwnedPopover(open, { root: () => panel.value, trigger: () => trigger.value, close })

  function reposition() {
    if (!trigger.value || !open.value) return
    position.value = popoverLayout(
      trigger.value.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight },
      options.width,
      typeof options.height === 'function' ? options.height(panel.value) : options.height
    )
  }

  function outsideClick(event: MouseEvent) {
    const path = event.composedPath()
    if (trigger.value && path.includes(trigger.value)) return
    if (panel.value && path.includes(panel.value)) return
    close()
  }

  watch(open, (visible, _, onCleanup) => {
    if (!visible) return
    reposition()
    // Dialog content stops bubbling clicks. Keep both inline and portalled panels inside.
    document.addEventListener('click', outsideClick, true)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    onCleanup(() => {
      document.removeEventListener('click', outsideClick, true)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    })
  }, { flush: 'sync' })

  function buttons() {
    return Array.from(panel.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
  }

  function focusItem(index: number) {
    activeIndex.value = index
    // Wait for the roving tabindex and any layout changes to render before focusing.
    void nextTick(() => {
      if (open.value) buttons()[activeIndex.value]?.focus()
    })
  }

  async function show(index?: number | 'last') {
    open.value = true
    if (index === undefined) return
    if (index === 'last') {
      await nextTick()
      if (!open.value || !panel.value) return
      index = buttons().length - 1
    }
    focusItem(index)
  }

  function toggle(event: MouseEvent) {
    if (open.value) close()
    else void show(options.selectedIndex?.() ?? (event.detail === 0 ? 0 : undefined))
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return
    const onTrigger = event.currentTarget === trigger.value
    if (open.value && event.key === 'Escape') {
      // Handle this before a containing menu can dismiss itself.
      event.preventDefault()
      event.stopPropagation()
      closeAndFocus()
      return
    }
    if (!onTrigger && event.key === 'Tab' && options.teleported) {
      owner.tab(event)
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    if (onTrigger) {
      const first = event.key === 'ArrowDown' ? options.selectedIndex?.() ?? 0 : 0
      void show(event.key === 'ArrowUp' || event.key === 'End' ? 'last' : first)
      return
    }
    const items = buttons()
    if (!items.length) return
    const index = items.indexOf(event.target as HTMLButtonElement)
    const next = (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
    focusItem(event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : next)
  }

  return { trigger, panel, open, position, activeIndex, toggle, onKeydown, close, closeAndFocus }
}
