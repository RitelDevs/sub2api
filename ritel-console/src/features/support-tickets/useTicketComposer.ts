import { computed, ref, type Ref } from 'vue'
import { SUPPORT_TICKET_BODY_MAX, SUPPORT_TICKET_TITLE_MAX } from '@/api/supportTickets'
import type TicketAttachmentPicker from './TicketAttachmentPicker.vue'

// Count the existing trimmed request as Go's cleanSupportTicketText/Line would.
// Defer whitespace until the next visible rune to ignore trailing gaps after control removal.
export function ticketDraftLength(raw: string, field: 'title' | 'body'): number {
  let length = 0
  let spaces = 0
  for (const char of raw.trim().replace(/\r\n?/g, '\n')) {
    if (char !== '\n' && char !== '\t' && /\p{Cc}/u.test(char)) continue
    if (/\p{White_Space}/u.test(char)) {
      if (length) spaces = field === 'title' ? 1 : spaces + 1
    } else {
      length += spaces + 1
      spaces = 0
    }
  }
  return length
}

/** One message policy for the initial ticket and both reply forms. */
export function useTicketComposer(body: Ref<string>, limit: () => number | null | undefined) {
  const picker = ref<InstanceType<typeof TicketAttachmentPicker> | null>(null)
  const fieldLimit = (capacity: number) => computed(() => {
    const value = limit()
    if (value == null) return value
    return Number.isSafeInteger(value) && value > 0 ? Math.min(value, capacity) : null
  })
  const titleMax = fieldLimit(SUPPORT_TICKET_TITLE_MAX)
  const maxChars = fieldLimit(SUPPORT_TICKET_BODY_MAX)
  const length = computed(() => ticketDraftLength(body.value, 'body'))
  const tooLong = computed(() => maxChars.value != null && length.value > maxChars.value)
  const canSend = computed(() => {
    const state = picker.value?.state
    return maxChars.value != null && length.value > 0 && !tooLong.value && !state?.pending && !state?.failed
  })
  const attachmentIds = computed(() => picker.value?.state.ids ?? [])
  return { picker, titleMax, maxChars, length, tooLong, canSend, attachmentIds }
}
