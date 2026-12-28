<template>
  <AppLayout :title="title">
    <template #actions>
      <router-link to="/admin/support-tickets" class="btn btn-secondary btn-md" data-testid="ticket-back">
        <Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('supportTickets.desk.back') }}
      </router-link>
    </template>

    <div class="open-page">
      <LoadingRegion v-if="loading && !detail"><div class="skeleton h-96"></div></LoadingRegion>
      <div v-else-if="(loadError && !detail) || hidden" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert" data-testid="ticket-load-error">
        {{ hidden ? t(`supportTickets.desk.${problem}`) : loadError }}
        <button v-if="owner && validId" type="button" class="btn btn-secondary" :disabled="loading || writing" @click="checkLatest">{{ t('common.retry') }}</button>
      </div>
      <div v-if="detail" :key="threadKey" class="open-main-aside">
        <section v-show="!hidden" class="card grid min-w-0 grid-cols-1 gap-4 p-4 sm:p-6 [overflow-wrap:anywhere]">
          <template v-if="!hidden">
            <details v-if="longSubject" class="group">
              <summary class="rounded-[22px] bg-surface-2 py-3 pl-5 font-semibold"><span class="line-clamp-2 group-open:line-clamp-none">{{ detail.ticket.title }}</span></summary>
            </details>
            <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <TicketStatusBadge :status="problem === 'closed' ? 'closed' : detail.ticket.status" />
              <span v-if="!longSubject" class="tabular-nums text-ink-muted">#{{ detail.ticket.id }}</span>
              <span class="text-ink-muted">{{ detail.ticket.category || t('supportTickets.noCategory') }}</span>
              <span class="min-w-0 font-semibold">{{ detail.ticket.user?.username || `#${detail.ticket.user_id}` }}</span>
              <button v-if="!closed" type="button" class="btn btn-tonal btn-md ml-auto" :disabled="busy" data-testid="ticket-jump" @click="focusReply">
                <Icon name="chat" size="sm" aria-hidden="true" />{{ t('supportTickets.detail.goToReply') }}
              </button>
            </div>
            <TicketThread :messages="detail.messages" />
            <div v-if="problem === 'stale' || problem === 'closed'" ref="readAlert" tabindex="-1" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-4 py-2" data-testid="ticket-load-error">
              <span class="min-w-0 flex-1 basis-52">{{ problem === 'closed' ? t(loading ? 'supportTickets.desk.checkingClosed' : 'supportTickets.desk.retryClosed') : t('supportTickets.desk.stale') }}</span>
              <button type="button" class="btn btn-secondary btn-md" :disabled="loading || writing" @click="checkLatest">{{ t('common.retry') }}</button>
            </div>
            <div v-if="closed" ref="closedNotice" tabindex="-1" role="status" class="flex flex-wrap items-center justify-between gap-3 rounded-[26px] bg-surface-2 py-3 pl-5 pr-3" data-testid="ticket-closed">
              <span>{{ detail.ticket.closed_by_role === 'user' ? t('supportTickets.admin.closedByUser') : t('supportTickets.admin.closedByAdmin') }}</span>
              <button type="button" class="btn btn-secondary" :disabled="busy" data-testid="ticket-reopen" @click="setStatus('pending')">{{ t('supportTickets.admin.reopen') }}</button>
            </div>
            <div v-if="answered && !reply" class="flex flex-wrap items-center justify-between gap-2 rounded-[22px] bg-surface-2 py-2 pl-4 pr-2" role="status">
              <span>{{ t('supportTickets.detail.sent') }}</span>
              <router-link to="/admin/support-tickets" class="btn btn-tonal btn-md" data-testid="ticket-finish">{{ t('supportTickets.desk.back') }}</router-link>
            </div>
            <div v-if="(receipt || sendFailed) && !problem" role="alert" class="flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-4 py-3"
              :class="receipt ? 'card-tone-orange' : 'bg-surface-2'" data-testid="ticket-send-failed">
              <div class="min-w-0 flex-1 basis-52">
                <p v-if="sendFailed">{{ t(sendFailed, { max: rejectedLimit }) }}</p>
                <p v-if="receipt">{{ t(`supportTickets.desk.${receipt}`, { id: ticketId }) }}</p>
              </div>
              <button v-if="receipt || !rejectedLimit" ref="checkButton" type="button" class="btn btn-secondary btn-md max-md:scroll-mb-48" :disabled="writing || loading"
                data-testid="ticket-receipt-check" @keydown.enter.ctrl.prevent @keydown.enter.meta.prevent @click="checkLatest">{{ t('supportTickets.desk.check') }}</button>
              <button v-if="receipt === 'reviewed'" type="button" class="btn btn-ghost btn-md" :disabled="busy" data-testid="ticket-receipt-clear" @click="askDiscard">{{ t('supportTickets.desk.discard') }}</button>
            </div>
            <div v-if="restriction && !closed" class="card-tone-orange flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-4 py-2" role="status" data-testid="ticket-restriction">
              <span class="min-w-0 flex-1 basis-48">{{ restriction }}</span>
              <button v-if="replyStatus === 'replied'" type="button" class="btn btn-secondary btn-md" :disabled="busy" data-testid="ticket-choose-follow" @click="replyStatus = 'processing'">{{ t('supportTickets.desk.chooseFollow') }}</button>
            </div>
          </template>
          <!-- Detach the editor on lost read access. Only this admin and ticket may restore it. -->
          <fieldset :disabled="!!problem || recheck || needsRead" class="min-w-0">
            <KeepAlive :key="composerSession">
              <TicketReplyBox v-if="!closed && !hidden" ref="composer" v-model="reply" admin class="desk-composer" @focusin="revealComposer" :placeholder="t('supportTickets.detail.adminReplyPlaceholder')"
                :protected-ids="protectedIds" :sending="sending" :inert="busy && !sending" :max-chars="ticketStore.maxMessageChars" :attachment-max-bytes="ticketStore.attachmentMaxBytes"
                :attachment-max-per-message="ticketStore.attachmentMaxPerMessage" @submit="send">
                <template #extra>
                  <label class="flex min-w-0 flex-wrap items-center gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)]">
                    <span class="text-ink-muted">{{ t('supportTickets.admin.replyStatus') }}</span>
                    <select v-model="replyStatus" class="input min-w-0 sm:w-52" :disabled="busy" data-testid="ticket-reply-status">
                      <option v-for="status in replyStatuses" :key="status" :value="status">{{ restriction && status === 'replied' ? t('supportTickets.status.replied') : t(`supportTickets.desk.outcomes.${status}`) }}</option>
                    </select>
                  </label>
                </template>
              </TicketReplyBox>
            </KeepAlive>
          </fieldset>
          <div v-if="!hidden" class="flex flex-wrap items-center gap-2">
            <button v-if="!closed && detail.ticket.status !== 'processing'" type="button" class="btn btn-secondary btn-md" :disabled="busy" data-testid="ticket-mark-processing" @click="setStatus('processing')">{{ t('supportTickets.admin.markProcessing') }}</button>
            <button v-if="!closed" type="button" class="btn btn-ghost btn-md" :disabled="busy" data-testid="ticket-close" @click="askClose()">{{ t('supportTickets.desk.closeOnly') }}</button>
            <button type="button" class="btn btn-danger btn-md ml-auto" :disabled="busy" data-testid="ticket-delete" @click="askDelete">{{ t('supportTickets.admin.deleteTitle') }}</button>
          </div>
        </section>
        <aside v-if="!hidden" class="grid grid-cols-1 gap-4">
          <TicketCustomer ref="customer" :key="accessKey" :ticket="detail.ticket" :busy="busy" :run="run" />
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
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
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
import { extractApiErrorCode, extractApiErrorMetadata } from '@/utils/apiError'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { useSupportTicketStore } from '@/stores/supportTickets'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const ticketStore = useSupportTicketStore()
const { owner } = useDeskReturn()
const ticketId = computed(() => route.name && route.name !== 'AdminSupportTicketDetail' ? 0 : Number(route.params.id))
const validId = computed(() => Number.isSafeInteger(ticketId.value) && ticketId.value > 0)
const threadKey = computed(() => `${owner.value}:${ticketId.value}`)
const problem = ref<'' | 'stale' | 'missing' | 'denied' | 'closed'>('')
const hidden = computed(() => problem.value === 'denied' || problem.value === 'missing')
const recheck = ref(false)
const receipt = ref<'uncertain' | 'reviewed'>()
const needsRead = computed(() => receipt.value === 'uncertain')
const checkButton = ref<HTMLButtonElement>()
let revision = 0
const { detail, closed, reply, loading, loadError, busy: writing, load, run: perform, update } = useTicketDetail(ticketId, read, () => owner.value)
const busy = computed(() => writing.value || loading.value || !!problem.value || recheck.value || needsRead.value)
const readAlert = ref<HTMLElement>()
const closedNotice = ref<HTMLElement>()
// Removing a tall editor can leave the closed ticket above the mobile viewport.
watch([readAlert, closedNotice], ([alert, notice]) => {
  const target = problem.value === 'closed' ? alert : reply.value ? notice : undefined
  target?.focus({ preventScroll: true })
  target?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
}, { flush: 'post' })
const customer = ref<InstanceType<typeof TicketCustomer>>()
const accessKey = computed(() => {
  const user = detail.value?.ticket.user
  return JSON.stringify([user?.id, user?.deleted, user?.support_ticket_banned, user?.temp_banned_until])
})
const restriction = computed(() => {
  if (detail.value?.ticket.user?.deleted) return t('supportTickets.admin.deletedUser')
  if (customer.value?.banned) return t('supportTickets.desk.cannotReply')
  const until = customer.value?.tempBanUntil
  return until ? t('supportTickets.desk.cannotReplyUntil', { time: formatTimestamp(until) }) : ''
})
const longSubject = computed(() => supportTicketLength(detail.value?.ticket.title ?? '') > 48)
const title = computed(() => detail.value && !hidden.value && !longSubject.value ? detail.value.ticket.title
  : validId.value ? t('supportTickets.detail.number', { id: ticketId.value }) : t('supportTickets.title'))
// A poll replaces the DTO even when nothing changed. Only material fields invalidate consent.
const target = computed(() => {
  const ticket = detail.value?.ticket
  if (!ticket || problem.value || recheck.value || !owner.value) return ''
  return JSON.stringify([threadKey.value, ticket.user_id, ticket.title, ticket.status, ticket.message_count,
    detail.value?.messages[detail.value.messages.length - 1]?.id, accessKey.value, customer.value?.banned,
    customer.value?.tempBanUntil, ticketStore.maxMessageChars,
    receipt.value && [receipt.value, reply.value, replyStatus.value]])
})
const composer = ref<InstanceType<typeof TicketReplyBox>>()
const composerSession = ref(0)
// Keep a stable list for a cached editor, even when a read closes the ticket.
// A replacement editor must never change what the old one can release.
const protectedIds = shallowRef<number[]>([])
watch(composerSession, () => { protectedIds.value = [] }, { flush: 'sync' })
function boundUploads(thread: SupportTicketDetail) {
  return thread.messages.flatMap(message => message.attachments?.map(file => file.id) ?? [])
}
watch(detail, thread => {
  if (!thread || !receipt.value) return
  const ids = protectedIds.value
  ids.splice(0, ids.length, ...boundUploads(thread))
}, { flush: 'sync' })
const replyStatuses: SupportTicketReplyStatus[] = ['replied', 'processing', 'closed']
// Only an untouched outcome follows changes to the user's ability to reply.
const chosenStatus = ref<SupportTicketReplyStatus>()
const replyStatus = computed<SupportTicketReplyStatus>({
  get: () => chosenStatus.value ?? (customer.value?.banned || customer.value?.tempBanUntil ? 'processing' : 'replied'),
  set: status => { chosenStatus.value = status },
})
const confirmation = useConfirmation(() => ({ active: !!target.value, identity: target.value }))
const sendFailed = ref('')
const rejectedLimit = ref<number>()
watch(reply, () => {
  if (rejectedLimit.value) {
    rejectedLimit.value = undefined
    sendFailed.value = ''
  }
})
const sending = ref(false)
const answered = ref(false)
watch(() => detail.value?.ticket.message_count, () => { answered.value = false }, { flush: 'sync' })

function checked(id: number, result: SupportTicketDetail) {
  const { ticket } = result
  if (!Array.isArray(result.messages) || ticket.id !== id || (ticket.user && ticket.user.id !== ticket.user_id) ||
    (detail.value && detail.value.ticket.user_id !== ticket.user_id)) {
    throw Object.assign(new Error(t('supportTickets.loadFailed')), { status: 403 })
  }
  return result
}
function failure(error: unknown, source: 'read' | 'write' = 'write') {
  const { status, reason } = (error ?? {}) as { status?: number; reason?: string }
  if (source === 'write' && status === 409 && reason === 'SUPPORT_TICKET_CLOSED') return 'closed'
  if (status === 401 || status === 403) return 'denied'
  if (reason === 'SUPPORT_TICKET_NOT_FOUND' || (status === 404 && (source === 'read' || !reason))) return 'missing'
  return 'stale'
}
async function read(id: number) {
  const current = ++revision
  if (!owner.value || !validId.value) throw new Error(t(owner.value ? 'supportTickets.loadFailed' : 'supportTickets.desk.denied'))
  // A hidden thread must be explicitly reopened or retried, not revived by a timer.
  if (hidden.value && !loading.value) throw new Error(t('supportTickets.loadFailed'))
  try {
    const result = checked(id, await getTicket(id))
    if (current === revision) {
      problem.value = ''
      loadError.value = ''
      if (recheck.value) sendFailed.value = ''
      recheck.value = false
    }
    return result
  } catch (error) {
    if (current === revision) {
      if (receipt.value) receipt.value = 'uncertain'
      const kind = failure(error, 'read')
      // A failed retry must never make previously hidden customer data visible again.
      if (kind !== 'stale' || (!hidden.value && problem.value !== 'closed')) problem.value = kind
    }
    throw error
  }
}
function focusCheck() {
  checkButton.value?.focus({ preventScroll: true })
  checkButton.value?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
}
async function checkLatest() {
  if (loading.value || writing.value) return
  const request = revision + 1
  await load()
  // A silent poll, a failed read or a different thread cannot approve this draft.
  if (request !== revision || !receipt.value || !detail.value || problem.value || loadError.value) return
  receipt.value = 'reviewed'
  await nextTick(focusCheck)
}
async function ticketWrite<T>(request: () => Promise<T>) {
  const current = revision
  try {
    return await request()
  } catch (error) {
    const kind = failure(error)
    if (current === revision && kind !== 'stale') problem.value = kind
    throw error
  }
}
const run: typeof perform = async (request, key, apply, isCurrent) => {
  if (busy.value || !owner.value) return
  return perform(request, key, apply, isCurrent)
}
watch(writing, active => {
  if (active) revision++
  // load() ignores reads while a write is active. A closed-ticket rejection
  // precedes attachment binding, so keep the same composer for a later reopen.
  else if (problem.value === 'closed' && detail.value) {
    sending.value = false
    sendFailed.value = ''
    if (receipt.value) receipt.value = 'uncertain'
    void load()
  }
}, { flush: 'sync' })
onBeforeUnmount(() => { revision++ })
watch(threadKey, () => {
  composerSession.value++
  receipt.value = undefined
  problem.value = ''
  rejectedLimit.value = undefined
  recheck.value = false
  sending.value = answered.value = false
  sendFailed.value = ''
  chosenStatus.value = undefined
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
  receipt.value = undefined
  reply.value = ''
  chosenStatus.value = undefined
  sendFailed.value = ''
  if (closed.value) composerSession.value++
}
function askDiscard() {
  if (busy.value || receipt.value !== 'reviewed') return
  const label = t('supportTickets.desk.discard')
  void confirmation.run({
    title: label, confirmText: label, danger: true,
    message: t('supportTickets.desk.confirmDiscard', { id: ticketId.value }),
  }, () => {
    clearDraft()
    if (!closed.value) composerSession.value++
    void nextTick(focusReply)
  })
}
function send(body: string, attachmentIds: number[]) {
  const status = replyStatus.value
  if (busy.value || closed.value || !owner.value || !detail.value) return
  // Uploaded IDs already present in this thread cannot be bound a second time.
  const bound = new Set(receipt.value && attachmentIds.length ? boundUploads(detail.value) : [])
  const uploads = attachmentIds.filter(id => !bound.has(id))
  const deliver = async () => {
    let current: number | undefined
    await update(async id => {
      current = revision
      sending.value = true
      answered.value = false
      rejectedLimit.value = undefined
      sendFailed.value = ''
      let received = false
      try {
        const response = await replyTicket(id, body, status, uploads)
        received = true
        return checked(id, response)
      } catch (error) {
        if (revision === current) {
          const kind = failure(error)
          if (kind === 'missing' || kind === 'closed') problem.value = kind
          recheck.value = kind === 'denied'
          const http = (error as { status?: number } | null)?.status
          const rejected = !received && typeof http === 'number' && http >= 400 && http < 500 && http !== 408
          if (!rejected) {
            // The server may already have bound these uploads. Reconcile on read.
            protectedIds.value.push(...uploads)
            receipt.value = 'uncertain'
            throw new Error(t('supportTickets.desk.noReceipt'))
          }
          sendFailed.value = recheck.value ? 'supportTickets.desk.replyDenied' : 'supportTickets.desk.sendFailed'
          if (extractApiErrorCode(error) === 'SUPPORT_TICKET_BODY_TOO_LONG') {
            // The receipt explains this rejection. Only a summary changes validation.
            const limit = Number(extractApiErrorMetadata(error)?.max)
            if (Number.isSafeInteger(limit) && limit > 0) {
              rejectedLimit.value = limit
              sendFailed.value = 'supportTickets.errors.SUPPORT_TICKET_BODY_TOO_LONG'
            }
            void ticketStore.refresh(true)
          }
        }
        throw error
      }
    }, 'supportTickets.detail.sent', () => {
      clearDraft()
      answered.value = true
    })
    if (current !== revision) return
    sending.value = false
    if (needsRead.value || recheck.value) await nextTick(focusCheck)
    else if (!closed.value) await nextTick(focusReply)
  }
  if (receipt.value) {
    const label = t(status === 'closed' ? 'supportTickets.desk.resendClose' : 'supportTickets.desk.resend')
    const warning = t('supportTickets.desk.confirmResend', { id: ticketId.value })
    const skipped = attachmentIds.length - uploads.length
    return confirmation.run({
      title: label, confirmText: label, danger: true,
      message: skipped ? `${warning} ${t('supportTickets.desk.attached', { count: skipped })}` : warning,
    }, deliver)
  }
  if (status === 'closed') return askClose(deliver)
  return deliver()
}
function setStatus(status: 'processing' | 'closed' | 'pending') {
  if (busy.value || !owner.value) return
  return update(id => ticketWrite(async () => checked(id, await setTicketStatus(id, status))), 'supportTickets.admin.statusUpdated', status === 'closed' ? clearDraft : undefined)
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
  }, isCurrent => run(id => ticketWrite(() => deleteTicket(id)), 'supportTickets.admin.deleted', () => {
    void ticketStore.refresh(true)
    void router.push('/admin/support-tickets')
  }, isCurrent))
}
function reReview() {
  if (detail.value?.ticket.ai_review?.status === 'pending') return
  return run(id => ticketWrite(() => reReviewTicket(id)), 'supportTickets.aiReview.queued', review => {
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
