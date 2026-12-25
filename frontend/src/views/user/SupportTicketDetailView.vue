<template>
  <AppLayout :title="detail?.ticket.title ?? t('supportTickets.detail.number', { id: ticketId })">
    <template #actions>
      <router-link to="/support-tickets" class="btn btn-ghost btn-icon" :title="t('supportTickets.detail.back')" :aria-label="t('supportTickets.detail.back')"><Icon name="arrowLeft" size="md" /></router-link>
      <button v-if="detail && !closed" type="button" class="btn btn-secondary" :disabled="busy" data-testid="ticket-close" @click="confirmClose = true">{{ t('supportTickets.detail.close') }}</button>
    </template>

    <div class="open-page max-w-5xl">
      <LoadingRegion v-if="loading && !detail"><div class="skeleton h-96 !rounded-[36px]"></div></LoadingRegion>
      <div v-else-if="loadError" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert" data-testid="ticket-load-error">
        {{ loadError }}<button type="button" class="btn btn-secondary btn-sm" @click="load()">{{ t('common.retry') }}</button>
      </div>
      <template v-else-if="detail">
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums text-ink-muted">
          <TicketStatusBadge :status="detail.ticket.status" />
          <span v-if="detail.ticket.category">{{ detail.ticket.category }}</span>
          <span>#{{ detail.ticket.id }}</span>
        </p>
        <TicketRestrictionNotice :banned="ticketStore.banned" :until="tempBanUntil" />
        <div :key="ticketId" class="card card-body grid grid-cols-1 gap-8">
          <TicketConversation :messages="detail.messages" viewer="user" />
          <div v-if="closed" class="flex flex-wrap items-center justify-between gap-3 rounded-[26px] bg-surface-2 py-3 pl-5 pr-3" data-testid="ticket-closed">
            <span>{{ detail.ticket.closed_by_role === 'admin' ? t('supportTickets.detail.closedBySupport') : t('supportTickets.detail.closedByYou') }}</span>
            <button type="button" class="btn btn-secondary" :disabled="busy || blocked" data-testid="ticket-reopen" @click="reopen">{{ t('supportTickets.detail.reopen') }}</button>
          </div>
          <TicketReplyBox
            v-else-if="!blocked" v-model="reply" :placeholder="t('supportTickets.detail.replyPlaceholder')"
            :sending="busy" :max-chars="ticketStore.maxMessageChars"
            :attachment-max-bytes="ticketStore.attachmentMaxBytes"
            :attachment-max-per-message="ticketStore.attachmentMaxPerMessage"
            @submit="send"
          />
        </div>
      </template>
    </div>

    <ConfirmDialog :busy="closeAction.busy.value || busy"
      :show="confirmClose"
      :title="t('supportTickets.detail.close')"
      :message="t('supportTickets.detail.closeConfirm')"
      :confirm-text="t('supportTickets.detail.close')"
      danger
      @confirm="close"
      @cancel="confirmClose = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import TicketConversation from '@/features/support-tickets/TicketConversation.vue'
import TicketReplyBox from '@/features/support-tickets/TicketReplyBox.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import TicketRestrictionNotice from '@/features/support-tickets/TicketRestrictionNotice.vue'
import { useTicketRestriction } from '@/features/support-tickets/useTicketRestriction'
import { useTicketDetail } from '@/features/support-tickets/useTicketDetail'
import { closeMyTicket, getMyTicket, reopenMyTicket, replyMyTicket } from '@/api/supportTickets'
import { useSupportTicketStore } from '@/stores/supportTickets'

const { t } = useI18n()
const route = useRoute()
const ticketStore = useSupportTicketStore()
const ticketId = computed(() => Number(route.params.id))
const { detail, closed, reply, loading, loadError, busy, load, update } = useTicketDetail(ticketId, getMyTicket)
const { blocked, tempBanUntil } = useTicketRestriction(() => ticketStore.banned, () => ticketStore.tempBannedUntil)
const confirmClose = ref(false)
const closeAction = useConfirmedAction(() => ({ active: confirmClose.value, identity: ticketId.value }))
watch(ticketId, () => { confirmClose.value = false }, { flush: 'sync' })

function send(body: string, attachmentIds: number[]) {
  if (blocked.value) return
  return update(id => replyMyTicket(id, body, attachmentIds), 'supportTickets.detail.sent', () => { reply.value = '' })
}

function close() {
  return closeAction.run(isCurrent => update(closeMyTicket, 'supportTickets.detail.closed', () => {
    confirmClose.value = false
  }, isCurrent))
}

function reopen() {
  if (!blocked.value) return update(reopenMyTicket, 'supportTickets.detail.reopened')
}
</script>
