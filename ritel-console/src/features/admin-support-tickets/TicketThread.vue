<template>
  <details v-if="earlier" data-testid="ticket-history" @toggle="opened ||= ($event.target as HTMLDetailsElement).open">
    <summary class="rounded-[22px] bg-surface-2 pl-5 text-sm font-semibold">{{ t('supportTickets.detail.earlier', { count: earlier }) }}</summary>
    <TicketConversation v-if="opened" class="mt-4" :messages="messages.slice(0, earlier)" viewer="admin" />
  </details>
  <TicketConversation :messages="messages.slice(earlier)" viewer="admin" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupportTicketMessage } from '@/api/supportTickets'
import TicketConversation from '@/features/support-tickets/TicketConversation.vue'

const props = defineProps<{ messages: SupportTicketMessage[] }>()
const { t } = useI18n()
// Keep the split fixed when a poll appends a message. Don't prefetch hidden attachments.
const earlier = Math.max(0, props.messages.length - 2)
const opened = ref(false)
</script>
