<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatCost, formatTokens } from '@/components/charts/distribution'
import type { AccountUsageSummary } from '@/types'
import { formatStatsCount, formatStatsDuration } from './accountStatsFormat'

const props = defineProps<{ summary: AccountUsageSummary }>()
const { t } = useI18n()

const metrics = computed(() => {
  const { summary } = props
  return [
    {
      label: t('admin.accounts.stats.totalCost'), icon: 'dollar', tone: 'card-tone-primary',
      value: formatCost(summary.total_cost),
      details: [
        `${t('usage.userBilled')} ${formatCost(summary.total_user_cost)}`,
        `${t('admin.accounts.stats.standardCost')} ${formatCost(summary.total_standard_cost)}`
      ]
    },
    {
      label: t('admin.accounts.stats.avgDailyCost'), icon: 'calculator', tone: '',
      value: formatCost(summary.avg_daily_cost),
      details: [
        `${t('usage.userBilled')} ${formatCost(summary.avg_daily_user_cost)}`,
        t('admin.accounts.stats.basedOnActualDays', { days: summary.actual_days_used })
      ]
    },
    {
      label: t('admin.accounts.stats.totalRequests'), icon: 'bolt', tone: 'card-tone-blue',
      value: formatStatsCount(summary.total_requests),
      details: [`${t('admin.accounts.stats.avgDailyRequests')} ${formatStatsCount(Math.round(summary.avg_daily_requests))}`]
    },
    {
      label: t('admin.accounts.stats.accumulatedTokens'), icon: 'cube', tone: '',
      value: formatTokens(summary.total_tokens),
      details: [`${t('admin.accounts.stats.dailyAvgTokens')} ${formatTokens(Math.round(summary.avg_daily_tokens))}`]
    }
  ] as const
})

const days = computed(() => {
  const { today, highest_cost_day, highest_request_day } = props.summary
  return [
    { kind: 'today', title: t('admin.accounts.stats.todayOverview'), day: today },
    { kind: 'cost', title: t('admin.accounts.stats.highestCostDay'), day: highest_cost_day },
    { kind: 'requests', title: t('admin.accounts.stats.highestRequestDay'), day: highest_request_day }
  ] as const
})
</script>

<template>
  <dl class="grid gap-3 text-xs min-[380px]:grid-cols-2 sm:text-sm lg:grid-cols-4">
    <div v-for="metric in metrics" :key="metric.icon" class="card min-w-0 p-4 sm:p-5" :class="metric.tone">
      <dt class="flex items-center justify-between gap-2 font-medium">
        {{ metric.label }}
        <Icon :name="metric.icon" size="sm" class="shrink-0" aria-hidden="true" />
      </dt>
      <dd class="ritel-number-display my-1 text-xl sm:text-3xl">{{ metric.value }}</dd>
      <dd v-for="detail in metric.details" :key="detail">{{ detail }}</dd>
    </div>
  </dl>

  <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
    <section v-for="item in days" :key="item.kind">
      <AppHeading as="h3" variant="minor">{{ item.title }}</AppHeading>
      <dl class="stats-details">
        <div v-if="item.kind !== 'today'">
          <dt>{{ t('admin.accounts.stats.date') }}</dt>
          <dd>{{ item.day?.label || '-' }}</dd>
        </div>
        <div>
          <dt>{{ t('usage.accountBilled') }}</dt>
          <dd>{{ formatCost(item.day?.cost) }}</dd>
        </div>
        <div>
          <dt>{{ t('usage.userBilled') }}</dt>
          <dd>{{ formatCost(item.day?.user_cost) }}</dd>
        </div>
        <div>
          <dt>{{ t('admin.accounts.stats.requests') }}</dt>
          <dd>{{ formatStatsCount(item.day?.requests ?? 0) }}</dd>
        </div>
        <template v-if="item.kind === 'today'">
          <div>
            <dt>{{ t('admin.accounts.stats.tokens') }}</dt>
            <dd>{{ formatTokens(item.day?.tokens ?? 0) }}</dd>
          </div>
          <div v-if="summary.today_upstream_errors != null" data-testid="today-upstream-errors">
            <dt>{{ t('admin.accounts.stats.upstreamErrors') }}</dt>
            <dd :class="{ 'text-[var(--ritel-danger)]': summary.today_upstream_errors > 0 }">
              {{ formatStatsCount(summary.today_upstream_errors) }}
            </dd>
          </div>
        </template>
      </dl>
    </section>
    <section>
      <AppHeading as="h3" variant="minor">{{ t('admin.accounts.stats.performance') }}</AppHeading>
      <dl class="stats-details">
        <div>
          <dt>{{ t('admin.accounts.stats.avgResponseTime') }}</dt>
          <dd>{{ formatStatsDuration(summary.avg_duration_ms) }}</dd>
        </div>
        <div>
          <dt>{{ t('admin.accounts.stats.daysActive') }}</dt>
          <dd>{{ summary.actual_days_used }} / {{ summary.days }}</dd>
        </div>
        <div v-if="summary.total_upstream_errors != null" data-testid="total-upstream-errors">
          <dt>{{ t('admin.accounts.stats.totalUpstreamErrors') }}</dt>
          <dd>{{ formatStatsCount(summary.total_upstream_errors) }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.stats-details { @apply mt-2 space-y-1 text-sm; }
.stats-details > div { @apply flex items-baseline justify-between gap-3; }
.stats-details dt { @apply text-ink-muted; }
.stats-details dd { @apply text-right font-semibold tabular-nums; }
</style>
