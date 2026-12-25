<template>
  <AppLayout :title="!detail || longSubject ? t('supportTickets.detail.number', { id: ticketId }) : detail.ticket.title">
    <template #actions>
      <router-link to="/support-tickets" class="btn btn-ghost btn-icon" :title="t('supportTickets.detail.back')" :aria-label="t('supportTickets.detail.back')">
        <Icon name="arrowLeft" size="md" aria-hidden="true" />
      </router-link>
      <span v-if="ticketInfo" class="min-w-0 tabular-nums text-ink-muted [overflow-wrap:anywhere]">{{ ticketInfo }}</span>
      <button v-if="detail && !closed && !blocked && (longSubject || detail.messages.length > 3)" type="button" class="btn btn-secondary btn-md" @click="focusReply">
        {{ t('supportTickets.detail.goToReply') }}<Icon name="arrowDown" size="sm" aria-hidden="true" />
      </button>
    </template>

    <div class="open-page max-w-5xl">
      <LoadingRegion v-if="loading && !detail"><div class="skeleton h-96 !rounded-[36px]"></div></LoadingRegion>
      <div v-else-if="loadError" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert" data-testid="ticket-load-error">
        {{ loadError }}<button type="button" class="btn btn-secondary btn-sm" @click="load()">{{ t('common.retry') }}</button>
      </div>
      <template v-else-if="detail">
        <details v-if="longSubject" class="group" data-testid="ticket-full-subject">
          <summary class="rounded-[22px] bg-surface-2 py-3 pl-5 font-semibold"><span class="line-clamp-2 group-open:line-clamp-none">{{ detail.ticket.title }}</span></summary>
        </details>
        <TicketRestrictionNotice :banned="ticketStore.banned" :until="tempBanUntil" />
        <MyTicketMessages :key="threadKey" :messages="detail.messages" />
        <div v-if="closed" class="card flex flex-wrap items-center justify-between gap-3 py-3 pl-5 pr-3" data-testid="ticket-closed">
          <span class="flex items-center gap-2">
            <Icon name="checkCircle" size="md" aria-hidden="true" />
            {{ detail.ticket.closed_by_role === 'admin' ? t('supportTickets.detail.closedBySupport') : t('supportTickets.detail.closedByYou') }}
          </span>
          <button type="button" class="btn btn-primary" :disabled="busy || blocked" data-testid="ticket-reopen" @click="reopen">
            {{ t('supportTickets.detail.reopen') }}
          </button>
        </div>
        <div v-else class="flex flex-wrap items-center justify-between gap-2 pl-2">
          <TicketStatusBadge user :blocked="blocked" :status="detail.ticket.status" />
          <button type="button" class="btn btn-secondary btn-md" :disabled="busy" data-testid="ticket-close" @click="confirmClose = true">
            <Icon name="check" size="sm" aria-hidden="true" />{{ t('supportTickets.detail.resolve') }}
          </button>
        </div>
        <!-- A remote close can interrupt a draft. Keep its uploads only for this ticket. -->
        <KeepAlive :key="threadKey">
          <TicketReplyBox
            v-if="!closed && !blocked" ref="composer" v-model="reply" :placeholder="t('supportTickets.detail.replyPlaceholder')"
            :sending="busy" :max-chars="ticketStore.maxMessageChars"
            :attachment-max-bytes="ticketStore.attachmentMaxBytes"
            :attachment-max-per-message="ticketStore.attachmentMaxPerMessage"
            @submit="send"
          />
        </KeepAlive>
      </template>
    </div>

    <ConfirmDialog
      :busy="closeAction.busy.value || busy" :show="confirmClose"
      :title="t('supportTickets.detail.close')" :message="t('supportTickets.detail.closeConfirm')"
      :confirm-text="t('supportTickets.detail.close')" @confirm="close" @cancel="confirmClose = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import MyTicketMessages from '@/features/support-tickets/MyTicketMessages.vue'
import TicketReplyBox from '@/features/support-tickets/TicketReplyBox.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import TicketRestrictionNotice from '@/features/support-tickets/TicketRestrictionNotice.vue'
import { useTicketRestriction } from '@/features/support-tickets/useTicketRestriction'
import { useTicketDetail } from '@/features/support-tickets/useTicketDetail'
import { useAuthStore } from '@/stores/auth'
import { closeMyTicket, getMyTicket, reopenMyTicket, replyMyTicket, supportTicketLength } from '@/api/supportTickets'
import { useSupportTicketStore } from '@/stores/supportTickets'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const ticketStore = useSupportTicketStore()
const ticketId = computed(() => Number(route.params.id))
const threadKey = computed(() => `${auth.user?.id}:${ticketId.value}`)
const { detail, closed, reply, loading, loadError, busy, load, update } = useTicketDetail(ticketId, getMyTicket, () => auth.user?.id)
// Titles can be as long as a message. Keep a long subject readable without filling the page heading.
const longSubject = computed(() => supportTicketLength(detail.value?.ticket.title ?? '') > 60)
const ticketInfo = computed(() => {
  const ticket = detail.value?.ticket
  if (!ticket) return ''
  return [!longSubject.value && `#${ticket.id}`, ticket.category].filter(Boolean).join(' · ')
})
const { blocked, tempBanUntil } = useTicketRestriction(() => ticketStore.banned, () => ticketStore.tempBannedUntil)
const composer = ref<InstanceType<typeof TicketReplyBox>>()
const confirmClose = ref(false)
const closeAction = useConfirmedAction(() => ({ active: confirmClose.value, identity: threadKey.value }))
watch([threadKey, closed], () => { confirmClose.value = false }, { flush: 'sync' })

function focusReply() {
  composer.value?.focus()
}

function send(body: string, attachmentIds: number[]) {
  if (blocked.value || closed.value) return
  return update(id => replyMyTicket(id, body, attachmentIds), 'supportTickets.detail.sent', () => { reply.value = '' })
}

function close() {
  return closeAction.run(isCurrent => update(closeMyTicket, 'supportTickets.detail.closed', undefined, isCurrent))
}

function reopen() {
  if (!blocked.value && closed.value) return update(reopenMyTicket, 'supportTickets.detail.reopened', () => { void nextTick(focusReply) })
}
</script>
