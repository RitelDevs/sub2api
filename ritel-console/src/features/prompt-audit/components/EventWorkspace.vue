<template>
  <section class="min-w-0" :aria-label="t('admin.promptAudit.events.title')">
    <TablePageLayout>
    <template #filters>
    <FilterBar :active="moreActive" @submit="applyFilters" @reset="resetFilters">
      <input v-model="localFilters.keyword" type="search" class="input filter-bar-search" :aria-label="t('admin.promptAudit.events.keyword')" :placeholder="t('admin.promptAudit.events.keyword')" @change="filtersChanged" />
      <select v-model="localFilters.decision" class="input" :aria-label="t('admin.promptAudit.events.decision')" @change="applyFilters">
        <option value="">{{ t('admin.promptAudit.events.allDecisions') }}</option>
        <option v-for="value in ['pass', 'flag', 'critical']" :key="value" :value="value">{{ t(`admin.promptAudit.decisions.${value}`) }}</option>
      </select>
      <select v-model="localFilters.risk_level" class="input" :aria-label="t('admin.promptAudit.events.risk')" @change="applyFilters">
        <option value="">{{ t('admin.promptAudit.events.allRisks') }}</option>
        <option v-for="value in ['low', 'medium', 'high', 'critical']" :key="value" :value="value">{{ t(`admin.promptAudit.riskLevels.${value}`) }}</option>
      </select>
      <template #more>
        <label v-for="field in moreFields" :key="field.key">{{ t(`admin.promptAudit.events.${field.label}`) }}<input v-model="localFilters[field.key]" :type="field.type" class="input" @change="filtersChanged" /></label>
      </template>
      <template #tools>
        <button v-if="selectedIds.length" type="button" class="btn btn-secondary" @click="$emit('batch-delete')">
          {{ t('admin.promptAudit.events.deleteSelected', { count: selectedIds.length }) }}
        </button>
        <MoreActions><button type="button" class="btn btn-danger" data-test="filter-delete" @click="$emit('preview-delete')">
          <Icon name="trash" size="sm" />{{ t('admin.promptAudit.events.deleteByFilter') }}
        </button></MoreActions>
      </template>
    </FilterBar>
    </template>
    <template #table>
    <div v-if="error" role="alert" class="mb-3 rounded-[18px] bg-[var(--ritel-rose-container)] px-4 py-3 text-sm text-[var(--ritel-rose-deep)]">{{ error }}</div>
      <DataTable
        column-order-key="table-columns:prompt-audit-events:v1"
        :columns="columns"
        :primary-columns="['id', 'created_at', 'identity', 'group', 'route', 'result', 'actions']"
        :data="events"
        :loading="loading"
        :selected-keys="selectedIds"
        :selection-label="(event: PromptAuditEvent) => t('admin.promptAudit.events.selectEvent', { id: event.id })"
        row-key="id"
        selectable
        @update:selected-keys="$emit('selection', $event.map(Number))"
      >
        <template #cell-identity="{ row }">
          <p class="truncate font-semibold" :title="row.snapshot.username">{{ row.snapshot.username || '—' }}</p>
          <p class="cell-note truncate" :title="row.snapshot.user_email">{{ row.snapshot.user_email }}</p>
        </template>
        <template #cell-api_key="{ row }"><CopyableText :value="row.snapshot.api_key_name" /></template>
        <template #cell-group="{ row }">{{ row.snapshot.group_name || '—' }}</template>
        <template #cell-route="{ row }">
          <p class="truncate font-mono text-sm" :title="row.snapshot.endpoint">{{ row.snapshot.endpoint }}</p>
          <p class="cell-note">{{ row.snapshot.model }}</p>
        </template>
        <template #cell-result="{ row }">
          <StatusBadge :status="row.decision" :tone="row.decision === 'critical' ? 'danger' : row.decision === 'flag' ? 'warning' : 'success'" :label="formatDecisionRisk(row.decision, row.risk_level)" />
          <p v-if="row.categories.length" class="cell-note">{{ formatCategories(row.categories) }}</p>
        </template>
        <template #cell-created_at="{ row }">{{ formatDate(row.created_at) }}</template>
        <template #cell-preview="{ row }"><p class="whitespace-pre-wrap break-words">{{ row.snapshot.redacted_preview || '—' }}</p></template>
        <template #cell-actions="{ row }">
          <div class="workspace-row-actions">
            <button type="button" class="workspace-icon-action" :title="t('common.view')" :aria-label="t('common.view')" @click="$emit('view', row.id)"><Icon name="eye" size="sm" /></button>
            <button type="button" class="workspace-icon-action text-[var(--ritel-danger)]" :title="t('common.delete')" :aria-label="t('common.delete')" @click="$emit('delete', row.id)"><Icon name="trash" size="sm" /></button>
          </div>
        </template>
        <template #empty>{{ t('admin.promptAudit.events.empty') }}</template>
      </DataTable>
    </template>
    <template #pagination>
    <InfiniteListSentinel
      :loading="loading || loadingMore"
      :error="error"
      :has-more="hasMore"
      @load-more="$emit('load-more')"
      @retry="$emit('retry')"
    />
    </template>
    </TablePageLayout>
  </section>
</template>

<script setup lang="ts">
import { formatTimestamp as displayTimestamp } from '@/utils/consoleDisplay'

import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import CopyableText from '@/components/common/CopyableText.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import MoreActions from '@/components/common/MoreActions.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import DataTable from '@/components/common/DataTable.vue'
import type { PromptAuditEvent, PromptEventFilters } from '../types'
import { cloneData, emptyEventFilters, SCANNER_CATALOG } from '../viewModel'

const props = defineProps<{
  events: PromptAuditEvent[]; loadingMore?: boolean; hasMore: boolean
  filters: PromptEventFilters; selectedIds: number[]; loading: boolean; error: string
}>()
const emit = defineEmits<{
  (event: 'filters-change', value: PromptEventFilters): void
  (event: 'search', value: PromptEventFilters): void
  (event: 'selection', value: number[]): void
  (event: 'load-more'): void
  (event: 'retry'): void
  (event: 'view', id: number): void
  (event: 'delete', id: number): void
  (event: 'batch-delete'): void
  (event: 'preview-delete'): void
}>()
const { t } = useI18n()
const localFilters = reactive<PromptEventFilters>(cloneData(props.filters))
watch(() => props.filters, (value) => Object.assign(localFilters, cloneData(value)), { deep: true })
const columns = computed(() => [
  { key: 'id', label: 'ID', width: 96 },
  { key: 'created_at', label: t('admin.promptAudit.events.time'), width: 160 },
  { key: 'identity', label: t('admin.promptAudit.events.user'), weight: 1.4 },
  { key: 'api_key', label: t('admin.promptAudit.events.apiKey') },
  { key: 'group', label: t('admin.promptAudit.events.group') },
  { key: 'route', label: t('admin.promptAudit.events.route') },
  { key: 'result', label: t('admin.promptAudit.events.result') },
  { key: 'preview', label: t('admin.promptAudit.events.preview') },
  { key: 'actions', label: t('admin.promptAudit.common.actions'), width: 116 },
])

const moreFields = [
  { key: 'endpoint', label: 'endpoint', type: 'text' }, { key: 'group_id', label: 'groupId', type: 'number' },
  { key: 'user_id', label: 'userId', type: 'number' }, { key: 'api_key_id', label: 'apiKeyId', type: 'number' },
  { key: 'request_id', label: 'requestId', type: 'text' }, { key: 'prompt_hash', label: 'promptHash', type: 'text' },
  { key: 'start_at', label: 'startAt', type: 'datetime-local' }, { key: 'end_at', label: 'endAt', type: 'datetime-local' },
] as const
const moreActive = computed(() => moreFields.filter(field => localFilters[field.key]).length)

function filtersChanged() {
  emit('filters-change', cloneData(localFilters))
}
function applyFilters() {
  const value = cloneData(localFilters)
  emit('filters-change', value)
  emit('search', value)
}
function resetFilters() {
  Object.assign(localFilters, emptyEventFilters())
  applyFilters()
}
function formatDate(value: string): string { return displayTimestamp(value) }
const DECISIONS = new Set(['pass', 'flag', 'critical'])
const RISK_LEVELS = new Set(['low', 'medium', 'high', 'critical'])

function translateDecision(decision: string): string {
  return DECISIONS.has(decision) ? t(`admin.promptAudit.decisions.${decision}`) : decision
}
function translateRiskLevel(riskLevel: string): string {
  return RISK_LEVELS.has(riskLevel) ? t(`admin.promptAudit.riskLevels.${riskLevel}`) : riskLevel
}
function translateCategory(category: string): string {
  return SCANNER_CATALOG.some((scanner) => scanner.id === category)
    ? t(`admin.promptAudit.scanners.${category}`)
    : category
}
function formatDecisionRisk(decision: string, riskLevel: string): string {
  return `${translateDecision(decision)} · ${translateRiskLevel(riskLevel)}`
}
function formatCategories(categories: string[]): string {
  if (!categories.length) return '—'
  return categories.map(translateCategory).join(', ')
}
</script>
