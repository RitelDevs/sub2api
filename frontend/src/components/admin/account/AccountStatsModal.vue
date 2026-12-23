<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.usageStatistics')"
    width="extra-wide"
    @close="emit('close')"
  >
    <div class="space-y-6">
      <header v-if="account" class="flex items-center gap-3">
        <BrandShape v-bind="markFor(account.name)" aria-hidden="true">
          <Icon name="chartBar" size="md" />
        </BrandShape>
        <div class="min-w-0 flex-1">
          <p class="font-semibold text-ink">{{ account.name }}</p>
          <p class="text-sm text-ink-muted">{{ t('admin.accounts.last30DaysUsage') }}</p>
        </div>
        <StatusBadge :status="account.status" :label="t(`admin.accounts.status.${account.status}`)" />
      </header>

      <div v-if="failed" role="alert" class="flex flex-wrap items-center gap-3 text-[var(--ritel-danger)]">
        {{ t('admin.accounts.statsRead.failed') }}
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="loadStats">
          {{ t('admin.accounts.statsRead.retry') }}
        </button>
      </div>
      <div v-else-if="loading" class="flex justify-center py-12">
        <LoadingSpinner />
      </div>
      <template v-else-if="stats">
        <AccountStatsSummary :summary="stats.summary" />
        <!-- 监控未开启时不下发错误总数。明确的 0 仍须绘制。 -->
        <AccountStatsTrend
          :history="stats.history ?? []"
          :show-upstream-errors="stats.summary.total_upstream_errors != null"
        />
        <ModelDistributionChart :model-stats="stats.models" :loading="false" />
        <EndpointDistributionChart
          :endpoint-stats="stats.endpoints || []"
          :loading="false"
          :title="t('usage.inboundEndpoint')"
        />
        <EndpointDistributionChart
          :endpoint-stats="stats.upstream_endpoints || []"
          :loading="false"
          :title="t('usage.upstreamEndpoint')"
        />
      </template>
      <EmptyState v-else icon="chartBar" :title="t('admin.accounts.stats.noData')" />
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import EndpointDistributionChart from '@/components/charts/EndpointDistributionChart.vue'
import ModelDistributionChart from '@/components/charts/ModelDistributionChart.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import AccountStatsSummary from '@/features/admin-accounts/AccountStatsSummary.vue'
import AccountStatsTrend from '@/features/admin-accounts/AccountStatsTrend.vue'
import type { Account, AccountUsageStatsResponse } from '@/types'

const props = defineProps<{
  show: boolean
  account: Account | null
}>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

const stats = ref<AccountUsageStatsResponse | null>(null)
const loading = ref(false)
const failed = ref(false)
let statsAbort: AbortController | null = null

async function loadStats() {
  statsAbort?.abort()
  stats.value = null
  failed.value = false
  if (!props.show || !props.account) {
    loading.value = false
    return
  }
  const controller = new AbortController()
  statsAbort = controller
  loading.value = true
  try {
    const result = await adminAPI.accounts.getStats(props.account.id, 30, { signal: controller.signal })
    if (!result?.summary) throw new Error('Incomplete account statistics response')
    if (!controller.signal.aborted) stats.value = result
  } catch (cause) {
    if (!controller.signal.aborted) {
      failed.value = true
      console.error('Failed to load account stats:', cause)
    }
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

watch([() => props.show, () => props.account?.id], loadStats, { immediate: true })
onUnmounted(() => statsAbort?.abort())
</script>
