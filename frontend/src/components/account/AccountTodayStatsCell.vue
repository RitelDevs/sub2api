<template>
  <div>
    <!-- Loading state -->
    <LoadingRegion :announce="false" v-if="props.loading && !props.stats" class="space-y-0.5">
      <div class="h-3 w-12 animate-pulse rounded bg-gray-200 dark:bg-gray-700"></div>
      <div class="h-3 w-16 animate-pulse rounded bg-gray-200 dark:bg-gray-700"></div>
      <div class="h-3 w-10 animate-pulse rounded bg-gray-200 dark:bg-gray-700"></div>
    </LoadingRegion>

    <!-- Stats data -->
    <div v-else-if="props.stats" class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:block sm:space-y-0.5">
      <div class="flex min-w-0 items-center gap-1">
        <span class="text-gray-500 dark:text-gray-400">{{ t('admin.accounts.stats.todayRequests') }}:</span>
        <span class="font-medium tabular-nums">{{ props.stats.requests }}</span>
      </div>
      <div v-if="props.stats.user_cost != null" class="flex min-w-0 items-center gap-1">
        <span class="text-gray-500 dark:text-gray-400">{{ t('admin.accounts.stats.todayCost') }}:</span>
        <span class="font-medium tabular-nums">{{ formatCurrency(props.stats.user_cost) }}</span>
      </div>
      <div class="flex min-w-0 items-center gap-1">
        <span class="min-w-0 truncate text-gray-500 dark:text-gray-400">{{ t('admin.accounts.stats.todayTokens') }}:</span>
        <span class="whitespace-nowrap font-medium text-emerald-600 dark:text-emerald-400">{{
          formatTokens(props.stats.tokens)
        }}</span>
      </div>
      <div class="flex min-w-0 items-center gap-1">
        <span class="min-w-0 truncate text-gray-500 dark:text-gray-400">{{ t('admin.accounts.stats.lifetimeTokens') }}:</span>
        <span class="whitespace-nowrap font-medium text-gray-900 dark:text-gray-100">{{
          ['ready', 'stale'].includes(props.stats.lifetime_status ?? '') || props.stats.lifetime_tokens != null ? formatTokens(props.stats.lifetime_tokens ?? 0) : '—'
        }}</span>
      </div>
      <div class="flex min-w-0 items-center gap-1">
        <span class="min-w-0 truncate text-gray-500 dark:text-gray-400">{{ t('admin.accounts.stats.todayAPIEquivalentCost') }}:</span>
        <ApiEquivalentCost
          class="whitespace-nowrap font-medium text-emerald-600 dark:text-emerald-400"
          prefix=""
          :cost="props.stats.api_equivalent_cost"
          :unpriced-requests="props.stats.api_equivalent_unpriced_requests"
          :internal-priced-requests="props.stats.api_equivalent_internal_priced_requests"
        />
      </div>
      <div class="flex min-w-0 items-center gap-1">
        <span class="min-w-0 truncate text-gray-500 dark:text-gray-400">{{ t('admin.accounts.stats.lifetimeAPIEquivalentCost') }}:</span>
        <ApiEquivalentCost
          class="whitespace-nowrap font-medium text-gray-900 dark:text-gray-100"
          prefix=""
          :cost="props.stats.lifetime_api_equivalent_cost"
          :unpriced-requests="props.stats.lifetime_api_equivalent_unpriced_requests"
          :internal-priced-requests="props.stats.lifetime_api_equivalent_internal_priced_requests"
        />
      </div>
      <!-- Upstream errors (absent when ops monitoring is disabled) -->
      <div
        v-if="props.stats.upstream_errors != null"
        class="flex items-center gap-1"
        data-testid="today-upstream-errors"
      >
        <span class="text-gray-500 dark:text-gray-400"
          >{{ t('admin.accounts.stats.upstreamErrors') }}:</span
        >
        <span
          :class="[
            'font-medium',
            props.stats.upstream_errors > 0
              ? 'text-red-600 dark:text-red-400'
              : 'text-gray-700 dark:text-gray-300'
          ]"
          >{{ formatNumber(props.stats.upstream_errors) }}</span
        >
      </div>
    </div>

    <!-- No data -->
    <div v-else class="text-xs text-gray-400">-</div>
    <AccountStatsReadStatus :stats="stats" :error="error" :loading="loading" @retry="$emit('retry')" />
    <p v-if="stats?.lifetime_status && stats.lifetime_status !== 'ready'" class="text-xs text-amber-600" :title="stats.lifetime_updated_at">
      {{ t('admin.accounts.statsRead.' + (stats.lifetime_status === 'loading' ? 'lifetimePending' : stats.lifetime_status === 'stale' ? 'lifetimeStale' : 'lifetimeUnknown')) }}
    </p>
  </div>
</template>

<script setup lang="ts">
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import { useI18n } from 'vue-i18n'
import { formatCurrency, formatNumber } from '@/utils/format'
import type { WindowStats } from '@/types'
import ApiEquivalentCost from './ApiEquivalentCost.vue'
import AccountStatsReadStatus from './AccountStatsReadStatus.vue'

defineEmits<{ (e: 'retry'): void }>()

const props = withDefaults(
  defineProps<{
    stats?: WindowStats | null
    loading?: boolean
    error?: string | null
  }>(),
  {
    stats: null,
    loading: false,
    error: null
  }
)

const { t } = useI18n()

// Format large token numbers (e.g., 1234567 -> 1.23M)
const formatTokens = (tokens: number): string => {
  if (tokens >= 1000000) {
    return `${(tokens / 1000000).toFixed(2)}M`
  } else if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}K`
  }
  return tokens.toString()
}
</script>
