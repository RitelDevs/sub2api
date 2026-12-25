<template>
  <div
    ref="root"
    :aria-busy="busy"
    class="min-w-0 whitespace-normal text-xs text-ink [overflow-wrap:anywhere]"
    :class="compact ? 'account-usage-compact space-y-1' : 'space-y-2'"
  >
    <ExcelBPSCredentialStatus v-if="mode !== 'local' && account.excel_bps_credential_state" :state="account.excel_bps_credential_state" />
    <KeyUsage
      v-if="mode === 'local' || mode === 'provider' || mode === 'vertex'"
      :key="identity"
      :mode="mode"
      :account="account"
      :compact="compact"
      :notice-user-id="noticeUserId"
      :has-today="showToday"
      @account-updated="emit('account-updated', $event)"
    />
    <StandardWindows
      v-else-if="mode === 'claude' || mode === 'openai' || mode === 'tickets'"
      :key="identity"
      v-bind="remote"
      :mode="mode"
      :busy="busy"
      :notice-user-id="noticeUserId"
      @query="query"
      @account-updated="emit('account-updated', $event)"
      @account-error="emit('account-error', $event)"
    />
    <GoogleUsage
      v-else-if="mode === 'gemini' || mode === 'antigravity'"
      :key="identity"
      v-bind="remote"
      :mode="mode"
      :busy="busy"
      :notice-user-id="noticeUserId"
      @query="query"
    />
    <GrokUsage v-else-if="mode === 'grok'" :key="identity" v-bind="remote" @probed="afterProbe" />
    <div v-else class="text-ink-muted">-</div>

    <div v-if="showToday && todayStats" class="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums text-ink-muted">
      <span>{{ formatCompactNumber(todayStats.requests, { allowBillions: false }) }} req</span>
      <span>{{ formatCompactNumber(todayStats.tokens) }}</span>
      <ApiEquivalentCost
        class="font-medium text-ink"
        :cost="todayStats.api_equivalent_cost"
        :unpriced-requests="todayStats.api_equivalent_unpriced_requests"
        :internal-priced-requests="todayStats.api_equivalent_internal_priced_requests"
      />
      <span v-if="todayStats.user_cost != null" :title="t('usage.userBilled')">
        {{ mode === 'antigravity' ? '· ' : '' }}U ${{ formatAmount(todayStats.user_cost, 2) }}
      </span>
    </div>
    <LoadingRegion v-else-if="showToday" :announce="false" class="flex items-center gap-1.5">
      <div v-for="width in ['w-10', 'w-8', 'w-12']" :key="width" :class="width" class="h-3 animate-pulse rounded bg-surface-4 motion-reduce:animate-none"></div>
    </LoadingRegion>
    <AccountStatsReadStatus
      v-if="!compact"
      :stats="todayStats"
      :loading="todayStatsLoading"
      :error="todayStatsError"
      @retry="emit('retry-stats')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account, AccountUsageInfo, WindowStats } from '@/types'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import { formatAmount } from '@/utils/consoleDisplay'
import { formatCompactNumber } from '@/utils/format'
import AccountStatsReadStatus from './AccountStatsReadStatus.vue'
import ApiEquivalentCost from './ApiEquivalentCost.vue'
import ExcelBPSCredentialStatus from './ExcelBPSCredentialStatus.vue'
import type { AccountQuotaError } from './OpenAIQuotaResetCell.vue'
import GoogleUsage from './usage/GoogleUsage.vue'
import GrokUsage from './usage/GrokUsage.vue'
import KeyUsage from './usage/KeyUsage.vue'
import StandardWindows from './usage/StandardWindows.vue'
import { useCellUsage, type UsageRequestProps } from './usage/useCellUsage'

interface Props extends UsageRequestProps {
  compact?: boolean
  noticeUserId?: number | null
  todayStats?: WindowStats | null
  todayStatsError?: string | null
  todayStatsLoading?: boolean
}
const props = withDefaults(defineProps<Props>(), {
  compact: false,
  todayStats: null,
  noticeUserId: null,
  todayStatsLoading: false,
  manualRefreshToken: 0,
  batchedUsage: null,
  batchedUsageError: null,
  batchedUsageLoading: false,
  requestBatchedUsage: null
})
const emit = defineEmits<{
  'retry-stats': []
  'account-updated': [account: Account]
  'account-error': [failure: AccountQuotaError]
  'usage-loaded': [usage: AccountUsageInfo]
}>()
const { t } = useI18n()
const { root, identity, mode, usage, error, loading, busy, query, retry, afterProbe } = useCellUsage(props)
watch(usage, data => { if (data) emit('usage-loaded', data) })

const remote = computed(() => ({
  account: props.account, compact: props.compact, usage: usage.value, error: error.value, loading: loading.value, retry
}))
const showToday = computed(() => {
  if (props.compact) return false
  if (mode.value === 'antigravity') return !!props.todayStats
  return (mode.value === 'local' || mode.value === 'vertex') && !!(props.todayStats || props.todayStatsLoading)
})
</script>
