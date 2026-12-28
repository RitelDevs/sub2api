<template>
  <AppLayout :title="title">
    <template #actions>
      <router-link to="/admin/support-tickets" class="btn btn-secondary btn-md" data-testid="ticket-back">
        <Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('supportTickets.desk.back') }}
      </router-link>
    </template>

    <div class="open-page">
      <LoadingRegion v-if="loading && !detail"><div class="skeleton h-96"></div></LoadingRegion>
      <div v-else-if="loadError || denied" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert" data-testid="ticket-load-error">
        {{ denied ? t('supportTickets.desk.denied') : loadError }}
        <button v-if="owner && validId" type="button" class="btn btn-secondary" :disabled="loading || busy" @click="load()">{{ t('common.retry') }}</button>
      </div>
      <div v-if="detail && !denied" :key="threadKey" class="open-main-aside">
        <section class="card grid min-w-0 grid-cols-1 gap-4 p-4 sm:p-6 [overflow-wrap:anywhere]">
          <details v-if="longSubject" class="group">
            <summary class="rounded-[22px] bg-surface-2 py-3 pl-5 font-semibold"><span class="line-clamp-2 group-open:line-clamp-none">{{ detail.ticket.title }}</span></summary>
          </details>
          <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <TicketStatusBadge :status="detail.ticket.status" />
            <span v-if="!longSubject" class="tabular-nums text-ink-muted">#{{ detail.ticket.id }}</span>
            <span class="text-ink-muted">{{ detail.ticket.category || t('supportTickets.noCategory') }}</span>
            <span class="min-w-0 font-semibold">{{ detail.ticket.user?.username || `#${detail.ticket.user_id}` }}</span>
            <button v-if="!closed" type="button" class="btn btn-tonal btn-md ml-auto" :disabled="busy" data-testid="ticket-jump" @click="focusReply">
              <Icon name="chat" size="sm" aria-hidden="true" />{{ t('supportTickets.detail.goToReply') }}
            </button>
          </div>
          <TicketThread :messages="detail.messages" />
          <div v-if="closed" class="flex flex-wrap items-center justify-between gap-3 rounded-[26px] bg-surface-2 py-3 pl-5 pr-3" data-testid="ticket-closed">
            <span>{{ detail.ticket.closed_by_role === 'user' ? t('supportTickets.admin.closedByUser') : t('supportTickets.admin.closedByAdmin') }}</span>
            <button type="button" class="btn btn-secondary" :disabled="busy" data-testid="ticket-reopen" @click="setStatus('pending')">{{ t('supportTickets.admin.reopen') }}</button>
          </div>
          <div v-if="answered && !reply" class="flex flex-wrap items-center justify-between gap-2 rounded-[22px] bg-surface-2 py-2 pl-4 pr-2" role="status">
            <span>{{ t('supportTickets.detail.sent') }}</span>
            <router-link to="/admin/support-tickets" class="btn btn-tonal btn-md" data-testid="ticket-finish">{{ t('supportTickets.desk.back') }}</router-link>
          </div>
          <div v-if="sendFailed && !closed" role="alert" class="flex flex-wrap items-center justify-between gap-2 rounded-[22px] bg-surface-2 px-4 py-2" data-testid="ticket-send-failed">
            <span class="min-w-0 flex-1 basis-52">{{ t(sendFailed) }}</span>
            <button type="button" class="btn btn-secondary btn-md" :disabled="busy" @click="load()">{{ t('supportTickets.desk.check') }}</button>
          </div>
          <!-- Remote closure suspends this draft. A confirmed local close discards it. -->
          <KeepAlive :key="composerSession">
            <TicketReplyBox v-if="!closed" ref="composer" v-model="reply" admin class="desk-composer" @focusin="revealComposer" :placeholder="t('supportTickets.detail.adminReplyPlaceholder')"
              :sending="sending" :inert="busy && !sending" :max-chars="ticketStore.maxMessageChars" :attachment-max-bytes="ticketStore.attachmentMaxBytes"
              :attachment-max-per-message="ticketStore.attachmentMaxPerMessage" @submit="send">
              <template #extra>
                <label class="flex min-w-0 flex-wrap items-center gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)]">
                  <span class="text-ink-muted">{{ t('supportTickets.admin.replyStatus') }}</span>
                  <select v-model="replyStatus" class="input min-w-0 sm:w-52" :disabled="busy" data-testid="ticket-reply-status">
                    <option v-for="status in replyStatuses" :key="status" :value="status">{{ t(`supportTickets.desk.outcomes.${status}`) }}</option>
                  </select>
                </label>
              </template>
            </TicketReplyBox>
          </KeepAlive>
          <div class="flex flex-wrap items-center gap-2">
            <button v-if="!closed && detail.ticket.status !== 'processing'" type="button" class="btn btn-secondary btn-md" :disabled="busy" data-testid="ticket-mark-processing" @click="setStatus('processing')">{{ t('supportTickets.admin.markProcessing') }}</button>
            <button v-if="!closed" type="button" class="btn btn-ghost btn-md" :disabled="busy" data-testid="ticket-close" @click="askClose()">{{ t('supportTickets.desk.closeOnly') }}</button>
            <button type="button" class="btn btn-danger btn-md ml-auto" :disabled="busy" data-testid="ticket-delete" @click="askDelete">{{ t('supportTickets.admin.deleteTitle') }}</button>
          </div>
        </section>
        <aside class="grid grid-cols-1 gap-4">
          <TicketCustomer :ticket="detail.ticket" :busy="busy" :run="run" />
          <TicketAIReviewCard :review="detail.ticket.ai_review" :busy="busy" @re-review="reReview" />
        </aside>
      </div>
    </div>
    <ConfirmDialog :busy="confirmation.busy.value || busy" :show="confirmation.show.value" :title="confirmation.title.value || ''"
      :message="confirmation.message.value" :confirm-text="confirmation.confirmText.value" :danger="confirmation.danger.value"
      @confirm="confirmation.settle(true)" @cancel="confirmation.settle(false)" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  deleteTicket, getTicket, reReviewTicket, replyTicket, setTicketStatus, supportTicketLength,
  type SupportTicketDetail, type SupportTicketReplyStatus,
} from '@/api/supportTickets'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { useDeskReturn } from '@/features/admin-support-tickets/deskReturn'
import TicketCustomer from '@/features/admin-support-tickets/TicketCustomer.vue'
import TicketThread from '@/features/admin-support-tickets/TicketThread.vue'
import TicketAIReviewCard from '@/features/support-tickets/TicketAIReviewCard.vue'
import TicketReplyBox from '@/features/support-tickets/TicketReplyBox.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { useTicketDetail } from '@/features/support-tickets/useTicketDetail'
import { useSupportTicketStore } from '@/stores/supportTickets'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const ticketStore = useSupportTicketStore()
const { owner } = useDeskReturn()
const ticketId = computed(() => route.name && route.name !== 'AdminSupportTicketDetail' ? 0 : Number(route.params.id))
const validId = computed(() => Number.isSafeInteger(ticketId.value) && ticketId.value > 0)
const threadKey = computed(() => `${owner.value}:${ticketId.value}`)
const denied = ref(false)
let revision = 0
const { detail, closed, reply, loading, loadError, busy: writing, load, run, update } = useTicketDetail(ticketId, read, () => owner.value)
const busy = computed(() => writing.value || loading.value)
const longSubject = computed(() => supportTicketLength(detail.value?.ticket.title ?? '') > 48)
const title = computed(() => detail.value && !denied.value && !longSubject.value ? detail.value.ticket.title
  : validId.value ? t('supportTickets.detail.number', { id: ticketId.value }) : t('supportTickets.title'))
const confirmation = useConfirmation(() => ({
  active: !!detail.value && !denied.value,
  identity: [threadKey.value, detail.value?.ticket.status, detail.value?.ticket.message_count],
}))
const composer = ref<InstanceType<typeof TicketReplyBox>>()
const composerSession = ref(0)
const replyStatuses: SupportTicketReplyStatus[] = ['replied', 'processing', 'closed']
const replyStatus = ref<SupportTicketReplyStatus>('replied')
const sendFailed = ref('')
const sending = ref(false)
const answered = ref(false)
watch(() => detail.value?.ticket.message_count, () => { answered.value = false }, { flush: 'sync' })

function checked(id: number, result: SupportTicketDetail) {
  const { ticket } = result
  if (ticket.id !== id || (ticket.user && ticket.user.id !== ticket.user_id)) throw new Error(t('supportTickets.loadFailed'))
  return result
}
async function read(id: number) {
  const current = ++revision
  if (!owner.value || !validId.value) throw new Error(t(owner.value ? 'supportTickets.loadFailed' : 'supportTickets.desk.denied'))
  try {
    const result = checked(id, await getTicket(id))
    if (current === revision) denied.value = false
    return result
  } catch (error) {
    if (current === revision && (error as { status?: number })?.status === 403) denied.value = true
    throw error
  }
}
watch(writing, active => { if (active) revision++ }, { flush: 'sync' })
onBeforeUnmount(() => { revision++ })
watch(threadKey, () => {
  composerSession.value++
  denied.value = false
  sending.value = answered.value = false
  sendFailed.value = ''
  replyStatus.value = 'replied'
}, { flush: 'sync' })
function focusReply() { composer.value?.focus() }

// The keyboard can resize the visual viewport without resizing the layout viewport.
// Reveal both controls when they fit, otherwise only the control being edited.
let frame = 0
function revealComposer() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const field = document.activeElement
    if (!(field instanceof HTMLElement) || window.innerWidth > 960) return
    const form = field.closest('.desk-composer')
    if (!form || !form.isConnected) return
    const viewport = window.visualViewport
    const start = (viewport?.offsetTop ?? 0) + 12
    const dock = document.querySelector('.console-mobile-nav .dock')?.getBoundingClientRect().top
    const end = Math.min(dock || innerHeight, (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight)) - 12
    const box = form.getBoundingClientRect()
    const target = box.height <= end - start ? box : field.getBoundingClientRect()
    if (target.bottom > end) window.scrollBy({ top: target.bottom - end, behavior: 'instant' })
    else if (target.top < start) window.scrollBy({ top: target.top - start, behavior: 'instant' })
  })
}
useEventListener(window.visualViewport, 'resize', revealComposer)
useEventListener(window, 'resize', revealComposer)
onBeforeUnmount(() => cancelAnimationFrame(frame))
function clearDraft() {
  reply.value = ''
  replyStatus.value = 'replied'
  sendFailed.value = ''
  if (closed.value) composerSession.value++
}
function send(body: string, attachmentIds: number[]) {
  const status = replyStatus.value
  if (busy.value || closed.value || denied.value || !owner.value || !detail.value) return
  const deliver = async () => {
    let current: number | undefined
    await update(async id => {
      current = revision
      sending.value = true
      answered.value = false
      sendFailed.value = ''
      try {
        return checked(id, await replyTicket(id, body, status, attachmentIds))
      } catch (error) {
        if (revision === current) sendFailed.value = (error as { status?: number })?.status === 403
          ? 'supportTickets.desk.replyDenied' : 'supportTickets.desk.sendFailed'
        throw error
      }
    }, 'supportTickets.detail.sent', () => {
      clearDraft()
      answered.value = true
    })
    if (current !== revision) return
    sending.value = false
    if (!closed.value) await nextTick(focusReply)
  }
  if (status === 'closed') return askClose(deliver)
  return deliver()
}
function setStatus(status: 'processing' | 'closed' | 'pending') {
  return update(async id => checked(id, await setTicketStatus(id, status)), 'supportTickets.admin.statusUpdated', status === 'closed' ? clearDraft : undefined)
}
function askClose(deliver?: () => Promise<void>) {
  const label = t(deliver ? 'supportTickets.desk.sendClose' : 'supportTickets.desk.closeOnly')
  return confirmation.run({
    title: label, confirmText: label, message: t(deliver ? 'supportTickets.desk.confirmReply' : 'supportTickets.desk.confirmClose', { id: ticketId.value }),
  }, deliver ?? (() => setStatus('closed')))
}
function askDelete() {
  const ticket = detail.value?.ticket
  if (!ticket) return
  void confirmation.run({
    title: t('supportTickets.admin.deleteTitle'), danger: true, confirmText: t('supportTickets.admin.delete'),
    message: t('supportTickets.admin.deleteConfirm', { id: ticket.id, title: ticket.title }),
  }, isCurrent => run(deleteTicket, 'supportTickets.admin.deleted', () => {
    void ticketStore.refresh(true)
    void router.push('/admin/support-tickets')
  }, isCurrent))
}
function reReview() {
  if (detail.value?.ticket.ai_review?.status === 'pending') return
  return run(reReviewTicket, 'supportTickets.aiReview.queued', review => {
    if (detail.value && review.ticket_id === ticketId.value) detail.value.ticket.ai_review = review
  })
}
</script>

<style scoped>
@media (max-width: 960px) {
  .desk-composer :deep(:is(button, textarea, select)) { scroll-margin-block-end: calc(96px + env(safe-area-inset-bottom)); }
}
@media (max-width: 960px) and (max-height: 500px) {
  .desk-composer :deep(textarea) { min-height: 88px; height: 88px; }
}
</style>
