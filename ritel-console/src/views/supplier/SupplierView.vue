<template>
  <AppLayout>
    <template v-if="!expired && !denied && tab === 'overview'" #actions>
      <RefreshButton :spinning="loading" :disabled="loading" @click="load()" />
    </template>
    <div v-if="expired" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
      {{ copy('sessionChanged') }}
      <button type="button" class="btn btn-secondary" @click="reload">{{ t('common.refresh') }}</button>
    </div>
    <SupplierAccounts v-else-if="tab === 'accounts'" :guard="guard" />
    <div v-else-if="denied" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
      {{ copy('denied') }}
      <button type="button" class="btn btn-secondary" :disabled="loading" @click="load()">{{ t('common.retry') }}</button>
    </div>
    <template v-else>
      <div v-if="error" role="alert" class="open-section mb-4 flex flex-wrap items-center justify-between gap-3">
        {{ t('supplierPortal.error') }}
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="load()">{{ t('common.retry') }}</button>
      </div>
      <div v-if="tab === 'overview'" class="space-y-5">
        <LoadingRegion v-if="!data && loading"><div class="skeleton h-56" /></LoadingRegion>
        <template v-if="data?.section === 'overview'">
          <AppHeading variant="section">{{ data.profile.name }}</AppHeading>
          <div class="grid gap-4 md:grid-cols-2">
            <MetricTile tone="primary" icon="chart" :label="t('supplierPortal.requests')" :hint="t('common.today')" :value="String(data.profile.today.requests)" />
            <MetricTile tone="blue" icon="dollar" shape="gem" :label="t('supplierPortal.accrued')" :hint="t('common.today')" :value="formatAdaptiveMoney(data.profile.today.accrued_amount)" />
          </div>
          <dl class="flex flex-wrap gap-3">
            <div v-for="(count, status) in data.profile.counts" :key="status" class="flex items-center gap-3 rounded-full bg-surface px-5 py-3">
              <dt>{{ t(`supplierPortal.${status}`) }}</dt><dd class="font-semibold tabular-nums">{{ count }}</dd>
            </div>
          </dl>
          <DataTable v-if="data.items.length" :columns="platformColumns" :data="data.items" row-key="platform" />
          <template v-if="data.changes.length">
            <AppHeading variant="section">{{ t('supplierPortal.rateHistory') }}</AppHeading>
            <DataTable :columns="rateColumns" :data="data.changes" />
          </template>
        </template>
      </div>
      <TablePageLayout v-else>
        <template #filters>
          <FilterBar @submit="applyDates">
            <label><span class="input-label">{{ t('supplierPortal.from') }}</span><input v-model="dates.from" type="date" class="input" required :max="dates.to" /></label>
            <label><span class="input-label">{{ t('supplierPortal.to') }}</span><input v-model="dates.to" type="date" class="input" required :min="dates.from" /></label>
            <button class="btn btn-tonal">{{ t('supplierPortal.apply') }}</button>
            <template #tools><RefreshButton :spinning="loading" :disabled="loading" @click="load()" /></template>
          </FilterBar>
        </template>
        <template #table>
          <DataTable v-if="data || !error" :key="tab" :columns="reportColumns" :data="data?.section === tab ? data.items : []" :loading="loading">
            <template #empty><EmptyState :title="t('common.noData')" /></template>
          </DataTable>
        </template>
      </TablePageLayout>
    </template>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '@/api/client'
import { supplierAccessDenied } from '@/api/supplier'
import MetricTile from '@/components/brand/MetricTile.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import SupplierAccounts from '@/components/supplier/SupplierAccounts.vue'
import { useSupplierImportCopy } from '@/features/supplier/importCopy'
import { useSupplierSession } from '@/features/supplier/useSupplierSession'
import { useSupplierRequest } from '@/features/supplier/useSupplierRequest'
import { supplierSection } from '@/navigation/supplierNavigation'
import { formatAdaptiveMoney, formatTimestamp } from '@/utils/consoleDisplay'

interface Overview {
  profile: { name: string; today: { requests: number; accrued_amount: number }; counts: Record<'pending' | 'approved' | 'rejected', number> }
  items: { platform: string; rpm: number; tpm: number; concurrency: number }[]
}
interface RateChange { created_at: string; account_name: string; old_rate: number; new_rate: number }
interface Report { day: string; account_name: string; model?: string; requests: number; accrued_amount: number }
const { t } = useI18n()
const copy = useSupplierImportCopy()
const { expired, guard } = useSupplierSession()
function reload() { window.location.reload() }
const route = useRoute()
const tab = computed(() => supplierSection(route.params.section))
const platformColumns = computed(() => ['platform', 'rpm', 'concurrency', 'tpm'].map(key => ({ key, label: t(`supplierPortal.${key}`) })))
const rateColumns = computed(() => [
  { key: 'created_at', label: t('supplierPortal.date'), formatter: (value: string) => formatTimestamp(value) },
  { key: 'account_name', label: t('supplierPortal.name') }, { key: 'old_rate', label: t('supplierPortal.oldRate') },
  { key: 'new_rate', label: t('supplierPortal.settlementRate') },
])
const reportColumns = computed(() => [
  { key: 'day', label: t('supplierPortal.date') }, { key: 'account_name', label: t('supplierPortal.name') },
  ...(tab.value === 'usage' ? [{ key: 'model', label: t('supplierPortal.model') }] : []),
  { key: 'requests', label: t('supplierPortal.requests') },
  { key: 'accrued_amount', label: t('supplierPortal.accrued'), formatter: (value: number) => formatAdaptiveMoney(value) },
])
let applied = { from: formatTimestamp(Date.now() - 29 * 86400000, true), to: formatTimestamp(Date.now(), true) }
const dates = reactive({ ...applied })
const { data, loading, error, load, reset, denied, deny } = useSupplierRequest(guard, async signal => {
  const section = tab.value
  if (section === 'overview') {
    // Promise.all stops reporting failures after the first rejection. Either read can revoke access.
    const checkAccess = (error: unknown): never => {
      if (!signal.aborted && supplierAccessDenied(error)) deny()
      throw error
    }
    const [overview, rates] = await Promise.all([
      api.get<Overview>('/supplier/overview', { signal }).catch(checkAccess),
      api.get<{ items: RateChange[] }>('/supplier/rate-changes', { signal }).catch(checkAccess),
    ])
    return { section, ...overview.data, changes: rates.data.items } as const
  }
  const report = await api.get<{ items: Report[] }>(`/supplier/${section}`, { params: applied, signal })
  return { section, items: report.data.items } as const
})
function applyDates() {
  applied = { ...dates }
  void load(true)
}
watch([tab, expired], ([section, invalid]) => {
  Object.assign(dates, applied)
  if (invalid || section === 'accounts') reset()
  else void load(true)
}, { immediate: true })
</script>
