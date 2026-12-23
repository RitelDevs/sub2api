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
        <div class="card card-body grid gap-8">
          <TicketConversation :messages="detail.messages" viewer="user" />
          <div v-if="closed" class="flex flex-wrap items-center justify-between gap-3 rounded-[26px] bg-surface-2 py-3 pl-5 pr-3" data-testid="ticket-closed">
            <span>{{ detail.ticket.closed_by_role === 'admin' ? t('supportTickets.detail.closedBySupport') : t('supportTickets.detail.closedByYou') }}</span>
            <button type="button" class="btn btn-secondary" :disabled="busy" data-testid="ticket-reopen" @click="reopen">{{ t('supportTickets.detail.reopen') }}</button>
          </div>
          <TicketReplyBox v-else v-model="reply" :placeholder="t('supportTickets.detail.replyPlaceholder')" :sending="busy" @submit="send" />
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
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import TicketConversation from '@/features/support-tickets/TicketConversation.vue'
import TicketReplyBox from '@/features/support-tickets/TicketReplyBox.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { supportTicketErrorMessage } from '@/features/support-tickets/supportTickets'
import { closeMyTicket, getMyTicket, reopenMyTicket, replyMyTicket, type SupportTicketDetail } from '@/api/supportTickets'
import { useAppStore } from '@/stores/app'
import { useSupportTicketStore } from '@/stores/supportTickets'

const POLL_MS = 30_000

const { t } = useI18n()
const route = useRoute()
const appStore = useAppStore()
const ticketStore = useSupportTicketStore()

const detail = ref<SupportTicketDetail | null>(null)
const loading = ref(false)
const loadError = ref('')
const busy = ref(false)
const reply = ref('')
const confirmClose = ref(false)
let timer: ReturnType<typeof setInterval> | undefined

const ticketId = computed(() => Number(route.params.id))
const closed = computed(() => detail.value?.ticket.status === 'closed')

/** quiet reloads (polling) keep the page as it is when they fail. */
async function load(quiet = false) {
  if (!quiet) {
    loading.value = true
    loadError.value = ''
  }
  const id = ticketId.value
  try {
    const response = await getMyTicket(id)
    if (ticketId.value !== id) return
    detail.value = response
    if (!quiet) ticketStore.refresh(true)
  } catch (err) {
    if (ticketId.value !== id) return
    if (!quiet) loadError.value = supportTicketErrorMessage(err, t, 'supportTickets.loadFailed')
  } finally {
    loading.value = false
  }
}

async function run(action: () => Promise<SupportTicketDetail>, successKey: string) {
  busy.value = true
  const id = ticketId.value
  try {
    const response = await action()
    if (ticketId.value !== id) return false
    detail.value = response
    appStore.showSuccess(t(successKey))
    ticketStore.refresh(true)
    return true
  } catch (err) {
    appStore.showError(supportTicketErrorMessage(err, t))
    return false
  } finally {
    busy.value = false
  }
}

async function send(body: string) {
  if (await run(() => replyMyTicket(ticketId.value, body), 'supportTickets.detail.sent')) reply.value = ''
}

function close() {
  if (busy.value) return
  return closeAction.run(async (isCurrent) => {
      const id = ticketId.value
      busy.value = true
      try {
        const response = await closeMyTicket(id)
        if (!isCurrent()) return
        detail.value = response
        appStore.showSuccess(t('supportTickets.detail.closed'))
        ticketStore.refresh(true)
        confirmClose.value = false
      } catch (err) {
        if (isCurrent()) appStore.showError(supportTicketErrorMessage(err, t))
      } finally { busy.value = false }
  })
}

function reopen() {
  return run(() => reopenMyTicket(ticketId.value), 'supportTickets.detail.reopened')
}

function poll() {
  if (document.visibilityState === 'visible' && !busy.value && detail.value) load(true)
}

watch(ticketId, () => {
  detail.value = null
  reply.value = ''
  confirmClose.value = false
  load()
})

onMounted(() => {
  load()
  timer = setInterval(poll, POLL_MS)
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
const closeAction = useConfirmedAction(() => ({ active: confirmClose.value, identity: ticketId.value }))
watch(ticketId, () => { confirmClose.value = false }, { flush: 'sync' })
</script>
