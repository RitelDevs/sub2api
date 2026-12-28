<template>
  <section class="card grid min-w-0 grid-cols-1 gap-3 p-5 [overflow-wrap:anywhere]" data-testid="ticket-user">
    <div class="flex items-center gap-4">
      <BrandShape :shape="mark.shape" :tone="mark.tone" :size="56" class="font-heading text-xl font-semibold" aria-hidden="true">{{ initial }}</BrandShape>
      <div class="min-w-0">
        <AppHeading variant="subsection" as="h2" class="truncate">{{ user?.username || `#${ticket.user_id}` }}</AppHeading>
        <button v-if="user?.email" type="button" class="inline-flex min-h-11 max-w-full items-center gap-1.5 text-ink-muted" :title="t('supportTickets.admin.copyEmail')" :aria-label="`${t('supportTickets.admin.copyEmail')} ${user.email}`" @click="copyEmail">
          <span class="truncate">{{ user.email }}</span><Icon name="copy" size="sm" class="shrink-0" />
        </button>
      </div>
    </div>
    <StatusBadge v-if="user?.deleted" status="deleted" tone="neutral" :label="t('supportTickets.admin.deletedUser')" class="w-fit" />
    <details class="grid gap-3" :open="!!(banned || tempBanUntil || historyFailed)">
      <summary class="font-semibold" data-testid="ticket-account-details">{{ t('supportTickets.desk.account') }}</summary>
      <dl class="segmented my-3">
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
        <button v-if="tempBanUntil" type="button" class="btn btn-secondary whitespace-normal" :disabled="busy" data-testid="ticket-temp-ban-clear" @click="askClear">
          {{ t('supportTickets.admin.clearTempBan') }}
        </button>
      </div>
      <div v-if="events?.length || historyFailed" class="grid grid-cols-1 gap-3" data-testid="ticket-penalty-events">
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
      </div>
    </details>
  </section>
  <ConfirmDialog
    :busy="banBusy || busy" :show="confirmBan"
    :title="banned ? t('supportTickets.admin.unbanTitle') : t('supportTickets.admin.banTitle')"
    :message="banned ? t('supportTickets.admin.unbanConfirm') : t('supportTickets.admin.banConfirm')"
    :confirm-text="banLabel" :danger="!banned"
    @confirm="toggleBan" @cancel="confirmBan = false"
  >
    <strong class="block [overflow-wrap:anywhere]">#{{ ticket.user_id }} · {{ user?.email || user?.username }}</strong>
  </ConfirmDialog>
  <ConfirmDialog
    :show="clear.show.value" :busy="clear.busy.value || busy" :title="clear.title.value || ''" :message="clear.message.value"
    :confirm-text="clear.confirmText.value" @confirm="clear.settle(true)" @cancel="clear.settle(false)"
  />
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupportTicket } from '@/api/supportTickets'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { useTicketDetail } from '@/features/support-tickets/useTicketDetail'
import { useTicketModeration } from '@/features/support-tickets/useTicketModeration'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { formatAmount, formatTimestamp } from '@/utils/consoleDisplay'

const props = defineProps<{ ticket: SupportTicket; busy: boolean; run: ReturnType<typeof useTicketDetail>['run'] }>()
const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const user = computed(() => props.ticket.user)
const {
  banned, stage, tempBanUntil, events, historyFailed, loadHistory, confirmBan, banBusy, toggleBan, clearTempBan,
} = useTicketModeration(user, props.run)
defineExpose({ banned, tempBanUntil })
watch(() => props.busy, locked => { if (locked && !banBusy.value) confirmBan.value = false }, { flush: 'sync' })
const banLabel = computed(() => banned.value ? t('supportTickets.admin.unbanUser') : t('supportTickets.admin.banUser'))
const accountStatus = computed(() => {
  const status = user.value?.status
  if (!status) return '—'
  return status === 'active' || status === 'disabled' ? t(`supportTickets.admin.accountStatuses.${status}`) : status
})
const initial = computed(() => [...(user.value?.username || user.value?.email || '#')][0].toUpperCase())
const mark = computed(() => markFor(user.value?.username || user.value?.email || String(props.ticket.user_id ?? '')))
const facts = computed(() => [
  { label: t('supportTickets.admin.userId'), value: props.ticket.user_id },
  { label: t('supportTickets.admin.balance'), value: user.value ? `$${formatAmount(user.value.balance, 2)}` : '—' },
  { label: t('supportTickets.admin.accountStatus'), value: accountStatus.value },
  { label: t('supportTickets.admin.registeredAt'), value: formatTimestamp(user.value?.created_at) || '—' },
  { label: t('supportTickets.admin.penaltyStage'), value: stage.value > 0 ? t('supportTickets.admin.penaltyStageValue', { stage: stage.value }) : t('supportTickets.admin.penaltyNone') },
])
const clearTarget = computed(() => !props.busy && tempBanUntil.value && !user.value?.deleted
  ? JSON.stringify([props.ticket.id, user.value?.id, tempBanUntil.value]) : '')
const clear = useConfirmation(() => ({ active: !!clearTarget.value, identity: clearTarget.value }))
function askClear() {
  const label = t('supportTickets.admin.clearTempBan')
  void clear.run({ title: label, confirmText: label, message: t('supportTickets.desk.clearConfirm', { id: props.ticket.user_id }) }, clearTempBan)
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
