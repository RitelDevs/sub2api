<template>
  <section class="workspace-panel operations-panel" aria-labelledby="quality-operations-heading">
    <h2 id="quality-operations-heading" class="sr-only">{{ t('qualityOps.operations') }}</h2>
    <TablePageLayout>
    <template #filters>
    <FilterBar>
      <select v-model="store.operationFilter" class="input" data-testid="quality-operation-filter" :aria-label="t('qualityOps.filterRecords')">
        <option value="all">{{ t('qualityOps.allOutcomes') }}</option>
        <option value="attention">{{ t('qualityOps.needsAttention') }}</option>
        <option value="passed">{{ t('qualityOps.passedRounds') }}</option>
        <option value="failed">{{ t('qualityOps.otherRounds') }}</option>
      </select>
      <button v-if="selectedPlan" type="button" class="chip" data-on="true" :aria-label="`${selectedPlan} · ${t('qualityOps.clearScope')}`" @click="store.selectedPlanId = null">
        {{ selectedPlan }}<Icon name="x" size="xs" />
      </button>
      <template #tools>
        <RefreshButton :label="t('qualityOps.refreshOperations')" :spinning="store.operationsLoading" :disabled="store.operationsLoading" @click="store.refreshOperations()" />
      </template>
    </FilterBar>
    </template>
    <template #table>
    <div v-if="store.operationsError" role="alert" class="panel-error">
      {{ store.operationsError }}
      <button @click="store.retryOperations()">{{ t('qualityOps.retry') }}</button>
    </div>
    <div class="operations-scroll" data-testid="operations-scroll" :aria-busy="store.operationsLoading">
      <DataTable
        :columns="operationColumns"
        :data="filteredOperations"
        row-key="id"
        :row-attrs="operationRowAttrs"
        column-order-key="admin-account-quality-operations"
        :loading="!store.operationsLoaded && store.operationsLoading"
      >
        <template #cell-time="{ row: operation }">
          <div class="time-cell">
            <time :datetime="operation.started_at">{{ date(operation.started_at) }}</time>
          </div>
        </template>
        <template #cell-account="{ row: operation }">
          <div class="account-cell">
            <button :title="operation.account_name" @click="store.selectedPlanId = operation.plan_id">
              <strong>{{ operation.account_name || `#${operation.account_id}` }}</strong>
            </button>
            <span>
              {{ t('qualityOps.rule') }} {{ operation.plan_id }}
              <span class="mx-1">·</span>
              #{{ operation.account_id }}
            </span>
          </div>
        </template>
        <template #cell-result="{ row: operation }">
          <span class="test-count" :class="allPassed(operation) ? 'test-passed' : 'test-other'">
            <Icon :name="allPassed(operation) ? 'checkCircle' : 'exclamationCircle'" size="xs" />
            {{ operation.passed_count }} / {{ operation.total_count }}
          </span>
          <span class="cell-note">
            {{
              t(
                operation.status === 'skipped'
                  ? 'qualityOps.skipped'
                  : allPassed(operation)
                    ? 'qualityOps.roundPassed'
                    : 'qualityOps.roundNotPassed'
              )
            }}
            <template v-if="operation.skipped_count">
              · {{ t('qualityOps.skippedCount', { n: operation.skipped_count }) }}
            </template>
          </span>
          <span v-if="operation.quality_429_streak" class="block text-xs text-[var(--ritel-gold-deep)]">
            {{ rateLimitLabel(operation.quality_429_streak) }}
          </span>
        </template>
        <template #cell-outcome="{ row: operation }">
          <div class="action-cell">
            <StatusBadge data-testid="quality-operation-outcome" :status="operation.quality_action || 'none'" :tone="badgeTone(operation.quality_action)" :label="operationLabel(operation)" />
            <span class="cell-note" :title="operationGroups(operation)">
              {{ operationGroups(operation) }}
            </span>
          </div>
        </template>
        <template #cell-actions="{ row: operation }">
          <button
            type="button"
            class="btn btn-ghost"
            data-testid="quality-operation-details"
            :aria-label="t('qualityOps.openRound', { account: operation.account_name, time: date(operation.started_at) })"
            @click="emit('details', operation)"
          >{{ t('qualityOps.details') }}</button>
        </template>
        <template #empty>
          <div v-if="store.operationsLoaded && !filteredOperations.length" class="panel-empty">
            <Icon name="document" size="lg" />
            <AppHeading variant="empty" as="h3">{{ t('qualityOps.noResults') }}</AppHeading>
            <p>{{ t('qualityOps.filteredEmptyHint') }}</p>
          </div>
        </template>
      </DataTable>
    </div>
    </template>
    <template #pagination>
      <InfiniteListSentinel
        :loading="store.moreLoading || store.operationsLoading"
        :error="store.operationsError"
        :has-more="!!store.cursor"
        :progress="store.operations.length"
        @load-more="store.refreshOperations(true)"
        @retry="store.retryOperations()"
      />
    <footer class="operations-footer">
      <span>{{ t('qualityOps.showingLoaded', { shown: filteredOperations.length, loaded: loaded }) }}</span>
      <span v-if="!store.cursor && !store.operationsLoading">{{ t('qualityOps.loadedEnd') }}</span>
    </footer>
    </template>
    </TablePageLayout>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import type { QualityOperation } from '@/api/admin/accountQuality'
import { allPassed, date } from './qualityRules'
import { useQualityPresentation, tone } from './useQualityPresentation'

const props = defineProps<{
  filteredOperations: QualityOperation[]
  selectedPlan?: string
  loaded: number
  activeId?: number
}>()
const emit = defineEmits<{ details: [operation: QualityOperation] }>()
const { t } = useI18n()
const store = useAccountQualityStore()
const { operationLabel, operationGroups, rateLimitLabel } = useQualityPresentation()
const badgeTone = (action: Parameters<typeof tone>[0]) => tone(action).replace('tone-', '').replace('muted', 'neutral') as BadgeTone
const operationColumns = computed(() => [
  { key: 'time', label: t('qualityOps.time'), primary: true, width: 172 },
  { key: 'account', label: t('qualityOps.accounts'), primary: true },
  { key: 'result', label: t('qualityOps.testResult'), primary: true },
  { key: 'outcome', label: t('qualityOps.accountAction'), primary: true, weight: 1.6 },
  { key: 'actions', label: t('common.actions'), primary: true, width: 116 }
])
const operationRowAttrs = (operation: QualityOperation) => ({
  'data-operation-id': operation.id,
  class: { 'selected-row': props.activeId === operation.id }
})
</script>

<style scoped>
.operations-scroll :deep(.selected-row > td) { background: var(--ritel-primary-container); }
.time-cell { white-space: nowrap; font-variant-numeric: tabular-nums; }
.account-cell button { display: block; max-width: 100%; text-align: left; }
.account-cell button:hover { text-decoration: underline; text-underline-offset: 4px; }
.account-cell strong { display: block; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.account-cell > span { color: var(--ritel-muted); font-size: .875rem; }
.test-count { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; font-variant-numeric: tabular-nums; }
.test-passed { color: var(--ritel-leaf-deep); }
.test-other { color: var(--ritel-danger); }
.cell-note { display: block; }
.operations-footer { display: flex; justify-content: space-between; gap: 12px; padding: 14px 4px; color: var(--ritel-muted); font-size: .875rem; }
</style>
<style scoped src="./qualityPanels.css"></style>
