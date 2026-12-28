<template>
  <AppLayout :title="!detail || longSubject ? t('supportTickets.detail.number', { id: ticketId }) : detail.ticket.title">
    <template #actions>
      <router-link to="/support-tickets" class="btn btn-ghost btn-icon" :title="t('supportTickets.detail.back')" :aria-label="t('supportTickets.detail.back')">
        <Icon name="arrowLeft" size="md" aria-hidden="true" />
      </router-link>
      <span v-if="ticketInfo" class="min-w-0 tabular-nums text-ink-muted [overflow-wrap:anywhere]">{{ ticketInfo }}</span>
      <button v-if="detail && !closed && !blocked && !stale && (longSubject || detail.messages.length > 3)" type="button" class="btn btn-secondary btn-md" @click="focusReply">
        {{ t('supportTickets.detail.goToReply') }}<Icon name="arrowDown" size="sm" aria-hidden="true" />
      </button>
    </template>

    <div class="open-page max-w-5xl">
      <LoadingRegion v-if="loading && !detail"><div class="skeleton h-96 !rounded-[36px]"></div></LoadingRegion>
      <div v-else-if="loadError && !detail" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert" data-testid="ticket-load-error">
        {{ loadError }}<button type="button" class="btn btn-secondary btn-sm" @click="load()">{{ t('common.retry') }}</button>
      </div>
      <template v-else-if="detail">
        <details v-if="longSubject" class="group" data-testid="ticket-full-subject">
          <summary class="rounded-[22px] bg-surface-2 py-3 pl-5 font-semibold"><span class="line-clamp-2 group-open:line-clamp-none">{{ detail.ticket.title }}</span></summary>
        </details>
        <TicketRestrictionNotice :banned="banned" :until="tempBanUntil">
          <button type="button" class="btn btn-ghost btn-sm" :disabled="checking" data-testid="ticket-restriction-retry" @click="recheck">{{ t('supportTickets.checkAccess') }}</button>
        </TicketRestrictionNotice>
        <MyTicketMessages :key="threadKey" :messages="detail.messages" />
        <TicketDeliveryReview v-if="uncertain" :key="uncertain" ref="review" :busy="busy" :reload="load" :thread="detail" :bound-ids="boundIds"
          :identity="JSON.stringify([threadKey, reply, composer?.attachmentIds, detail.ticket.status, detail.ticket.message_count,
            detail.messages[detail.messages.length - 1]?.id, canPost, ticketStore.maxMessageChars])" @discard="discardReply" />
        <p v-if="loadError" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3" data-testid="ticket-stale">
          {{ loadError }} <button type="button" class="btn btn-ghost btn-sm" @click="load()">{{ t('common.retry') }}</button>
        </p>
        <div v-if="closed" class="card flex flex-wrap items-center justify-between gap-3 py-3 pl-5 pr-3" data-testid="ticket-closed">
          <span class="flex items-center gap-2">
            <Icon name="checkCircle" size="md" aria-hidden="true" />
            {{ detail.ticket.closed_by_role === 'admin' ? t('supportTickets.detail.closedBySupport') : t('supportTickets.detail.closedByYou') }}
          </span>
          <button v-if="!blocked && ticketStore.limitStatus === 'unavailable'" type="button" class="btn btn-ghost btn-sm" @click="ticketStore.refresh(true)">{{ t('supportTickets.checkAccess') }}</button>
          <button type="button" class="btn btn-primary" :disabled="busy || !canPost" data-testid="ticket-reopen" @click="reopen">
            {{ t('supportTickets.detail.reopen') }}
          </button>
        </div>
        <div v-else class="flex flex-wrap items-center justify-between gap-2 pl-2">
          <TicketStatusBadge user :blocked="blocked" :status="detail.ticket.status" />
          <button type="button" class="btn btn-secondary btn-md" :disabled="busy || stale" data-testid="ticket-close" @click="confirmClose = true">
            <Icon name="check" size="sm" aria-hidden="true" />{{ t('supportTickets.detail.resolve') }}
          </button>
        </div>
      </template>
      <!-- Losing access hides the draft. Changing the owner or ticket discards it. -->
      <KeepAlive :key="`${threadKey}:${editorSession}`">
        <TicketReplyBox
          v-if="detail && !closed && !blocked && !stale" ref="composer" v-model="reply" :placeholder="t('supportTickets.detail.replyPlaceholder')"
          :sending="busy" :paused="!!uncertain && !review?.ready" :protected-ids="protectedIds"
          :max-chars="refreshed?.max_message_chars ?? ticketStore.maxMessageChars"
          :attachment-max-bytes="refreshed?.attachment_max_bytes ?? ticketStore.attachmentMaxBytes"
          :attachment-max-per-message="refreshed?.attachment_max_per_message ?? ticketStore.attachmentMaxPerMessage"
          @submit="send"
        />
      </KeepAlive>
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
import TicketDeliveryReview from '@/features/support-tickets/TicketDeliveryReview.vue'
import { ticketDelivery, UnknownTicketDelivery, useTicketDelivery } from '@/features/support-tickets/ticketDelivery'
import { useAppStore } from '@/stores/app'
import TicketReplyBox from '@/features/support-tickets/TicketReplyBox.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import TicketRestrictionNotice from '@/features/support-tickets/TicketRestrictionNotice.vue'
import { useTicketPosting } from '@/features/support-tickets/useTicketPosting'
import { extractApiErrorCode } from '@/utils/apiError'
import { useTicketDetail } from '@/features/support-tickets/useTicketDetail'
import { useAuthStore } from '@/stores/auth'
import { closeMyTicket, getMyTicket, reopenMyTicket, replyMyTicket, supportTicketLength, type SupportTicketDetail } from '@/api/supportTickets'
import { useSupportTicketStore } from '@/stores/supportTickets'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const app = useAppStore()
const { uncertain, protectedIds, boundIds, protect, reconcile, resetDelivery } = useTicketDelivery()
const editorSession = ref(0)
const review = ref<InstanceType<typeof TicketDeliveryReview>>()
const ticketStore = useSupportTicketStore()
const ticketId = computed(() => Number(route.params.id))
const owner = computed(() => `${auth.sessionIdentity}:${auth.user?.id}`)
const threadKey = computed(() => `${owner.value}:${ticketId.value}`)
const { banned, blocked, tempBanUntil, checking, refreshed, reject, recheck, clear } = useTicketPosting(() => ({
  banned: ticketStore.banned, temp_banned_until: ticketStore.tempBannedUntil,
}))
watch(threadKey, () => { clear(); resetDelivery() }, { flush: 'sync' })
// Resume following live limits once an ordinary refresh succeeds after recovery.
watch(() => ticketStore.limitStatus, status => {
  if (status === 'ready' && !blocked.value && !checking.value) clear()
})
const { detail, closed, reply, loading, loadError, busy, load, update } = useTicketDetail(
  ticketId, id => checked(id, getMyTicket), () => owner.value, handleFailure,
)
const stale = computed(() => !!loadError.value || loading.value)
const canPost = computed(() => !!detail.value && !stale.value && !blocked.value &&
  ticketStore.limitStatus !== 'checking' && ticketStore.limitStatus !== 'unavailable')
const longSubject = computed(() => supportTicketLength(detail.value?.ticket.title ?? '') > 60)
const ticketInfo = computed(() => {
  const ticket = detail.value?.ticket
  if (!ticket) return ''
  return [!longSubject.value && `#${ticket.id}`, ticket.category].filter(Boolean).join(' · ')
})
const composer = ref<InstanceType<typeof TicketReplyBox>>()
watch(detail, value => {
  if (value && uncertain.value) reconcile(value.messages.flatMap(message => message.attachments?.map(file => file.id) ?? []), true)
})
const confirmClose = ref(false)
const closeAction = useConfirmedAction(() => ({ active: confirmClose.value, identity: threadKey.value }))
watch([threadKey, closed, stale], () => { confirmClose.value = false }, { flush: 'sync' })

async function checked(id: number, request: (id: number) => Promise<SupportTicketDetail>) {
  if (!auth.user?.id || auth.sessionIdentity === null || !Number.isSafeInteger(id) || id <= 0) throw { status: 403 }
  const result = await request(id)
  if (result.ticket.id !== id || result.ticket.user_id !== auth.user?.id) throw { status: 403 }
  return result
}

function handleFailure(error: unknown, source: 'read' | 'write') {
  if (error instanceof UnknownTicketDelivery) {
    protect(composer.value?.attachmentIds ?? [])
    return true
  }
  if (source === 'write' && reject(error)) return true
  const reason = extractApiErrorCode(error)
  if (uncertain.value && reason === 'SUPPORT_TICKET_ATTACHMENT_INVALID') {
    protect(composer.value?.attachmentIds ?? [])
    app.showError(t('supportTickets.delivery.checkImages'))
    return true
  }
  const status = (error as { status?: number })?.status
  const missing = reason === 'SUPPORT_TICKET_NOT_FOUND' || (status === 404 && (!reason || reason === '404'))
  if (missing || status === 403 || status === 401) {
    detail.value = null
    loadError.value = t(missing ? 'supportTickets.errors.SUPPORT_TICKET_NOT_FOUND' : 'supportTickets.accessDenied')
    return true
  }
  if (source === 'read') {
    loadError.value = t(detail.value ? 'supportTickets.stale' : 'supportTickets.loadFailed')
    return true
  }
  if (reason === 'SUPPORT_TICKET_CLOSED') {
    const key = threadKey.value
    loadError.value = t('supportTickets.stale')
    void nextTick(() => { if (key === threadKey.value && detail.value) void load() })
    return true
  }
  return false
}

function focusReply() {
  composer.value?.focus()
}

function discardReply() {
  reply.value = ''
  resetDelivery()
  editorSession.value++
  void nextTick(focusReply)
}

async function send(body: string, attachmentIds: number[]) {
  if (!canPost.value || closed.value || busy.value) return
  const key = threadKey.value
  const uploads = uncertain.value ? await review.value?.confirmRetry(attachmentIds) : attachmentIds
  if (!uploads || key !== threadKey.value || !canPost.value || closed.value || !composer.value?.canSend) return
  return update(id => ticketDelivery(replyMyTicket(id, body, uploads), auth.user?.id, id), 'supportTickets.detail.sent', () => {
    reply.value = ''
    resetDelivery()
  })
}

function close() {
  if (stale.value || closed.value) return
  return closeAction.run(isCurrent => update(id => checked(id, closeMyTicket), 'supportTickets.detail.closed', undefined, isCurrent))
}

function reopen() {
  if (canPost.value && closed.value) return update(id => checked(id, reopenMyTicket), 'supportTickets.detail.reopened', () => { void nextTick(focusReply) })
}
</script>
