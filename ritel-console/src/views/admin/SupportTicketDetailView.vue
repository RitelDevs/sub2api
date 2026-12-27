<template>
  <AppLayout :title="detail?.ticket.title ?? t('supportTickets.detail.number', { id: ticketId })">
    <template #actions>
      <router-link to="/admin/support-tickets" class="btn btn-ghost btn-icon" :title="t('supportTickets.detail.back')" :aria-label="t('supportTickets.detail.back')"><Icon name="arrowLeft" size="md" /></router-link>
    </template>

    <LoadingRegion v-if="loading && !detail"><div class="skeleton h-96 !rounded-[36px]"></div></LoadingRegion>
    <div v-else-if="loadError" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert" data-testid="ticket-load-error">
      {{ loadError }}<button type="button" class="btn btn-secondary btn-sm" @click="load()">{{ t('common.retry') }}</button>
    </div>
    <div v-else-if="detail" :key="ticketId" class="open-page">
      <p class="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums text-ink-muted">
        <TicketStatusBadge :status="detail.ticket.status" />
        <span>{{ detail.ticket.category || t('supportTickets.noCategory') }}</span>
        <span>#{{ detail.ticket.id }}</span>
      </p>
      <div class="open-main-aside">
        <div class="card card-body grid grid-cols-1 gap-8">
          <TicketConversation :messages="detail.messages" viewer="admin" />
          <div v-if="closed" class="flex flex-wrap items-center justify-between gap-3 rounded-[26px] bg-surface-2 py-3 pl-5 pr-3" data-testid="ticket-closed">
            <span>{{ detail.ticket.closed_by_role === 'user' ? t('supportTickets.admin.closedByUser') : t('supportTickets.admin.closedByAdmin') }}</span>
            <button type="button" class="btn btn-secondary" :disabled="busy" data-testid="ticket-reopen" @click="setStatus('pending')">{{ t('supportTickets.admin.reopen') }}</button>
          </div>
          <TicketReplyBox
            v-else v-model="reply" admin :placeholder="t('supportTickets.detail.adminReplyPlaceholder')" :sending="busy"
            :max-chars="ticketStore.maxMessageChars"
            :attachment-max-bytes="ticketStore.attachmentMaxBytes"
            :attachment-max-per-message="ticketStore.attachmentMaxPerMessage"
            @submit="send"
          >
            <template #extra>
              <label class="flex min-w-0 flex-wrap items-center gap-3 max-sm:w-full">
                <span class="text-ink-muted">{{ t('supportTickets.admin.replyStatus') }}</span>
                <select v-model="replyStatus" class="input min-w-0 sm:w-52" :disabled="busy" data-testid="ticket-reply-status">
                  <option v-for="status in replyStatuses" :key="status" :value="status">{{ t(`supportTickets.admin.replyStatusOptions.${status}`) }}</option>
                </select>
              </label>
            </template>
          </TicketReplyBox>
          <div class="flex flex-wrap gap-2">
            <button v-if="!closed && detail.ticket.status !== 'processing'" type="button" class="btn btn-tonal" :disabled="busy" data-testid="ticket-mark-processing" @click="setStatus('processing')">{{ t('supportTickets.admin.markProcessing') }}</button>
            <button v-if="!closed" type="button" class="btn btn-secondary" :disabled="busy" data-testid="ticket-close" @click="setStatus('closed')">{{ t('supportTickets.admin.close') }}</button>
            <button type="button" class="btn btn-danger" :disabled="busy" data-testid="ticket-delete" @click="confirmDelete = true">{{ t('supportTickets.admin.delete') }}</button>
          </div>
        </div>

        <aside class="grid grid-cols-1 gap-5">
          <TicketAIReviewCard :review="detail.ticket.ai_review" :busy="busy" @re-review="reReview" />
          <section class="card card-body grid grid-cols-1 gap-5" data-testid="ticket-user">
            <div class="flex items-center gap-4">
              <BrandShape :shape="mark.shape" :tone="mark.tone" :size="56" class="font-heading text-xl font-semibold" aria-hidden="true">{{ initial }}</BrandShape>
              <div class="min-w-0">
                <AppHeading variant="subsection" as="h2" class="truncate">{{ user?.username || `#${detail.ticket.user_id}` }}</AppHeading>
                <button v-if="user?.email" type="button" class="inline-flex max-w-full items-center gap-1.5 text-ink-muted" :title="t('supportTickets.admin.copyEmail')" :aria-label="`${t('supportTickets.admin.copyEmail')} ${user.email}`" @click="copyEmail">
                  <span class="truncate">{{ user.email }}</span><Icon name="copy" size="sm" class="shrink-0" />
                </button>
              </div>
            </div>
            <StatusBadge v-if="user?.deleted" status="deleted" tone="neutral" :label="t('supportTickets.admin.deletedUser')" class="w-fit" />
            <dl class="segmented">
              <div v-for="fact in facts" :key="fact.label" class="flex flex-wrap justify-between gap-2 px-5 py-3">
                <dt class="text-ink-muted">{{ fact.label }}</dt><dd class="font-semibold tabular-nums">{{ fact.value }}</dd>
              </div>
              <div v-if="user" class="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <dt class="text-ink-muted">{{ t('supportTickets.admin.ticketAccess') }}</dt>
                <dd>
                  <StatusBadge v-if="banned" status="banned" tone="danger" :label="t('supportTickets.admin.ticketAccessBanned')" />
                  <StatusBadge v-else-if="tempBanUntil" status="temporary" tone="warning" :label="t('supportTickets.admin.tempBan')" />
                  <StatusBadge v-else status="active" :label="t('supportTickets.admin.ticketAccessNormal')" />
                </dd>
              </div>
              <div v-if="tempBanUntil" class="flex flex-wrap justify-between gap-2 px-5 py-3">
                <dt class="text-ink-muted">{{ t('supportTickets.admin.tempBan') }}</dt>
                <dd class="tabular-nums">{{ t('supportTickets.admin.tempBanUntil', { time: formatTimestamp(tempBanUntil) }) }}</dd>
              </div>
            </dl>
            <div v-if="user && !user.deleted" class="flex flex-wrap items-center gap-2">
              <button type="button" class="btn whitespace-normal" :class="banned ? 'btn-secondary' : 'btn-danger'" :disabled="busy || banBusy" data-testid="ticket-ban-toggle" @click="confirmBan = true">
                {{ banLabel }}
              </button>
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.supportTicketUserBan" :user-id="authStore.user?.id" />
              <button v-if="tempBanUntil" type="button" class="btn btn-secondary whitespace-normal" :disabled="busy" data-testid="ticket-temp-ban-clear" @click="clearTempBan">
                {{ t('supportTickets.admin.clearTempBan') }}
              </button>
            </div>
          </section>
          <section v-if="events?.length || historyFailed" class="card card-body grid grid-cols-1 gap-3" data-testid="ticket-penalty-events">
            <AppHeading variant="subsection" as="h2">{{ t('supportTickets.admin.penaltyEvents') }}</AppHeading>
            <div v-if="historyFailed" class="flex flex-wrap items-center justify-between gap-2" role="alert">
              {{ t('supportTickets.loadFailed') }}
              <button type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="loadHistory">{{ t('common.retry') }}</button>
            </div>
            <ul v-if="events?.length" class="segmented">
              <li v-for="event in events" :key="event.id" class="px-5 py-3">
                <p>{{ t(`supportTickets.admin.penaltyEventKinds.${event.kind}`) }}</p>
                <p class="text-sm tabular-nums text-ink-muted">
                  {{ formatTimestamp(event.created_at) }}
                  <template v-if="event.reason"> · {{ t('supportTickets.admin.penaltyReason', { reason: t(`supportTickets.admin.penaltyReasons.${event.reason}`) }) }}</template>
                  <template v-if="event.expires_at"> · {{ t('supportTickets.admin.tempBanUntil', { time: formatTimestamp(event.expires_at) }) }}</template>
                </p>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </div>

    <ConfirmDialog
      :busy="removeAction.busy.value || busy" :show="confirmDelete"
      :title="t('supportTickets.admin.deleteTitle')"
      :message="t('supportTickets.admin.deleteConfirm', { id: detail?.ticket.id ?? '', title: detail?.ticket.title ?? '' })"
      :confirm-text="t('supportTickets.admin.delete')" danger
      @confirm="remove" @cancel="confirmDelete = false"
    />
    <ConfirmDialog
      :busy="banBusy || busy" :show="confirmBan"
      :title="banned ? t('supportTickets.admin.unbanTitle') : t('supportTickets.admin.banTitle')"
      :message="banned ? t('supportTickets.admin.unbanConfirm') : t('supportTickets.admin.banConfirm')"
      :confirm-text="banLabel" :danger="!banned"
      @confirm="toggleBan" @cancel="confirmBan = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { deleteTicket, getTicket, reReviewTicket, replyTicket, setTicketStatus, type SupportTicketReplyStatus } from '@/api/supportTickets'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import TicketAIReviewCard from '@/features/support-tickets/TicketAIReviewCard.vue'
import TicketConversation from '@/features/support-tickets/TicketConversation.vue'
import TicketReplyBox from '@/features/support-tickets/TicketReplyBox.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { useTicketDetail } from '@/features/support-tickets/useTicketDetail'
import { useTicketModeration } from '@/features/support-tickets/useTicketModeration'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useSupportTicketStore } from '@/stores/supportTickets'
import { formatAmount, formatTimestamp } from '@/utils/consoleDisplay'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()
const ticketStore = useSupportTicketStore()
const ticketId = computed(() => Number(route.params.id))
const { detail, closed, reply, loading, loadError, busy, load, run, update } = useTicketDetail(ticketId, getTicket)
const user = computed(() => detail.value?.ticket.user)
const {
  banned, stage, tempBanUntil, events, historyFailed, loadHistory, confirmBan, banBusy, toggleBan, clearTempBan,
} = useTicketModeration(user, run)
const banLabel = computed(() => banned.value ? t('supportTickets.admin.unbanUser') : t('supportTickets.admin.banUser'))
const accountStatus = computed(() => {
  const status = user.value?.status
  if (!status) return '—'
  return status === 'active' || status === 'disabled' ? t(`supportTickets.admin.accountStatuses.${status}`) : status
})
const initial = computed(() => [...(user.value?.username || user.value?.email || '#')][0].toUpperCase())
const mark = computed(() => markFor(user.value?.username || user.value?.email || String(detail.value?.ticket.user_id ?? '')))
const facts = computed(() => [
  { label: t('supportTickets.admin.userId'), value: detail.value?.ticket.user_id },
  { label: t('supportTickets.admin.balance'), value: `$${formatAmount(user.value?.balance ?? 0, 2)}` },
  { label: t('supportTickets.admin.accountStatus'), value: accountStatus.value },
  { label: t('supportTickets.admin.registeredAt'), value: formatTimestamp(user.value?.created_at) || '—' },
  { label: t('supportTickets.admin.penaltyStage'), value: stage.value > 0 ? t('supportTickets.admin.penaltyStageValue', { stage: stage.value }) : t('supportTickets.admin.penaltyNone') },
])
const replyStatuses: SupportTicketReplyStatus[] = ['replied', 'processing', 'closed']
const replyStatus = ref<SupportTicketReplyStatus>('replied')
const confirmDelete = ref(false)
const removeAction = useConfirmedAction(() => ({ active: confirmDelete.value, identity: ticketId.value }))
watch(ticketId, () => {
  confirmDelete.value = false
  confirmBan.value = false
  replyStatus.value = 'replied'
}, { flush: 'sync' })

function send(body: string, attachmentIds: number[]) {
  return update(id => replyTicket(id, body, replyStatus.value, attachmentIds), 'supportTickets.detail.sent', () => {
    reply.value = ''
    replyStatus.value = 'replied'
  })
}

function setStatus(status: 'processing' | 'closed' | 'pending') {
  return update(id => setTicketStatus(id, status), 'supportTickets.admin.statusUpdated')
}

function reReview() {
  if (detail.value?.ticket.ai_review?.status === 'pending') return
  return run(reReviewTicket, 'supportTickets.aiReview.queued', review => {
    if (detail.value) detail.value.ticket.ai_review = review
  })
}

function remove() {
  return removeAction.run(isCurrent => run(deleteTicket, 'supportTickets.admin.deleted', () => {
    void ticketStore.refresh(true)
    confirmDelete.value = false
    void router.push('/admin/support-tickets')
  }, isCurrent))
}

async function copyEmail() {
  const email = user.value?.email
  if (!email) return
  try {
    await navigator.clipboard.writeText(email)
    appStore.showSuccess(t('supportTickets.admin.emailCopied'))
  } catch {
    appStore.showError(t('supportTickets.actionFailed'))
  }
}
</script>
