<template>
  <ol class="grid min-w-0 grid-cols-1" :class="viewer === 'user' ? 'user-thread gap-4' : 'gap-6'" data-testid="ticket-conversation">
    <li
      v-for="message in messages"
      :key="message.id"
      class="flex gap-3"
      :class="isMine(message) ? 'justify-end' : 'justify-start'"
      data-testid="ticket-message"
      :data-role="message.author_role"
    >
      <BrandShape v-if="!isMine(message)" class="mt-7 max-sm:hidden" :shape="viewer === 'user' ? 'clover' : 'cookie9'" tone="blue" :size="44">
        <Icon :name="viewer === 'user' ? 'chat' : 'user'" size="md" aria-hidden="true" />
      </BrandShape>
      <div class="message-content min-w-0 max-w-[88%] sm:max-w-[72%]">
        <p class="mb-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 px-1 text-sm" :class="{ 'justify-end': isMine(message) }">
          <span class="font-semibold" data-testid="ticket-message-author">{{ authorLabel(message) }}</span>
          <time class="tabular-nums text-ink-muted" :datetime="message.created_at">{{ formatTimestamp(message.created_at) }}</time>
        </p>
        <div class="ticket-bubble" :data-mine="isMine(message) || undefined">
          <TicketMessageBody :text="message.body" />
          <TicketAttachmentGallery
            v-if="message.attachments?.length"
            :key="viewer"
            :attachments="message.attachments"
            :admin="viewer === 'admin'"
          />
        </div>
      </div>
    </li>
  </ol>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { SupportTicketMessage, SupportTicketRole } from '@/api/supportTickets'
import { formatTimestamp } from '@/utils/consoleDisplay'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import TicketAttachmentGallery from './TicketAttachmentGallery.vue'
import TicketMessageBody from './TicketMessageBody.vue'

// viewer decides which side is "mine" and how authors are named.
const props = defineProps<{ messages: SupportTicketMessage[]; viewer: SupportTicketRole }>()
const { t } = useI18n()

function isMine(message: SupportTicketMessage) {
  return message.author_role === props.viewer
}

function authorLabel(message: SupportTicketMessage) {
  if (props.viewer === 'user') {
    return message.author_role === 'user' ? t('supportTickets.detail.you') : t('supportTickets.detail.staff')
  }
  return message.author_role === 'admin'
    ? message.author_name || t('supportTickets.detail.staff')
    : t('supportTickets.detail.user')
}
</script>

<style scoped>
.ticket-bubble { width: fit-content; max-width: 100%; padding: 14px 20px; border-radius: 10px 26px 26px 26px; background: var(--ritel-surface-3); }
.ticket-bubble[data-mine] { margin-left: auto; border-radius: 26px 10px 26px 26px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.user-thread .ticket-bubble { padding: 10px 16px; overflow-wrap: anywhere; }
.user-thread.latest li:last-child .ticket-bubble:not([data-mine]) { background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
@media (max-width: 639px) {
  .user-thread { gap: 12px; }
  .user-thread .ticket-bubble { padding: 8px 14px; }
}
@media (max-width: 360px) {
  .user-thread .message-content { max-width: 100%; }
}
</style>
