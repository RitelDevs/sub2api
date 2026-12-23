<template>
  <div v-if="account.codex_turn_tickets?.length && mode !== 'claude'" class="space-y-1">
    <div v-for="ticket in account.codex_turn_tickets" :key="ticket.model" class="flex flex-wrap items-center gap-x-1.5">
      <span class="font-medium" :title="ticket.model">{{ shortModel(ticket.model) }}</span>
      <span v-if="ticket.ready" class="tabular-nums text-[var(--ritel-leaf-deep)]">{{ remaining(ticket.remaining_seconds) }}</span>
      <span v-else-if="ticket.blocked" class="text-[var(--ritel-gold-deep)]">{{ t('admin.accounts.openai.codexTurnTicketPaused') }}</span>
      <span v-else class="text-ink-muted">{{ t('admin.accounts.openai.codexTurnTicketMissing') }}</span>
      <span v-if="ticket.probe" class="text-ink-muted" :title="probeDetails(ticket)">ⓘ</span>
    </div>
  </div>

  <div v-if="mode === 'openai' && (error || usage?.error || usage?.error_code)" role="alert" class="text-[var(--ritel-gold-deep)]">
    {{ t(observed ? 'admin.accounts.usageWindow.quotaRefreshFailedCached' : 'admin.accounts.usageWindow.quotaRefreshFailedUnknown') }}
  </div>
  <div v-if="mode === 'claude' && usage?.error && !error" class="text-[var(--ritel-gold-deep)]" :title="usage.error">
    {{ usage.error }}
  </div>
  <NewFeatureBadge
    v-if="noticeUserId != null && bars.some(bar => bar.estimatedTotalCost != null)"
    :notice-id="NEW_FEATURE_NOTICES.claudeWindowCost"
    :user-id="noticeUserId"
  />
  <div :title="observationTitle">
    <UsageRows
      :bars="bars"
      :compact="compact"
      :loading="initialLoad"
      :skeleton-rows="skeletonRows"
      :show-empty="mode !== 'claude' || !usage"
      :error="mode === 'claude' ? error : null"
      :retry="retry"
    />
  </div>
  <div v-if="observed && !compact" class="text-ink-muted">
    {{ t('admin.accounts.usageWindow.quotaObservedAt') }}
    <time v-if="usage?.updated_at" :datetime="usage.updated_at">{{ formatDateTime(usage.updated_at) }}</time>
    <span v-else>{{ t('admin.accounts.usageWindow.quotaObservationUnknown') }}</span>
  </div>

  <div v-if="mode === 'claude' && usage && !error" class="flex flex-wrap items-center gap-x-2">
    <span v-if="usage.source === 'passive'" class="text-ink-muted">{{ t('admin.accounts.usageWindow.passiveSampled') }}</span>
    <UsageQueryButton :busy="busy" @click="emit('query')" />
  </div>
  <OpenAIQuotaResetCell
    v-else-if="mode === 'openai' && !initialLoad"
    :mode="compact ? 'primary' : 'all'"
    :account="account"
    @account-updated="emit('account-updated', $event)"
  >
    <template #pre-actions>
      <UsageQueryButton v-if="compact || bars.length" :busy="busy" @click="emit('query')" />
    </template>
  </OpenAIQuotaResetCell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account } from '@/types'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatDateTime } from '@/utils/format'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import OpenAIQuotaResetCell from '../OpenAIQuotaResetCell.vue'
import UsageQueryButton from './UsageQueryButton.vue'
import UsageRows from './UsageRows.vue'
import { standardWindows, type RemoteUsageProps } from './usageWindows'

const props = defineProps<RemoteUsageProps & {
  mode: 'openai' | 'claude' | 'tickets'
  noticeUserId: number | null
  busy: boolean
}>()
const emit = defineEmits<{ query: []; 'account-updated': [account: Account] }>()
const { t } = useI18n()
const bars = computed(() => standardWindows(props.usage, props.mode))
const initialLoad = computed(() => props.loading && (props.mode === 'claude' ? !props.usage : !bars.value.length))
const observed = computed(() => props.mode === 'openai' && bars.value.some(bar => !bar.utilizationUnknown))

const skeletonRows = computed(() => {
  if (props.mode !== 'claude') return 2
  return props.account.type === 'oauth' ? 3 : 1
})
const observationTitle = computed(() => {
  if (props.mode !== 'openai' || !props.compact || !props.usage?.updated_at) return undefined
  return `${t('admin.accounts.usageWindow.quotaObservedAt')} ${formatDateTime(props.usage.updated_at)}`
})

function shortModel(model: string) {
  if (model === 'gpt-6-astra') return 'astra'
  if (model === 'gpt-5.6-sol') return 'sol'
  return model
}

function remaining(seconds: number) {
  const total = Math.max(0, Math.floor(seconds || 0))
  return `${Math.floor(total / 60)}m${String(total % 60).padStart(2, '0')}s`
}

function probeDetails({ probe, standby_expires_at }: NonNullable<Account['codex_turn_tickets']>[number]) {
  if (!probe) return
  return [
    t(`admin.accounts.openai.ticketProbe.${probe.result}`),
    `HTTP ${probe.http_status || '—'}`,
    formatTimestamp(probe.checked_at),
    probe.next_probe_at && t('admin.accounts.openai.ticketProbeNext') + formatTimestamp(probe.next_probe_at),
    standby_expires_at && t('admin.accounts.openai.ticketStandbyExpires') + formatTimestamp(standby_expires_at)
  ].filter(Boolean).join(' · ')
}
</script>
