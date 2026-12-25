<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import type { Account } from '@/types'
import type { useAccountCatalogs } from './useAccountCatalogs'
import type { AccountEditor, PoolImportSeed } from './useAccountDialogs'
import { accountEditorLoaders } from './accountEditorLoaders'

const props = defineProps<{
  editor?: AccountEditor
  preparing?: 'edit' | 'bulk'
  catalogs: ReturnType<typeof useAccountCatalogs>['formCatalogs']['value']
  batchStatusTarget?: HTMLElement | null
}>()
const emit = defineEmits<{
  close: []
  created: []
  'start-pool': [seed: PoolImportSeed]
  updated: [account: Account]
  bulkUpdated: []
  whitelistsSaved: []
  retryProxies: []
  retainBatch: [retain: boolean]
}>()
const { t } = useI18n()
const titles = { create: 'admin.accounts.createAccount', edit: 'admin.accounts.editAccount', bulk: 'admin.accounts.bulkEdit.title' }
const { lazy, ready, retry } = useTaskDialogs()
const CreateAccountModal = lazy(accountEditorLoaders.create)
const EditAccountModal = lazy(accountEditorLoaders.edit)
const BulkEditAccountModal = lazy(accountEditorLoaders.bulk)
const kind = computed(() => props.editor?.kind ?? props.preparing)
const bulk = computed(() => props.editor?.kind === 'bulk' ? props.editor : undefined)

// The batch queue lives inside the bulk form. Let show=false reset the form
// and publish any results to its dedicated target before deciding to unmount.
function batchMounted() {
  ready.value = true
  emit('retainBatch', true)
}
watch(bulk, target => {
  if (!target && props.batchStatusTarget?.childElementCount === 0) emit('retainBatch', false)
}, { flush: 'post' })
</script>

<template>
  <DialogLoadError v-if="retry" @retry="retry" @close="emit('close')" />
  <BaseDialog v-else-if="kind && (!ready || preparing)" show width="narrow" :title="t(titles[kind])" @close="emit('close')">
    <div class="flex items-center gap-3" role="status">
      <LoadingSpinner size="sm" aria-hidden="true" />{{ t('common.loading') }}
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
    </template>
  </BaseDialog>
  <!-- The existing forms initialize on a false → true transition after mount. -->
  <CreateAccountModal v-if="editor?.kind === 'create'" :show="ready" @vue:mounted="ready = true" v-bind="catalogs"
    @retry-proxies="emit('retryProxies')" @close="emit('close')" @created="emit('created')" @start-pool="emit('start-pool', $event)" />
  <EditAccountModal v-else-if="editor?.kind === 'edit'" :show="ready" @vue:mounted="ready = true" :account="editor.account"
    v-bind="catalogs" @retry-proxies="emit('retryProxies')" @close="emit('close')" @updated="emit('updated', $event)" />
  <BulkEditAccountModal v-else-if="bulk || (ready && batchStatusTarget)" :show="!!bulk && ready" @vue:mounted="batchMounted" :batch-status-target="batchStatusTarget"
    :account-ids="bulk?.target.accountIds ?? []" :selected-platforms="bulk?.target.selectedPlatforms ?? []"
    :selected-types="bulk?.target.selectedTypes ?? []" :target="bulk?.target" :filtered-preview="bulk?.filteredPreview"
    :direct-video-eligible="bulk?.directVideoEligible" :proxies="catalogs.proxies" :groups="catalogs.groups"
    @close="emit('close')" @updated="emit('bulkUpdated')" @whitelists-saved="emit('whitelistsSaved')" />
</template>
