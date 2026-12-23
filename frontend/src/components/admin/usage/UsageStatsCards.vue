<template>
  <div class="open-metric-strip usage-totals">
    <div class="open-metric">
      <p>{{ t('usage.totalRequests') }}</p>
      <p class="usage-total ritel-number-display">{{ stats?.total_requests?.toLocaleString() || '0' }}</p>
    </div>
    <div class="open-metric" data-tone="blue">
      <p>{{ t('usage.totalTokens') }}</p>
      <p class="usage-total ritel-number-display">{{ formatTokens(stats?.total_tokens || 0) }}</p>
      <p class="usage-total-detail">
        <span>{{ t('usage.in') }} {{ formatTokens(stats?.total_input_tokens || 0) }}</span>
        <span>{{ t('usage.out') }} {{ formatTokens(stats?.total_output_tokens || 0) }}</span>
        <HelpTooltip width-class="w-56">
          <template #trigger><span class="cursor-help underline decoration-dotted underline-offset-4">{{ t('usage.cacheTotal') }}: {{ formatTokens(stats?.total_cache_tokens || 0) }}</span></template>
          <span class="mb-2 block font-semibold">{{ t('usage.cacheBreakdown') }}</span>
          <span class="flex justify-between gap-3"><span>{{ t('usage.cacheCreationTokensLabel') }}</span><span>{{ formatTokens(stats?.total_cache_creation_tokens || 0) }}</span></span>
          <span class="flex justify-between gap-3"><span>{{ t('usage.cacheReadTokensLabel') }}</span><span>{{ formatTokens(stats?.total_cache_read_tokens || 0) }}</span></span>
        </HelpTooltip>
      </p>
    </div>
    <div v-if="showRate" class="open-metric" data-testid="usage-rate-card" :title="t('usage.rateCardHint')">
      <p class="usage-rate"><span>RPM <NewFeatureBadge v-if="noticeUserId != null" :notice-id="NEW_FEATURE_NOTICES.usageRateCard" :user-id="noticeUserId" /></span><span class="ritel-number-display" data-testid="usage-rpm">{{ formatUsageRate(rpm) }}</span></p>
      <p class="usage-rate"><span>TPM</span><span class="ritel-number-display" data-testid="usage-tpm">{{ formatUsageRate(tpm) }}</span></p>
    </div>
    <div class="open-metric" data-tone="primary">
      <p>{{ t('usage.totalCost') }}</p>
      <p class="usage-total ritel-number-display">${{ formatDisplayAmount((stats?.total_actual_cost || 0), 2) }}</p>
      <p class="usage-total-detail">
        <span v-if="showAccountCost && totalAccountCost != null">{{ t('usage.accountCost') }} ${{ formatDisplayAmount(totalAccountCost, 2) }}</span>
        <span>{{ t('usage.standardCost') }} <span :class="{ 'line-through': strikeStandardCost }">${{ formatDisplayAmount((stats?.total_cost || 0), 2) }}</span></span>
      </p>
    </div>
    <div class="open-metric">
      <p>{{ t('usage.avgDuration') }}</p>
      <p class="usage-total ritel-number-display">{{ formatDuration(stats?.average_duration_ms || 0) }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminUsageStatsResponse } from '@/api/admin/usage'
import type { UsageStatsResponse } from '@/types'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { formatUsageRate, usagePerMinute, type UsageRateWindow } from '@/utils/usageRate'
import HelpTooltip from '@/components/common/HelpTooltip.vue'

const props = withDefaults(defineProps<{
  stats: (AdminUsageStatsResponse | UsageStatsResponse) | null
  showAccountCost?: boolean
  strikeStandardCost?: boolean
  /** Show the RPM/TPM card, averaged over rateWindow (the range the stats were loaded for). */
  showRate?: boolean
  rateWindow?: UsageRateWindow | null
  /** Admin who owns the new-feature badge dismissal; omit to hide the badge. */
  noticeUserId?: number | null
}>(), {
  showAccountCost: true,
  strikeStandardCost: false,
  showRate: false,
  rateWindow: null,
  noticeUserId: null,
})

const { t } = useI18n()

const totalAccountCost = computed(() => {
  const stats = props.stats as (AdminUsageStatsResponse & { total_account_cost?: number }) | null
  return stats?.total_account_cost ?? null
})
const showAccountCost = computed(() => props.showAccountCost)
const strikeStandardCost = computed(() => props.strikeStandardCost)

// Stats arrive after the window is captured; until then there is nothing to average.
const rpm = computed(() => props.stats ? usagePerMinute(props.stats.total_requests, props.rateWindow) : null)
const tpm = computed(() => props.stats ? usagePerMinute(props.stats.total_tokens, props.rateWindow) : null)

const formatDuration = (ms: number) =>
  ms < 1000 ? `${ms.toFixed(0)}ms` : `${(ms / 1000).toFixed(2)}s`

const formatTokens = (value: number) => {
  if (value >= 1e9) return (value / 1e9).toFixed(2) + 'B'
  if (value >= 1e6) return (value / 1e6).toFixed(2) + 'M'
  if (value >= 1e3) return (value / 1e3).toFixed(2) + 'K'
  return value.toLocaleString()
}

</script>

<style scoped>
.usage-totals > * { display: grid; align-content: center; padding-block: 22px; }
.usage-totals > [data-tone] { flex-grow: 1.5; }
.usage-totals > [data-tone='blue'] { background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.usage-totals > [data-tone='primary'] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.usage-total { font-size: 2rem; line-height: 1.25; }
.usage-total-detail { display: flex; flex-wrap: wrap; gap: 0 14px; font-size: .875rem; }
.usage-rate { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.usage-rate > :last-child { font-size: 1.5rem; }
</style>
