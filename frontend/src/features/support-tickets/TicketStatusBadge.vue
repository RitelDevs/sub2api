<template>
  <span
    class="inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
    :class="SUPPORT_TICKET_STATUS_CLASSES[status]"
    data-testid="ticket-status"
    :data-status="status"
  >{{ statusText }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupportTicketStatus } from '@/api/supportTickets'
import { SUPPORT_TICKET_STATUS_CLASSES } from './supportTickets'

const props = defineProps<{ status: SupportTicketStatus }>()
const { t, te } = useI18n()
const statusText = computed(() => {
  const key = `supportTickets.status.${props.status}`
  return typeof te === 'function' && !te(key) ? props.status : t(key)
})
</script>
