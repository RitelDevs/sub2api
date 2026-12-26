<template>
  <StatusBadge :status="group.subscription_type" :tone="subscription ? 'violet' : 'neutral'"
    :label="t(subscription ? 'admin.groups.subscription.subscription' : 'admin.groups.subscription.standard')" />
  <div v-if="subscription" class="mt-1 space-y-1 text-xs text-ink-muted">
    <div class="flex flex-wrap items-center gap-1">
      <span v-if="group.daily_limit_usd">
        <span :class="quotaClass">{{ loading ? '—' : usd(usage?.today_cost) }}</span> / {{ usd(group.daily_limit_usd) }}/{{ t('admin.groups.limitDay') }}
      </span>
      <span v-if="group.weekly_limit_usd">{{ usd(group.weekly_limit_usd) }}/{{ t('admin.groups.limitWeek') }}</span>
      <span v-if="group.monthly_limit_usd">{{ usd(group.monthly_limit_usd) }}/{{ t('admin.groups.limitMonth') }}</span>
      <span v-if="!group.daily_limit_usd && !group.weekly_limit_usd && !group.monthly_limit_usd">{{ t('admin.groups.subscription.noLimit') }}</span>
    </div>
    <div>{{ t('admin.groups.usageTotal') }} {{ loading ? '—' : usd(usage?.total_cost) }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminGroup } from '@/types'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { formatGroupCost, type GroupUsage } from './useGroupList'

const props = defineProps<{ group: AdminGroup, usage?: GroupUsage, loading: boolean }>()
const { t } = useI18n()
const subscription = computed(() => props.group.subscription_type === 'subscription')
const usd = (value?: number) => formatGroupCost(value) ?? t('common.notAvailable')
const quotaClass = computed(() => {
  if (props.loading || !props.usage || !Number.isFinite(props.usage.today_cost) || !props.group.daily_limit_usd) return
  const ratio = props.usage.today_cost / props.group.daily_limit_usd
  if (ratio >= 1) return 'font-semibold text-[var(--ritel-danger)]'
  if (ratio >= 0.8) return 'font-semibold text-[var(--ritel-gold-deep)]'
  return 'font-medium text-ink'
})
</script>
