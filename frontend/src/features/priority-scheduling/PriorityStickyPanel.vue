<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PriorityStickyBindings } from '@/api/admin/priorityScheduling'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'

const group = defineModel<number>({ required: true })
const props = defineProps<{
  bindings: PriorityStickyBindings | null
  accountNames: Map<number, string>
  loading: boolean
  busy: boolean
  error: string
  notice: string
}>()
defineEmits<{ refresh: []; clear: [account?: number] }>()
const { t } = useI18n()
const columns = computed(() => [
  { key: 'account', label: t('priorityScheduling.account'), weight: 2 },
  { key: 'count', label: t('priorityScheduling.sticky.count') },
  { key: 'actions', label: t('common.actions') },
])
const accounts = computed(() => props.bindings?.by_account.map(({ account_id: id }) => {
  const name = props.accountNames.get(id)
  return name ? `${name} (#${id})` : `#${id}`
}).join(', '))
</script>

<template>
  <TablePageLayout data-testid="sticky-panel">
    <template #filters>
      <FilterBar @submit="!busy && $emit('refresh')">
        <label class="flex items-center gap-2 whitespace-nowrap text-sm">
          {{ t('priorityScheduling.sticky.group') }}
          <input v-model.number="group" type="number" min="1" required class="input min-w-0 max-w-24" data-testid="sticky-group" />
        </label>
        <template #tools>
          <button type="button" class="btn btn-danger" data-testid="sticky-clear-all" :disabled="busy || !bindings?.total" @click="$emit('clear')">
            {{ t('priorityScheduling.sticky.clearAll') }}
          </button>
          <RefreshButton :label="t('priorityScheduling.sticky.refresh')" :spinning="loading" :disabled="busy"
            data-testid="sticky-refresh" @click="$emit('refresh')" />
        </template>
      </FilterBar>
      <p class="mt-3 text-sm text-muted">{{ t('priorityScheduling.sticky.hint') }}</p>
    </template>
    <template #table>
      <div v-if="error" role="alert" class="text-[var(--ritel-danger)]">
        {{ t(error) }}
        <button v-if="!bindings" class="btn btn-secondary" :disabled="busy" @click="$emit('refresh')">{{ t('priorityScheduling.retry') }}</button>
      </div>
      <p v-if="notice" role="status" class="text-[var(--ritel-leaf-deep)]">{{ notice }}</p>
      <LoadingSpinner v-if="loading" class="mx-auto my-8" />
      <template v-else-if="bindings">
        <p data-testid="sticky-scope" class="my-2 font-medium">
          {{ t('priorityScheduling.sticky.total', { count: bindings.total }) }} · {{ t('priorityScheduling.group') }} #{{ bindings.group_id }}
        </p>
        <DataTable v-if="bindings.by_account.length" :columns="columns" :data="bindings.by_account"
          column-order-key="admin-priority-sticky" row-key="account_id">
          <template #cell-account="{ row }">
            <strong v-if="accountNames.has(row.account_id)">{{ accountNames.get(row.account_id) }}</strong>
            <p class="cell-note">#{{ row.account_id }}</p>
          </template>
          <template #cell-actions="{ row }">
            <button class="btn btn-danger btn-sm" :data-testid="`sticky-clear-${row.account_id}`" :disabled="busy"
              :aria-label="`${t('priorityScheduling.sticky.clear')} #${row.account_id}`" @click="$emit('clear', row.account_id)">
              {{ t('priorityScheduling.sticky.clear') }}
            </button>
          </template>
        </DataTable>
        <EmptyState v-else :title="t('priorityScheduling.sticky.empty')" />
        <details v-if="accounts" class="mt-3 text-sm text-muted">
          <summary>{{ t('priorityScheduling.reading.diagnostics') }}</summary>
          <p data-testid="sticky-scope-account">{{ t('priorityScheduling.sticky.scopeAccount', { group: bindings.group_id, accounts }) }}</p>
        </details>
      </template>
      <EmptyState v-else-if="!error" :title="t('priorityScheduling.sticky.loadHint')" />
    </template>
  </TablePageLayout>
</template>
