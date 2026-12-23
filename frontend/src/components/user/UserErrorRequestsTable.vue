<template>
  <div ref="table" class="error-table">
    <div>
      <IpGeoBatchToolbar class="!border-0 !p-0" :ips="rows.map((r) => r.client_ip)" @failed="emit('ipGeoBatchFailed')" />

      <DataTable :primary-columns="['created_at', 'key_name', 'model', 'status', 'message']"
        :toolbar-target="toolbarTarget"
        :columns="columns"
        @column-reorder="emit('column-reorder', $event)"
        :data="rows"
        :loading="loading"
        clickable-rows
        server-side-sort
        :default-sort-key="sortBy === 'status_code' ? 'status' : sortBy || 'created_at'"
        :default-sort-order="sortOrder || 'desc'"
        @sort="onSort"
        @rowClick="(row) => openDetail(row.id)"
      >
        <template #cell-model="{ row }">
          <span v-if="row.model" class="error-model"><BrandShape v-bind="markFor(row.model)" :size="34" aria-hidden="true"><ModelIcon :model="row.model" size="16px" /></BrandShape>{{ row.model }}</span>
          <span v-else class="text-ink-muted">-</span>
        </template>

        <template #cell-key_name="{ row }">
          <div>
            <span>{{ row.key_name || '-' }}</span>
            <span
              v-if="row.key_deleted"
              class="badge badge-danger ml-1"
            >{{ t('usage.errors.keyDeleted') }}</span>
          </div>
        </template>

        <template #cell-endpoint="{ row }">
          <span class="break-all">{{ row.inbound_endpoint?.trim() || '-' }}</span>
        </template>

        <template #cell-status="{ row }">
          <span class="badge" :class="statusClass(row.status_code)">
            {{ formatErrorStatusLabel(row.status_code, t) }}
          </span>
        </template>

        <template #cell-category="{ row }">
          <span>{{ t('usage.errors.categories.' + row.category) }}</span>
        </template>

        <template #cell-message="{ row }">
          <span
            v-if="row.message || row.status_code === 499"
            class="block max-w-[420px] truncate"
            :title="formatErrorMessageForStatus(row.status_code, userErrorMessage(row, t), t)"
          >{{ formatErrorMessageForStatus(row.status_code, userErrorMessage(row, t), t) }}</span>
          <span v-else class="text-ink-muted">-</span>
        </template>

        <template #cell-group="{ row }">
          <span
            v-if="row.group_name"
            class="badge badge-gray"
          >{{ row.group_name }}</span>
          <span v-else class="text-ink-muted">-</span>
        </template>

        <template #cell-type="{ row }">
          <span
            v-if="requestTypeBadge(row)"
            class="badge"
            :class="requestTypeBadge(row)!.className"
          >{{ requestTypeBadge(row)!.label }}</span>
          <span v-else class="text-ink-muted">-</span>
        </template>

        <template #cell-platform="{ row }">
          <span>{{ row.platform || '-' }}</span>
        </template>

        <template #cell-client_ip="{ row }">
          <div @click.stop>
            <div v-if="row.client_ip">
              <span class="font-mono text-sm">{{ row.client_ip }}</span>
              <IpGeoCell :ip="row.client_ip" />
            </div>
            <span v-else class="text-ink-muted">-</span>
          </div>
        </template>

        <template #cell-created_at="{ row }">
          <button type="button" class="error-detail-trigger"
            :data-error-detail="row.id" aria-haspopup="dialog"
            :aria-label="`${t('usage.errors.detail.title')} · ${formatDateTime(row.created_at)} · #${row.id}`"
            @click.stop="openDetail(row.id)">
            {{ formatDateTime(row.created_at) }}
          </button>
        </template>

        <template #cell-user_agent="{ row }">
          <span
            v-if="row.user_agent"
            class="block max-w-[320px] truncate"
            :title="row.user_agent"
          >{{ row.user_agent }}</span>
          <span v-else class="text-ink-muted">-</span>
        </template>

        <template #cell-actions="{ row }">
          <button type="button" class="btn btn-sm btn-secondary" data-testid="error-open-detail" @click.stop="openDetail(row.id)">{{ t('usage.errors.detail.title') }}</button>
        </template>

        <template #empty>
          <EmptyState :role="error ? 'alert' : undefined" :message="error ? t('usage.errors.failedToLoad') : t('usage.errors.empty')" />
        </template>
      </DataTable>
    </div>

    <InfiniteListSentinel
      :loading="loading || loadingMore"
      :error="error"
      :has-more="hasMore ?? false"
      @load-more="emit('load-more')"
      @retry="emit('retry')"
    />

    <UserErrorDetailModal v-model:show="showDetail" :error-id="selectedId" />
  </div>
</template>

<script setup lang="ts">
import { userErrorMessage } from '@/utils/userErrorMessage'
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import { markFor } from '@/brand/shapes'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import UserErrorDetailModal from '@/components/user/UserErrorDetailModal.vue'
import IpGeoCell from '@/components/common/IpGeoCell.vue'
import IpGeoBatchToolbar from '@/components/common/IpGeoBatchToolbar.vue'
import { formatDateTime } from '@/utils/format'
import {
  formatErrorStatusLabel,
  formatErrorMessageForStatus,
  mapErrorSortKey,
  numericRequestTypeKind,
  requestTypeBadgeClass,
  requestTypeLabelKey,
  statusCodeBadgeClass,
} from '@/utils/errorBadges'
import type { UserErrorRequest } from '@/types'
import type { Column } from '@/components/common/types'

const props = defineProps<{
  toolbarTarget?: string | HTMLElement | null
  rows: UserErrorRequest[]
  loading: boolean
  loadingMore?: boolean
  hasMore?: boolean
  error?: unknown
  /** Ordered fields and their main-row placement from the page's column settings. */
  visibleColumnKeys?: string[]
  primaryColumnKeys?: string[]
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}>()

const emit = defineEmits<{
  (e: 'load-more'): void
  (e: 'retry'): void
  (e: 'column-reorder', keys: string[]): void
  (e: 'ipGeoBatchFailed'): void
  (e: 'sort', sortBy: string, sortOrder: 'asc' | 'desc'): void
}>()

function onSort(key: string, order: 'asc' | 'desc') {
  emit('sort', mapErrorSortKey(key), order)
}

const { t } = useI18n()

const allColumns = computed<Column[]>(() => [
  { key: 'created_at', label: t('usage.errors.time'), sortable: true },
  { key: 'key_name', label: t('usage.errors.keyName') },
  { key: 'model', label: t('usage.errors.model'), sortable: true },
  { key: 'status', label: t('usage.errors.status'), sortable: true },
  { key: 'message', label: t('usage.errors.message') },
  { key: 'category', label: t('usage.errors.category') },
  { key: 'group', label: t('admin.usage.group') },
  { key: 'type', label: t('usage.type') },
  { key: 'platform', label: t('usage.errors.platform') },
  { key: 'endpoint', label: t('usage.errors.endpoint') },
  { key: 'client_ip', label: 'IP' },
  { key: 'user_agent', label: t('usage.userAgent') },
  { key: 'actions', label: t('usage.errors.detail.title') },
])

const columns = computed<Column[]>(() => {
  const ordered = props.visibleColumnKeys
    ? props.visibleColumnKeys.flatMap(key => allColumns.value.find(column => column.key === key) ?? [])
    : allColumns.value
  return ordered.map(column => ({
    ...column,
    primary: props.primaryColumnKeys?.includes(column.key)
  }))
})

function requestTypeBadge(row: UserErrorRequest): { label: string; className: string } | null {
  const kind = numericRequestTypeKind(row.request_type, row.stream)
  if (!kind) return null
  return { label: t(requestTypeLabelKey(kind)), className: requestTypeBadgeClass(kind) }
}

const showDetail = ref(false)
const selectedId = ref<number | null>(null)
const table = ref<HTMLElement>()

function focusDetail(id: number) {
  table.value?.querySelector<HTMLButtonElement>(`[data-error-detail="${id}"]`)?.focus({ preventScroll: true })
}

function openDetail(id: number) {
  focusDetail(id)
  selectedId.value = id
  showDetail.value = true
}

// Resizing between desktop and mobile replaces the original opener while the dialog is open.
watch(showDetail, open => {
  if (!open && selectedId.value != null) focusDetail(selectedId.value)
}, { flush: 'post' })

const statusClass = statusCodeBadgeClass
</script>

<style scoped>
.error-table { min-width: 0; }
.error-model { display: inline-flex; align-items: center; gap: 12px; font-weight: 600; overflow-wrap: anywhere; }
.error-detail-trigger { border-radius: 0; color: var(--ritel-muted); text-align: inherit; }
.error-detail-trigger:hover { color: var(--ritel-fg); }
@media (max-width: 767px) { .error-model { flex-direction: row-reverse; } }
@media (pointer: coarse) { .error-detail-trigger { min-height: 44px; } }
</style>
