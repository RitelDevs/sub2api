<template>
  <div class="bulk-bar card-tone-primary">
    <div class="flex flex-wrap items-center gap-x-1 gap-y-1">
      <strong class="mr-2 text-base">{{
        selectedIds.length === 0
          ? t('admin.accounts.bulkEdit.title')
          : t(allResultsSelected ? 'admin.accounts.bulkActions.selectedAll' : 'admin.accounts.bulkActions.selected', { count: selectedIds.length })
      }}</strong>
      <button v-if="selectedIds.length > 0" type="button" class="bulk-link" @click="$emit('select-page')">{{ t('admin.accounts.bulkActions.selectCurrentPage') }}</button>
      <button v-if="!allResultsSelected && totalResults > selectedIds.length" type="button" class="bulk-link" :disabled="selectingAll" @click="$emit('select-all-results')">
        {{ selectingAll ? t('admin.accounts.bulkActions.selectingAll') : t('admin.accounts.bulkActions.selectAllResults', { count: totalResults }) }}
      </button>
      <button v-if="selectedIds.length > 0" type="button" class="bulk-link" @click="$emit('clear')">{{ t('admin.accounts.bulkActions.clear') }}</button>
    </div>
    <div class="flex flex-wrap gap-2">
      <template v-if="selectedIds.length > 0">
        <button type="button" class="btn btn-primary btn-sm" @click="$emit('edit-selected')">{{ t('admin.accounts.bulkActions.edit') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="$emit('toggle-schedulable', true)">{{ t('admin.accounts.bulkActions.enableScheduling') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="$emit('toggle-schedulable', false)">{{ t('admin.accounts.bulkActions.disableScheduling') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="$emit('reset-status')">{{ t('admin.accounts.bulkActions.resetStatus') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="$emit('refresh-token')">{{ t('admin.accounts.bulkActions.refreshToken') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="$emit('probe-upstream-billing')">{{ t('admin.accounts.bulkActions.probeUpstreamBilling') }}</button>
        <button v-if="canExport2fa" type="button" class="btn btn-secondary btn-sm" @click="$emit('export-2fa')">{{ t('admin.accounts.bulkExport2fa.title') }}</button>
        <button type="button" class="btn btn-danger btn-sm" @click="$emit('delete')">{{ t('admin.accounts.bulkActions.delete') }}</button>
      </template>
      <button v-else type="button" class="btn btn-primary btn-sm" @click="$emit('edit-filtered')">{{ t('admin.accounts.bulkActions.editFiltered', { count: totalResults }) }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  selectedIds: number[]
  totalResults: number
  selectingAll: boolean
  allResultsSelected: boolean
  canExport2fa?: boolean
}>()

defineEmits([
  'delete',
  'edit-selected',
  'edit-filtered',
  'clear',
  'select-page',
  'select-all-results',
  'toggle-schedulable',
  'reset-status',
  'refresh-token',
  'probe-upstream-billing',
  'export-2fa'
])

const { t } = useI18n()
</script>

<style scoped>
.bulk-bar { @apply mb-4 flex flex-col gap-3 rounded-[26px] p-4; }
.bulk-link { @apply min-h-9 rounded-full px-3 text-sm font-medium; }
.bulk-link:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
.bulk-link:disabled { @apply cursor-not-allowed opacity-60; }
</style>
