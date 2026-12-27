<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AffiliateAdminEntry } from '@/api/admin/affiliates'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import AffiliateEditor from './AffiliateEditor.vue'
import { useFeatureCopy } from './featureCopy'
import { useAffiliateUsers } from './useAffiliateUsers'

const props = defineProps<{ enabled: boolean; active: boolean }>()
const { t } = useI18n()
const copy = useFeatureCopy()
const key = 'admin.settings.features.affiliate.customUsers'
const {
  search, selected, list, reload, editor, resetTarget, busy,
  edit, editBatch, askReset, confirmReset, close, save,
} = useAffiliateUsers(props)
const toolbar = ref<HTMLElement | null>(null)
const columns = computed(() => [
  { key: 'email', label: t(`${key}.col.email`), primary: true },
  { key: 'username', label: t(`${key}.col.username`), primary: true },
  { key: 'aff_code', label: t(`${key}.col.code`), primary: true },
  { key: 'aff_rebate_rate_percent', label: t(`${key}.col.rate`), primary: true },
  { key: 'actions', label: t(`${key}.col.actions`), primary: true },
])
const selectionLabel = (entry: AffiliateAdminEntry) => entry.email || entry.username || `#${entry.user_id}`
</script>

<template>
  <section v-if="enabled" class="open-section space-y-4" aria-labelledby="affiliate-custom-users" data-testid="affiliate-custom-users">
    <header class="workspace-page-header">
      <div class="min-w-0 flex-[1_1_24rem]">
        <AppHeading id="affiliate-custom-users" tabindex="-1" as="h2" variant="section">{{ t(`${key}.title`) }}</AppHeading>
        <p class="input-hint">{{ t(`${key}.description`) }}</p>
        <p class="mt-1 text-sm font-medium">{{ copy('independent') }}</p>
      </div>
      <button type="button" class="btn btn-tonal" :disabled="busy" @click="edit()">
        <Icon name="plus" size="sm" aria-hidden="true" /> {{ t(`${key}.addButton`) }}
      </button>
    </header>
    <div class="flex flex-wrap items-center gap-3">
      <SearchInput
        v-model="search" class="min-w-0 max-w-md flex-[1_1_15rem]"
        :label="t(`${key}.searchPlaceholder`)" :placeholder="t(`${key}.searchPlaceholder`)" @search="reload"
      />
      <span v-if="list.total.value != null" class="text-sm text-ink-muted" aria-live="polite">
        {{ t(`${key}.totalLabel`, { total: list.total.value }) }}
      </span>
      <button v-if="selected.length" data-testid="affiliate-batch-rate" type="button" class="btn btn-secondary" :disabled="busy" @click="editBatch">
        {{ t(`${key}.batchButton`, { count: selected.length }) }}
      </button>
      <div ref="toolbar" class="table-filter-tools ml-auto" />
    </div>
    <DataTable
      :columns="columns" :data="list.items.value" :loading="list.loading.value" :toolbar-target="toolbar"
      column-order-key="admin-settings-affiliate-users" row-key="user_id" selectable :selection-disabled="busy"
      :selected-keys="selected" :selection-label="selectionLabel" @update:selected-keys="selected = $event.map(Number)"
    >
      <template #cell-aff_code="{ row }">
        <span class="font-mono">{{ row.aff_code }}</span>
        <StatusBadge v-if="row.aff_code_custom" status="custom" tone="primary" class="ml-1" :label="t(`${key}.customBadge`)" />
      </template>
      <template #cell-aff_rebate_rate_percent="{ row }">
        <span v-if="row.aff_rebate_rate_percent != null">{{ row.aff_rebate_rate_percent }}%</span>
        <span v-else class="text-ink-muted">{{ t(`${key}.useGlobal`) }}</span>
      </template>
      <template #cell-actions="{ row }">
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" data-testid="affiliate-edit" class="btn btn-ghost btn-sm" :disabled="busy" @click="edit(row)">{{ t('common.edit') }}</button>
          <button type="button" data-testid="affiliate-reset" class="btn btn-ghost btn-sm text-[var(--ritel-danger)]" :disabled="busy" @click="askReset(row)">{{ t('common.delete') }}</button>
        </div>
      </template>
      <template #empty>
        <p v-if="list.error.value" role="alert">{{ t('admin.settings.failedToLoad') }}</p>
        <EmptyState v-else icon="users" :title="t(`${key}.empty`)" />
      </template>
    </DataTable>
    <InfiniteListSentinel
      :loading="list.loading.value || list.loadingMore.value" :error="list.error.value"
      :has-more="list.hasMore.value" :progress="list.page.value" @load-more="list.loadMore" @retry="list.retry"
    />
    <AffiliateEditor v-if="editor" :target="editor" :busy="busy" @close="close" @save="save" />
    <ConfirmDialog
      :show="!!resetTarget" :busy="busy" danger :title="t(`${key}.resetTitle`)"
      :message="t(`${key}.resetMessage`, { email: resetTarget?.email ?? '' })" :confirm-text="t('common.delete')"
      @confirm="confirmReset" @cancel="close"
    />
  </section>
</template>
