<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  selectedIds: number[]
  totalResults: number
  loadedCount: number
  selectingAll: boolean
  allResultsSelected: boolean
  canExport2fa?: boolean
  busy: boolean
}>()
const emit = defineEmits<{
  'edit-selected': []
  'toggle-schedulable': [value: boolean]
  'select-page': []
  'select-all-results': []
  'reset-status': []
  'refresh-token': []
  'probe-upstream-billing': []
  'export-2fa': []
  clear: []
  delete: []
}>()
const { t } = useI18n()
function collapse(event: KeyboardEvent) {
  const details = event.currentTarget as HTMLDetailsElement
  details.open = false
  details.querySelector('summary')?.focus()
}
</script>

<template>
  <div class="batch card-tone-primary" :aria-busy="busy || selectingAll">
    <div class="flex flex-wrap items-center gap-x-2">
      <strong role="status" class="mr-auto tabular-nums">{{ t(allResultsSelected ? 'admin.accounts.bulkActions.selectedAll' : 'admin.accounts.bulkActions.selected', { count: selectedIds.length }) }}</strong>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="busy" @click="emit('clear')">{{ t('admin.accounts.bulkActions.clear') }}</button>
    </div>
    <div v-if="!allResultsSelected && totalResults > selectedIds.length" class="flex flex-wrap gap-x-2">
      <button v-if="loadedCount < totalResults" class="btn btn-ghost btn-sm" type="button" :disabled="busy || selectingAll" @click="emit('select-page')">{{ t('admin.accounts.bulkActions.selectCurrentPage') }}</button>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="busy || selectingAll" @click="emit('select-all-results')">
        {{ selectingAll ? t('admin.accounts.bulkActions.selectingAll') : t('admin.accounts.bulkActions.selectAllResults', { count: totalResults }) }}
      </button>
    </div>
    <fieldset :disabled="busy || selectingAll" class="batch-actions" :aria-label="t('admin.accounts.details.actions')">
      <button type="button" class="btn btn-tonal btn-sm" @click="emit('edit-selected')">{{ t('admin.accounts.bulkActions.edit') }}</button>
      <button type="button" class="btn btn-secondary btn-sm" @click="emit('toggle-schedulable', true)">{{ t('admin.accounts.bulkActions.enableScheduling') }}</button>
      <button type="button" class="btn btn-secondary btn-sm" @click="emit('toggle-schedulable', false)">{{ t('admin.accounts.bulkActions.disableScheduling') }}</button>
      <details class="min-w-0" @keydown.esc.stop="collapse">
        <summary class="cursor-pointer text-sm font-medium">{{ t('admin.accounts.moreActions') }}</summary>
        <div class="extra-actions mt-2 flex flex-wrap gap-2">
          <button type="button" class="btn btn-secondary btn-sm" @click="emit('reset-status')">{{ t('admin.accounts.bulkActions.resetStatus') }}</button>
          <button type="button" class="btn btn-secondary btn-sm" @click="emit('refresh-token')">{{ t('admin.accounts.bulkActions.refreshToken') }}</button>
          <button type="button" class="btn btn-secondary btn-sm" @click="emit('probe-upstream-billing')">{{ t('admin.accounts.bulkActions.probeUpstreamBilling') }}</button>
          <button v-if="canExport2fa" type="button" class="btn btn-secondary btn-sm" @click="emit('export-2fa')">{{ t('admin.accounts.bulkExport2fa.title') }}</button>
          <button type="button" class="btn btn-danger btn-sm" @click="emit('delete')">{{ t('admin.accounts.bulkActions.delete') }}</button>
        </div>
      </details>
    </fieldset>
  </div>
</template>

<style scoped>
.batch { @apply mb-3 grid min-w-0 gap-x-4 gap-y-1 rounded-[26px] px-4 py-3; grid-template-columns: auto 1fr; }
.batch-actions { @apply col-span-full flex min-w-0 flex-wrap items-center gap-2; }
.batch summary { min-height: 44px; padding-left: 12px; border-radius: 20px; }
.batch details[open] { flex-basis: 100%; }
.batch button { white-space: normal; overflow-wrap: anywhere; }
@media (max-width: 900px) {
  .batch { grid-template-columns: minmax(0, 1fr); }
  .batch-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .batch-actions:has(details[open]) > :is(button:first-child, details) { grid-column: 1 / -1; }
  .batch-actions button { width: 100%; padding-inline: 10px; }
  .extra-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .extra-actions .btn-danger { grid-column: 1 / -1; }
  .batch button, .batch summary { min-height: 44px; }
}
</style>
