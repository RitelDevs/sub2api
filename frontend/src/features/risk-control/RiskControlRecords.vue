<template>
  <section class="open-section space-y-4" data-test="audit-records">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading variant="section" as="h2">{{ t('admin.riskControl.records') }}</AppHeading>
        <span v-if="total !== undefined" class="text-sm text-ink-muted">
          {{ t('admin.riskControl.overview.currentFilter') }} · {{ formatNumber(total) }}
        </span>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.imageSafetyRecords" :user-id="auth.user?.id" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div ref="tableTools" class="table-filter-tools" />
        <RefreshButton :label="t('admin.riskControl.refresh')" :spinning="loading" :disabled="loading" @click="reload" />
      </div>
    </div>
    <div class="filter-controls">
      <select v-model="filters.result" class="input sm:w-40" :aria-label="t('admin.riskControl.table.result')" @change="reload">
        <option value="">{{ t('admin.riskControl.result.all') }}</option>
        <option v-for="value in ['hit', 'blocked', 'pass', 'error']" :key="value" :value="value">{{ t(`admin.riskControl.result.${value}`) }}</option>
      </select>
      <input v-model.trim="filters.search" type="search" class="input flex-1 basis-52" :aria-label="t('admin.riskControl.filters.search')"
        :placeholder="t('admin.riskControl.filters.search')" @keyup.enter="reload" />
      <button type="button" class="btn btn-tonal" @click="reload"><Icon name="search" size="sm" />{{ t('common.search') }}</button>
      <button v-if="canClear" type="button" class="btn btn-ghost" @click="clearFilters">
        {{ t('admin.accounts.clearFilters') }}
      </button>
    </div>
    <details data-test="record-filters">
      <summary class="w-fit gap-2 text-sm font-medium">
        <Icon name="filter" size="sm" />{{ t('admin.accounts.moreFilters') }}<span v-if="extraCount">({{ extraCount }})</span>
      </summary>
      <div class="open-filter-toolbar mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div class="min-w-0">
          <label :for="groupId" class="input-label">{{ t('admin.riskControl.table.group') }}</label>
          <Select :id="groupId" v-model="filters.group_id" :options="groupOptions" searchable @change="reload" />
        </div>
        <label class="min-w-0"><span class="input-label">{{ t('admin.riskControl.table.endpoint') }}</span>
          <select v-model="filters.endpoint" class="input" @change="reload">
            <option value="">{{ t('admin.riskControl.filters.allEndpoints') }}</option>
            <option v-for="endpoint in endpoints" :key="endpoint" :value="endpoint">{{ endpoint }}</option>
          </select>
        </label>
        <label v-for="field in dates" :key="field" class="min-w-0">
          <span class="input-label">{{ t(`admin.riskControl.filters.${field}`) }}</span>
          <input v-model="filters[field]" type="datetime-local" class="input min-w-0" @change="reload" />
        </label>
      </div>
    </details>
    <p v-if="error" role="alert" class="text-sm text-[var(--ritel-rose-deep)]">{{ t('admin.riskControl.logsFailed') }}</p>
    <DataTable column-order-key="admin-risk-records" :toolbar-target="tableTools" :columns="columns" row-key="id"
      :primary-columns="['time', 'group', 'user', 'result', 'highest', 'input']" :data="items" :loading="loading">
      <template #empty><EmptyState v-if="!error" :title="t('admin.riskControl.emptyLogs')" /></template>
      <template #cell-time="{ row }">{{ formatDateTime(row.created_at) || '-' }}</template>
      <template #cell-group="{ row }">{{ row.group_name || '-' }}</template>
      <template #cell-user="{ row }">
        <div class="[overflow-wrap:anywhere]">{{ row.user_email || '-' }}</div>
        <div v-if="row.user_id" class="text-xs text-ink-muted">UID {{ row.user_id }}</div>
      </template>
      <template #cell-api_key="{ row }">{{ row.api_key_name || '-' }}</template>
      <template #cell-endpoint="{ row }">
        <div>{{ row.endpoint || '-' }}</div>
        <div class="text-xs text-ink-muted">{{ row.provider || '-' }} / {{ row.model || '-' }}</div>
      </template>
      <template #cell-result="{ row }"><AuditResultBadge :row="row" /></template>
      <template #cell-highest="{ row }">
        <div>{{ row.highest_category || '-' }}</div>
        <span class="text-xs text-ink-muted">{{ percent(row.highest_score) }}</span>
        <p v-if="row.matched_keyword" class="text-xs text-[var(--ritel-rose-deep)] [overflow-wrap:anywhere]">
          {{ t('admin.riskControl.matchedKeyword') }} · {{ row.matched_keyword }}
        </p>
      </template>
      <template #cell-action_meta="{ row }">
        <div>{{ violationCountText(row, t) }}</div>
        <div class="text-xs text-ink-muted">
          {{ t(row.email_sent ? 'admin.riskControl.emailSent' : 'admin.riskControl.emailNotSent') }}
          <span v-if="row.auto_banned"> / {{ t('admin.riskControl.autoBanned') }}</span>
        </div>
        <button v-if="row.user_id" class="btn btn-ghost btn-sm" type="button" @click="userId = row.user_id">
          {{ t('admin.moderationUsers.title') }}
        </button>
      </template>
      <template #cell-latency="{ row }">
        <div>{{ row.upstream_latency_ms == null ? '-' : `${row.upstream_latency_ms} ms` }}</div>
        <div v-if="row.queue_delay_ms != null" class="text-xs text-ink-muted">{{ t('admin.riskControl.queueDelay', { ms: row.queue_delay_ms }) }}</div>
      </template>
      <template #cell-input="{ row }">
        <button type="button" class="flex min-h-11 w-full min-w-0 max-w-sm items-center gap-2 rounded-[18px] text-left hover:bg-surface-3"
          :title="inputSummary(row, t)" @click="detail = row">
          <span class="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]">
            {{ inputSummary(row, t) }}
            <span v-if="row.action === 'cyber_policy'" class="block text-xs text-ink-muted">{{ evidenceStatusLabel(row.evidence_status, t) }}</span>
          </span>
          <Icon name="eye" size="sm" class="shrink-0 text-ink-muted" />
        </button>
      </template>
    </DataTable>
    <InfiniteListSentinel :loading="loading || loadingMore" :error="error" :has-more="hasMore" :progress="items.length"
      @load-more="list.loadMore" @retry="list.retry" />
    <RiskRecordDetail v-model="detail" />
    <BaseDialog :show="userId !== null" :title="t('admin.moderationUsers.title')" @close="userId = null">
      <ModerationUserPanel v-if="userId !== null" :key="userId" :user-id="userId" @changed="reload" />
    </BaseDialog>
  </section>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminGroup } from '@/types'
import type { ContentModerationLog } from '@/api/admin/riskControl'
import ModerationUserPanel from '@/components/admin/moderation/ModerationUserPanel.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'
import AuditResultBadge from './AuditResultBadge.vue'
import RiskRecordDetail from './RiskRecordDetail.vue'
import { evidenceStatusLabel, formatNumber, inputSummary, percent, violationCountText } from './riskControlPresentation'
import { useRiskRecords } from './useRiskRecords'

const props = defineProps<{ groups: AdminGroup[] }>()
const auth = useAuthStore()
const { t } = useI18n()
const { list, filters, extraCount, canClear, reload, clearFilters } = useRiskRecords()
const { items, total, loading, loadingMore, error, hasMore } = list
const tableTools = ref<HTMLElement | null>(null)
const detail = ref<ContentModerationLog | null>(null)
const userId = ref<number | null>(null)
const groupId = useId()
const groupOptions = computed(() => [
  { value: 0, label: t('admin.riskControl.filters.allGroups') },
  ...props.groups.map(group => ({ value: group.id, label: `${group.name} (${group.platform})` })),
])
const endpoints = ['/v1/messages', '/v1/responses', '/v1/chat/completions', '/v1beta/models', '/v1/images/generations', '/v1/images/edits']
const dates = ['from', 'to'] as const
const columnLabels = {
  time: 'time', group: 'group', user: 'user', api_key: 'apiKey', endpoint: 'endpoint', result: 'result',
  highest: 'highest', action_meta: 'actionMeta', latency: 'latency', input: 'input',
}
const weights: Record<string, number> = { time: 1.2, group: 0.85, user: 1.55, input: 1.8 }
const columns = computed(() => Object.entries(columnLabels).map(([key, label]) => ({
  key, label: t(`admin.riskControl.table.${label}`), sortable: false, weight: weights[key] ?? 1,
})))

defineExpose({ reload })
</script>
