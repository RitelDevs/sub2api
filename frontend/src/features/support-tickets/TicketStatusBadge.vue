<template>
  <StatusBadge class="shrink-0" :tone="yourTurn ? 'primary' : SUPPORT_TICKET_TONES[status]" data-testid="ticket-status" :status="status" :label="statusText" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupportTicketStatus } from '@/api/supportTickets'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { SUPPORT_TICKET_TONES } from './supportTickets'

const props = defineProps<{ status: SupportTicketStatus; user?: boolean; blocked?: boolean }>()
const { t, te } = useI18n()
const yourTurn = computed(() => props.user && !props.blocked && props.status === 'replied')
const statusText = computed(() => {
  if (yourTurn.value) return t('supportTickets.inbox.yourTurn')
  if (props.user && props.status === 'pending') return t('supportTickets.inbox.waiting')
  const key = `supportTickets.status.${props.status}`
  return typeof te === 'function' && !te(key) ? props.status : t(key)
})
</script>
