<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import type { UserSubscription } from '@/types'
import { formatMoney } from '@/utils/consoleDisplay'
import { getRemainingDurationParts, isOneTimeDailyQuota } from '@/utils/subscriptionQuota'
import { DAY_MS } from './subscriptions'

const props = defineProps<{ subscription: UserSubscription }>()
const { t } = useI18n()
const windowDays = { daily: 1, weekly: 7, monthly: 30 }

function resetLabel(row: UserSubscription, period: keyof typeof windowDays) {
  const start = row[`${period}_window_start`]
  if (!start) return ''
  const oneTime = period === 'daily' && isOneTimeDailyQuota(row)
  const end = oneTime && row.expires_at ? row.expires_at : new Date(Date.parse(start) + windowDays[period] * DAY_MS)
  const parts = getRemainingDurationParts(end)
  if (!parts) return t('admin.subscriptions.windowNotActive')
  const unit = parts.days ? 'DaysHours' : parts.hours ? 'HoursMinutes' : 'Minutes'
  return t(`admin.subscriptions.${oneTime ? 'quotaEndsIn' : 'resetIn'}${unit}`, { ...parts })
}

const quotas = computed(() => {
  const row = props.subscription
  return (['daily', 'weekly', 'monthly'] as const).flatMap(period => {
    const limit = row.group?.[`${period}_limit_usd`]
    if (!limit) return []
    const used = row[`${period}_usage_usd`] ?? 0
    return [{
      period, label: t(`admin.subscriptions.${period}`), percent: used / limit * 100,
      amount: `${formatMoney(used)} / ${formatMoney(limit)}`, reset: resetLabel(row, period)
    }]
  })
})
</script>

<template>
  <ul v-if="quotas.length" class="quota-list list-wide">
    <li v-for="quota in quotas" :key="quota.period">
      <span class="text-ink-muted">{{ quota.label }}</span>
      <QuotaBar :value="quota.percent" :label="`${quota.label} ${quota.amount}`" :tone="quota.percent >= 90 ? 'danger' : quota.percent >= 70 ? 'orange' : 'primary'" />
      <span class="quota-amount">{{ quota.amount }}</span>
      <span v-if="quota.reset" class="quota-reset">{{ quota.reset }}</span>
    </li>
  </ul>
  <span v-else class="list-wide text-ink-muted">{{ t('admin.subscriptions.unlimited') }}</span>
</template>

<style scoped>
.quota-list { display: grid; grid-template-columns: max-content minmax(40px, 1fr) minmax(0, auto); gap: 8px 12px; }
.quota-list li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; row-gap: 0; }
.quota-amount { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.quota-reset { grid-column: 2 / -1; color: var(--ritel-muted); font-size: .8125rem; }
</style>
