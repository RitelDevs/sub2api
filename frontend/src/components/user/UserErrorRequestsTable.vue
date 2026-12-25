<template>
  <div ref="table" class="error-table">
    <div>
      <DataTable
        :toolbar-target="toolbarTarget"
        :columns="columns"
        @column-reorder="emit('column-reorder', $event)"
        :data="entries"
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
            <StatusBadge v-if="row.key_deleted" class="ml-1" status="deleted" tone="danger" :label="t('usage.errors.keyDeleted')" />
          </div>
        </template>

        <template #cell-endpoint="{ row }">
          <span class="break-all">{{ row.inbound_endpoint?.trim() || '-' }}</span>
        </template>

        <template #cell-status="{ row }">
          <button type="button" class="btn btn-ghost btn-sm error-detail-trigger" :data-error-detail="row.id" aria-haspopup="dialog"
            :aria-label="[t('usage.personal.diagnose'), row.failure.title, row.status_code || '', formatTimestamp(row.created_at), `#${row.id}`].filter(Boolean).join(' · ')"
            @click.stop="openDetail(row.id)">
            <StatusBadge :status="String(row.status_code)" :tone="row.failure.tone" :label="String(row.status_code || '—')" />
            <span class="diagnose-label">{{ t('usage.personal.diagnose') }}</span>
            <Icon name="arrowRight" size="sm" aria-hidden="true" />
          </button>
        </template>

        <template #cell-category="{ row }">{{ row.failure.classification }}</template>

        <template #cell-message="{ row }">
          <strong>{{ row.failure.title }}</strong>
          <span v-if="row.failure.warning" class="cell-note">{{ row.failure.warning }}</span>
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
          <time class="text-ink-muted" :datetime="row.created_at">{{ formatTimestamp(row.created_at) }}</time>
        </template>

        <template #cell-user_agent="{ row }">
          <span
            v-if="row.user_agent"
            class="block max-w-[320px] truncate"
            :title="row.user_agent"
          >{{ row.user_agent }}</span>
          <span v-else class="text-ink-muted">-</span>
        </template>

        <template #empty>
          <EmptyState :role="error ? 'alert' : undefined" :message="error ? t('usage.errors.failedToLoad') : t('usage.errors.empty')" />
        </template>
      </DataTable>
      <IpGeoBatchToolbar class="!border-0 !p-0" :ips="rows.map(r => r.client_ip)" @failed="emit('ipGeoBatchFailed')" />
    </div>

    <InfiniteListSentinel
      :loading="loading || loadingMore"
      :error="error"
      :has-more="hasMore ?? false"
      @load-more="emit('load-more')"
      @retry="emit('retry')"
    />

    <UserErrorDetailModal :show="linkedId != null" :error-id="linkedId ?? null" @update:show="emit('inspect')" @compare="emit('compare', $event)" />
  </div>
</template>

<script setup lang="ts">
import { failurePresentation } from '@/features/user-usage/failurePresentation'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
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
import { formatTimestamp } from '@/utils/consoleDisplay'
import {
  mapErrorSortKey,
  numericRequestTypeKind,
  requestTypeBadgeClass,
  requestTypeLabelKey,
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
  columns: Column[]
  linkedId?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}>()

const emit = defineEmits<{
  (e: 'load-more'): void
  (e: 'compare', row: UserErrorRequest): void
  (e: 'inspect', id?: number): void
  (e: 'retry'): void
  (e: 'column-reorder', keys: string[]): void
  (e: 'ipGeoBatchFailed'): void
  (e: 'sort', sortBy: string, sortOrder: 'asc' | 'desc'): void
}>()

function onSort(key: string, order: 'asc' | 'desc') {
  emit('sort', mapErrorSortKey(key), order)
}

const { t } = useI18n()

const entries = computed(() => props.rows.map(row => ({ ...row, failure: failurePresentation(row, t) })))

function requestTypeBadge(row: UserErrorRequest): { label: string; className: string } | null {
  const kind = numericRequestTypeKind(row.request_type, row.stream)
  if (!kind) return null
  return { label: t(requestTypeLabelKey(kind)), className: requestTypeBadgeClass(kind) }
}

const table = ref<HTMLElement>()

function focusDetail(id: number) {
  table.value?.querySelector<HTMLButtonElement>(`[data-error-detail="${id}"]`)?.focus({ preventScroll: true })
}

function openDetail(id: number) {
  focusDetail(id)
  emit('inspect', id)
}

// Resizing between desktop and mobile replaces the original opener while the dialog is open.
watch(() => props.linkedId, (id, previous) => {
  if (!id && previous) focusDetail(previous)
}, { flush: 'post' })
</script>

<style scoped>
.error-table { min-width: 0; }
.error-model { display: inline-flex; align-items: center; gap: 12px; font-weight: 600; overflow-wrap: anywhere; }
.error-detail-trigger { min-height: 44px; padding-inline: 6px; }
.error-detail-trigger svg { display: none; }
.cell-note { display: block; color: var(--ritel-orange-deep); font-size: .875rem; white-space: normal; }
@media (max-width: 767px) { .error-model { flex-direction: row-reverse; } }
@media (max-width: 380px) {
  .diagnose-label { display: none; }
  .error-detail-trigger svg { display: block; }
}
</style>
