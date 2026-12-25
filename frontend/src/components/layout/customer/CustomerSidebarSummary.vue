<template>
  <section class="summary" data-testid="customer-sidebar-summary">
    <dl class="space-y-2">
      <div class="flex items-baseline justify-between gap-2">
        <dt class="shrink-0 text-ink-muted">{{ t('nav.customerSummary.balance') }}</dt>
        <dd class="flex min-w-0 items-baseline justify-end gap-1 tabular-nums">
          <span class="shrink-0 font-semibold" data-testid="sidebar-balance">{{ money(authStore.user?.balance) }}</span>
          <span v-if="outstanding" class="min-w-0 truncate text-sm text-ink-muted" :title="outstanding" data-testid="sidebar-outstanding">{{ outstanding }}</span>
        </dd>
      </div>
      <div class="flex items-baseline justify-between gap-2">
        <dt class="shrink-0 text-ink-muted">{{ t('nav.customerSummary.today') }}</dt>
        <dd class="font-semibold tabular-nums" data-testid="sidebar-today-cost">{{ money(stats?.today_actual_cost) }}</dd>
      </div>
    </dl>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <router-link :to="topUpTarget" class="btn btn-md btn-primary" @click="$emit('navigate', topUpTarget)">{{ t('nav.customerSummary.topUp') }}</router-link>
      <router-link to="/usage" class="btn btn-md btn-secondary" @click="$emit('navigate', '/usage')">{{ t('nav.customerSummary.usageButton') }}</router-link>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { getMyAutoCredit } from '@/api/autoCredit'
import { usageAPI } from '@/api/usage'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { useAuthStore } from '@/stores/auth'
import { browserTimezone, formatAdaptiveMoney } from '@/utils/consoleDisplay'

const props = defineProps<{ showPurchase: boolean }>()
defineEmits<{ navigate: [path: string] }>()
const { t } = useI18n()
const authStore = useAuthStore()
const topUpTarget = computed(() => props.showPurchase ? '/purchase' : '/redeem')

// Menu requests must end with this account's drawer. The billing store keeps watching balance changes after it closes.
const { data: stats, load: loadStats } = useDashboardRequest(signal =>
  usageAPI.getDashboardTodayStats({ timezone: browserTimezone() }, { signal }),
)
const { data: credit, load: loadCredit } = useDashboardRequest(() => getMyAutoCredit())
const outstanding = computed(() => {
  const amount = Number(credit.value?.outstanding)
  return Number.isFinite(amount) && amount !== 0 ? t('nav.customerSummary.outstanding', { amount: money(amount) }) : ''
})

function money(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? formatAdaptiveMoney(value, 'USD', 2, 4) : '—'
}

onMounted(() => {
  if (!authStore.user) return
  void loadStats()
  void loadCredit()
})
</script>

<style scoped>
.summary { min-width: 0; padding: 16px; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface-2); }
</style>
