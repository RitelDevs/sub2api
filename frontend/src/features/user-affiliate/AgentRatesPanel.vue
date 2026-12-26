<template>
  <LoadingSpinner v-if="loading" class="mx-auto my-12" />
  <EmptyState v-else-if="failed" icon="exclamationTriangle" :title="t('agentReseller.loadFailed')" :action-text="t('common.retry')" @action="refresh" />
  <EmptyState v-else-if="!rates.length" icon="grid" :title="t('agentReseller.noGroups')" />
  <div v-else class="open-page">
    <p v-if="!editable" role="status" class="px-3 text-ink-muted">{{ local('readOnly') }}</p>
    <div class="segmented">
      <form v-for="rate in rates" :key="rate.group_id" class="agent-rate" :aria-label="rate.group_name" @submit.prevent="save(rate)">
        <strong>{{ rate.group_name }}</strong>
        <span><small>{{ t('agentReseller.purchase') }}</small>{{ rate.purchase_multiplier }}×</span>
        <label>
          <small>{{ t('agentReseller.sell') }}</small>
          <input v-model.number="drafts[rate.group_id]" class="input w-full" type="number" :min="rate.purchase_multiplier" max="100" step="0.000001" required
            :aria-label="`${rate.group_name} · ${t('agentReseller.sell')}`" :disabled="!canEdit(rate) || saving === rate.group_id" />
        </label>
        <span><small>{{ t('agentReseller.profit') }}</small>{{ profit(rate) }}</span>
        <button type="submit" class="btn btn-secondary btn-sm min-h-11" :disabled="!!saving || !canEdit(rate) || !changed(rate) || !valid(rate)">
          {{ t(saving === rate.group_id ? 'common.saving' : 'common.save') }}
        </button>
        <p v-if="!valid(rate) && canEdit(rate)" role="alert" class="col-span-full input-error-text">{{ local('invalid', { min: rate.purchase_multiplier }) }}</p>
      </form>
    </div>
    <p class="px-3 text-sm text-ink-muted">{{ t('agentReseller.formula') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import userAPI, { type AgentGroupRate } from '@/api/user'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { useAffiliateCopy } from './affiliateCopy'

const { t } = useI18n()
const { t: local } = useAffiliateCopy()
const app = useAppStore()
const editable = computed(() => app.cachedPublicSettings?.agent_reseller_enabled === true)
const rates = ref<AgentGroupRate[]>([])
const drafts = ref<Record<number, number | string>>({})
const saving = ref<number>()
const loading = ref(false)
const failed = ref(false)
let disposed = false
const canEdit = (rate: AgentGroupRate) => editable.value && rate.enabled
const changed = (rate: AgentGroupRate) => drafts.value[rate.group_id] !== rate.sell_multiplier
function valid(rate: AgentGroupRate) {
  const value = drafts.value[rate.group_id]
  return typeof value === 'number' && value >= rate.purchase_multiplier && value <= 100 && Number(value.toFixed(6)) === value
}
function profit(rate: AgentGroupRate) {
  return valid(rate) ? `${Number((Number(drafts.value[rate.group_id]) - rate.purchase_multiplier).toFixed(6))}×` : '—'
}
async function refresh() {
  if (loading.value || saving.value) return
  loading.value = true
  try {
    const rows = await userAPI.getMyAgentGroupRates()
    if (disposed) return
    const edited = new Set(rates.value.filter(changed).map(rate => rate.group_id))
    drafts.value = Object.fromEntries(rows.map(row => [row.group_id,
      canEdit(row) && edited.has(row.group_id) ? drafts.value[row.group_id] : row.sell_multiplier]))
    rates.value = rows
    failed.value = false
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
async function save(rate: AgentGroupRate) {
  if (saving.value || !canEdit(rate) || !changed(rate) || !valid(rate)) return
  saving.value = rate.group_id
  const value = Number(drafts.value[rate.group_id])
  try {
    await userAPI.updateMyAgentSellMultiplier(rate.group_id, value)
    if (disposed) return
    rate.sell_multiplier = value
    app.showSuccess(t('agentReseller.saved'))
  } catch (error) {
    if (!disposed) app.showError(extractApiErrorMessage(error, t('agentReseller.saveFailed')))
  } finally {
    saving.value = undefined
  }
}
onMounted(refresh)
onScopeDispose(() => { disposed = true })
defineExpose({ refresh, loading, saving })
</script>

<style scoped>
.agent-rate { display: grid; grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)) auto; align-items: center; gap: 12px 24px; padding: 16px 22px; overflow-wrap: anywhere; }
.agent-rate span { font-weight: 600; font-variant-numeric: tabular-nums; }
.agent-rate small { display: block; color: var(--ritel-muted); font-size: .875rem; font-weight: 400; }
@media (max-width: 767px) {
  .agent-rate { grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) minmax(0, 1fr); gap: 10px 12px; padding: 16px; }
  .agent-rate strong { grid-column: span 2; }
  .agent-rate .btn { grid-column: 3; grid-row: 1; justify-self: end; }
}
</style>
