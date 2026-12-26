import { computed, ref, type Ref } from 'vue'
import { SUPPORT_TICKET_DEFAULT_MAX_MESSAGE_CHARS, supportTicketLength } from '@/api/supportTickets'
import type TicketAttachmentPicker from './TicketAttachmentPicker.vue'

/** One message policy for the initial ticket and both reply forms. */
export function useTicketComposer(body: Ref<string>, limit: () => number | undefined) {
  const picker = ref<InstanceType<typeof TicketAttachmentPicker> | null>(null)
  const maxChars = computed(() => limit() || SUPPORT_TICKET_DEFAULT_MAX_MESSAGE_CHARS)
  const length = computed(() => supportTicketLength(body.value))
  const tooLong = computed(() => length.value > maxChars.value)
  const canSend = computed(() => {
    const state = picker.value?.state
    return !!body.value.trim() && !tooLong.value && !state?.pending && !state?.failed
  })
  const attachmentIds = computed(() => picker.value?.state.ids ?? [])
  return { picker, maxChars, length, tooLong, canSend, attachmentIds }
}
