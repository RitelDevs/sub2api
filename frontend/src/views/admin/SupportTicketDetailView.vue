<template>
  <AppLayout :title="detail?.ticket.title ?? t('supportTickets.detail.number', { id: ticketId })">
    <template #actions>
      <router-link to="/admin/support-tickets" class="btn btn-ghost btn-icon" :title="t('supportTickets.detail.back')" :aria-label="t('supportTickets.detail.back')"><Icon name="arrowLeft" size="md" /></router-link>
    </template>

    <LoadingRegion v-if="loading && !detail"><div class="skeleton h-96 !rounded-[36px]"></div></LoadingRegion>
    <div v-else-if="loadError" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert" data-testid="ticket-load-error">
      {{ loadError }}<button type="button" class="btn btn-secondary btn-sm" @click="load()">{{ t('common.retry') }}</button>
    </div>
    <div v-else-if="detail" class="open-page">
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
          <TicketReplyBox v-else v-model="reply" :placeholder="t('supportTickets.detail.adminReplyPlaceholder')" :sending="busy" @submit="send">
            <template #extra>
              <label class="flex min-w-0 items-center gap-3 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
                <span class="shrink-0 text-ink-muted">{{ t('supportTickets.admin.replyStatus') }}</span>
                <Select v-model="replyStatus" :aria-label="t('supportTickets.admin.replyStatus')" :options="replyStatusOptions" class="w-full min-w-0 sm:w-52" data-testid="ticket-reply-status" />
              </label>
            </template>
          </TicketReplyBox>
        </div>

        <aside class="card card-body grid grid-cols-1 gap-5" data-testid="ticket-user">
          <div class="flex items-center gap-4">
            <BrandShape :shape="mark.shape" :tone="mark.tone" :size="56" class="font-heading text-xl font-semibold" aria-hidden="true">{{ initial }}</BrandShape>
            <div class="min-w-0">
              <AppHeading variant="subsection" as="h2" class="truncate">{{ user?.username || `#${detail.ticket.user_id}` }}</AppHeading>
              <button v-if="user?.email" type="button" class="inline-flex max-w-full items-center gap-1.5 text-ink-muted" :title="t('supportTickets.admin.copyEmail')" :aria-label="`${t('supportTickets.admin.copyEmail')} ${user.email}`" @click="copyEmail">
                <span class="truncate">{{ user.email }}</span><Icon name="copy" size="sm" class="shrink-0" />
              </button>
            </div>
          </div>
          <p v-if="user?.deleted" class="badge badge-gray w-fit">{{ t('supportTickets.admin.deletedUser') }}</p>
          <dl class="segmented">
            <div v-for="fact in facts" :key="fact.label" class="flex justify-between gap-3 px-5 py-3">
              <dt class="shrink-0 text-ink-muted">{{ fact.label }}</dt><dd class="min-w-0 truncate font-semibold tabular-nums">{{ fact.value }}</dd>
            </div>
          </dl>
          <div class="flex flex-wrap gap-2">
            <button v-if="!closed && detail.ticket.status !== 'processing'" type="button" class="btn btn-tonal flex-1" :disabled="busy" data-testid="ticket-mark-processing" @click="setStatus('processing')">{{ t('supportTickets.admin.markProcessing') }}</button>
            <button v-if="!closed" type="button" class="btn btn-secondary flex-1" :disabled="busy" data-testid="ticket-close" @click="setStatus('closed')">{{ t('supportTickets.admin.close') }}</button>
            <button type="button" class="btn btn-ghost ticket-delete" :disabled="busy" data-testid="ticket-delete" @click="confirmDelete = true">{{ t('supportTickets.admin.delete') }}</button>
          </div>
        </aside>
      </div>
    </div>

    <ConfirmDialog :busy="removeAction.busy.value || busy"
      :show="confirmDelete"
      :title="t('supportTickets.admin.deleteTitle')"
      :message="t('supportTickets.admin.deleteConfirm', { id: detail?.ticket.id ?? '', title: detail?.ticket.title ?? '' })"
      :confirm-text="t('supportTickets.admin.delete')"
      danger
      @confirm="remove"
      @cancel="confirmDelete = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import TicketConversation from '@/features/support-tickets/TicketConversation.vue'
import TicketReplyBox from '@/features/support-tickets/TicketReplyBox.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { supportTicketErrorMessage } from '@/features/support-tickets/supportTickets'
import {
  deleteTicket,
  getTicket,
  replyTicket,
  setTicketStatus,
  type SupportTicketDetail,
  type SupportTicketReplyStatus,
} from '@/api/supportTickets'
import { useAppStore } from '@/stores/app'
import { useSupportTicketStore } from '@/stores/supportTickets'
import { formatDateTimeToMinute } from '@/utils/format'

const POLL_MS = 30_000

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const ticketStore = useSupportTicketStore()

const detail = ref<SupportTicketDetail | null>(null)
const loading = ref(false)
const loadError = ref('')
const busy = ref(false)
const reply = ref('')
const replyStatus = ref<SupportTicketReplyStatus>('replied')
const confirmDelete = ref(false)
let timer: ReturnType<typeof setInterval> | undefined

const ticketId = computed(() => Number(route.params.id))
const closed = computed(() => detail.value?.ticket.status === 'closed')
const user = computed(() => detail.value?.ticket.user)
const accountStatus = computed(() => {
  const status = user.value?.status
  if (!status) return '—'
  return status === 'active' || status === 'disabled' ? t(`supportTickets.admin.accountStatuses.${status}`) : status
})
const initial = computed(() => [...(user.value?.username || user.value?.email || '#')][0].toUpperCase())
const mark = computed(() => markFor(user.value?.username || user.value?.email || String(detail.value?.ticket.user_id ?? '')))
const facts = computed(() => [
  { label: t('supportTickets.admin.userId'), value: detail.value?.ticket.user_id },
  { label: t('supportTickets.admin.balance'), value: `$${formatDisplayAmount(user.value?.balance ?? 0, 2)}` },
  { label: t('supportTickets.admin.accountStatus'), value: accountStatus.value },
  { label: t('supportTickets.admin.registeredAt'), value: user.value?.created_at ? formatDateTimeToMinute(user.value.created_at) : '—' },
])
const replyStatusOptions = computed(() => [
  { value: 'replied', label: t('supportTickets.admin.replyStatusOptions.replied') },
  { value: 'processing', label: t('supportTickets.admin.replyStatusOptions.processing') },
  { value: 'closed', label: t('supportTickets.admin.replyStatusOptions.closed') },
])

async function load(quiet = false) {
  if (!quiet) {
    loading.value = true
    loadError.value = ''
  }
  try {
    detail.value = await getTicket(ticketId.value)
    if (!quiet) ticketStore.refresh(true)
  } catch (err) {
    if (!quiet) loadError.value = supportTicketErrorMessage(err, t, 'supportTickets.loadFailed')
  } finally {
    loading.value = false
  }
}

async function run(action: () => Promise<SupportTicketDetail>, successKey: string) {
  busy.value = true
  try {
    detail.value = await action()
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
  if (await run(() => replyTicket(ticketId.value, body, replyStatus.value), 'supportTickets.detail.sent')) {
    reply.value = ''
    replyStatus.value = 'replied'
  }
}

function setStatus(status: 'processing' | 'closed' | 'pending') {
  return run(() => setTicketStatus(ticketId.value, status), 'supportTickets.admin.statusUpdated')
}

function remove() {
  if (busy.value) return
  return removeAction.run(async (isCurrent) => {
      const id = ticketId.value
      busy.value = true
      try {
        await deleteTicket(id)
        if (!isCurrent()) return
        appStore.showSuccess(t('supportTickets.admin.deleted'))
        ticketStore.refresh(true)
        confirmDelete.value = false
        router.push('/admin/support-tickets')
      } catch (err) {
        if (isCurrent()) appStore.showError(supportTicketErrorMessage(err, t))
      } finally { busy.value = false }
  })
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

function poll() {
  if (document.visibilityState === 'visible' && !busy.value && detail.value) load(true)
}

watch(ticketId, () => {
  confirmDelete.value = false
  detail.value = null
  load()
})

onMounted(() => {
  load()
  timer = setInterval(poll, POLL_MS)
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
const removeAction = useConfirmedAction(() => ({ active: confirmDelete.value, identity: ticketId.value }))
watch(ticketId, () => { confirmDelete.value = false }, { flush: 'sync' })
</script>

<style scoped>
.ticket-delete { color: var(--ritel-danger); }
</style>
