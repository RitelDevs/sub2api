import { computed, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import type { SupportTicket, SupportTicketStatusFilter } from '@/api/supportTickets'

export interface DeskFilters {
  status: SupportTicketStatusFilter
  category: string
  sort: '' | 'urgency'
  keyword: string
}
interface ReturnPoint {
  filters: DeskFilters
  page: number
  id: number
  index: number
  top?: number
  scroll: number
}

// One in-memory handoff, only while this admin is in the ticket workflow.
// Do not put search text, a cached list, or customer details in history or storage.
let bookmark: (ReturnPoint & { owner: number }) | undefined
export function useDeskReturn() {
  const auth = useAuthStore()
  const router = useRouter()
  const owner = computed(() => auth.isAdmin ? auth.user?.id : undefined)
  watch(owner, id => {
    if (bookmark?.owner !== id) bookmark = undefined
  }, { immediate: true, flush: 'sync' })
  onBeforeUnmount(() => {
    const name = router.currentRoute?.value.name
    if (name !== 'AdminSupportTickets' && name !== 'AdminSupportTicketDetail') bookmark = undefined
  })

  function take() {
    const point = bookmark
    bookmark = undefined
    return point
  }

  function remember(filters: DeskFilters, rows: SupportTicket[], page: number) {
    const target = router.currentRoute?.value
    if (!owner.value || target?.name !== 'AdminSupportTicketDetail') return
    const id = Number(target.params.id)
    const index = rows.findIndex(row => row.id === id)
    if (index < 0) return
    bookmark = {
      owner: owner.value, filters, id, index, page, scroll: window.scrollY,
      top: ticketLink(id)?.getBoundingClientRect().top,
    }
  }
  return { owner, remember, take }
}

function ticketLink(id: number) {
  return document.querySelector<HTMLElement>(`[data-desk-link="${id}"]`)
}

export function restorePosition(point: ReturnPoint, rows: SupportTicket[], scrollToIndex: (index: number) => void, active: () => boolean) {
  const original = rows.findIndex(row => row.id === point.id)
  // A reply may remove the ticket from this filter or move it far down the queue.
  const index = original >= 0 && Math.abs(original - point.index) <= 1 ? original : Math.min(point.index, rows.length - 1)
  const row = rows[index]
  let attempts = 0
  let stable = 0
  const input = new AbortController()
  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
    window.addEventListener(event, () => input.abort(), { signal: input.signal, passive: true })
  }
  function canRestore() {
    if (!active() || input.signal.aborted) return false
    const focused = document.activeElement
    return !focused || focused === document.body || focused.id === 'console-main' || focused === (row && ticketLink(row.id))
  }
  function align() {
    if (!canRestore()) return input.abort()
    attempts++
    const link = row && ticketLink(row.id)
    if (!link) {
      if (row && attempts < 5) {
        scrollToIndex(index)
        requestAnimationFrame(align)
      } else {
        input.abort()
        document.querySelector<HTMLElement>('[data-desk-search]')?.focus()
      }
      return
    }
    const top = Math.min(Math.max(point.top ?? 100, 12), Math.max(12, window.innerHeight - 156))
    // Virtual rows are remeasured after the first paint, especially on small screens.
    const delta = link.getBoundingClientRect().top - top
    stable = Math.abs(delta) < 1 ? stable + 1 : 0
    if (!stable) window.scrollBy({ top: delta, behavior: 'instant' })
    if (document.activeElement !== link) link.focus({ preventScroll: true })
    if (stable < 3 && attempts < 12) requestAnimationFrame(align)
    else input.abort()
  }
  requestAnimationFrame(() => {
    if (!canRestore()) return input.abort()
    window.scrollTo({ top: point.scroll, behavior: 'instant' })
    requestAnimationFrame(align)
  })
}
