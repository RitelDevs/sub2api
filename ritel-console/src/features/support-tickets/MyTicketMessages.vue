<template>
  <div class="card grid min-w-0 grid-cols-1 gap-4 p-4 sm:p-6">
    <details v-if="earlierCount" data-testid="ticket-history" @toggle="historyOpened ||= ($event.target as HTMLDetailsElement).open">
      <summary class="rounded-[22px] bg-surface-2 pl-5 text-sm font-semibold">
        {{ t('supportTickets.detail.earlier', { count: earlierCount }) }}
      </summary>
      <TicketConversation v-if="historyOpened" :messages="messages.slice(0, earlierCount)" viewer="user" class="mt-4" />
    </details>
    <TicketConversation :messages="messages.slice(earlierCount)" viewer="user" class="latest" />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupportTicketMessage } from '@/api/supportTickets'
import TicketConversation from './TicketConversation.vue'

const props = defineProps<{ messages: SupportTicketMessage[] }>()
const { t } = useI18n()
// Keep the split stable as replies arrive. Older attachments load only on first expansion.
const earlierCount = Math.max(0, props.messages.length - 3)
const historyOpened = ref(false)
</script>
