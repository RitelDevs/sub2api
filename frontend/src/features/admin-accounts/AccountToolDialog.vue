<script setup lang="ts">
import { ref, watch } from 'vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import { adminAPI } from '@/api/admin'
import type { Account, AccountListItem } from '@/types'
import type { SelectOption } from '@/components/common/Select.vue'
import type { AccountDialog } from './useAccountDialogs'

const props = withDefaults(defineProps<{
  dialog: AccountDialog
  accounts: AccountListItem[]
  threshold?: number | null
  globalBpsEnabled?: boolean
}>(), { threshold: undefined, globalBpsEnabled: true })
const emit = defineEmits<{
  close: []
  updated: [account: Account]
  reload: []
  performance: []
}>()
// Legacy editors initialize on the first false → true transition after mount.
const { lazy, ready, retry } = useTaskDialogs()
const NewAPIUpstreamConfigDialog = lazy(() => import('@/components/account/NewAPIUpstreamConfigDialog.vue'))
const ReAuthAccountModal = lazy(() => import('@/components/admin/account/ReAuthAccountModal.vue'))
const AccountTestModal = lazy(() => import('@/components/admin/account/AccountTestModal.vue'))
const AccountAcceptanceModal = lazy(() => import('@/components/admin/account/AccountAcceptanceModal.vue'))
const AccountStatsModal = lazy(() => import('@/components/admin/account/AccountStatsModal.vue'))
const IQTestModal = lazy(() => import('@/components/admin/account/IQTestModal.vue'))
const ScheduledTestsPanel = lazy(() => import('@/components/admin/account/ScheduledTestsPanel.vue'))
const SyncFromCrsModal = lazy(() => import('@/components/account/SyncFromCrsModal.vue'))
const ImportDataModal = lazy(() => import('@/components/admin/account/ImportDataModal.vue'))
const TempUnschedStatusModal = lazy(() => import('@/components/account/TempUnschedStatusModal.vue'))
const ErrorPassthroughRulesModal = lazy(() => import('@/components/admin/ErrorPassthroughRulesModal.vue'))
const TLSFingerprintProfilesModal = lazy(() => import('@/components/admin/TLSFingerprintProfilesModal.vue'))
const AccountPerformanceDialog = lazy(() => import('@/components/account/AccountPerformanceDialog.vue'))
const BulkExport2FADialog = lazy(() => import('@/components/admin/account/BulkExport2FADialog.vue'))
const AccountExportDialog = lazy(() => import('./AccountExportDialog.vue'))

const models = ref<SelectOption[]>([])
watch(() => props.dialog, async (dialog, _, cleanup) => {
  if (dialog.kind !== 'schedule') return
  let active = true
  cleanup(() => { active = false })
  models.value = []
  try {
    const items = await adminAPI.accounts.getAvailableModels(dialog.account.id)
    if (active) models.value = items.map(model => ({ value: model.id, label: model.display_name || model.id }))
  } catch { /* The panel also accepts a manually entered model. */ }
}, { immediate: true })
</script>

<template>
  <NewAPIUpstreamConfigDialog v-if="dialog.kind === 'upstream'" show :account="dialog.account" @close="emit('close')" @saved="emit('reload')" />
  <ReAuthAccountModal v-else-if="dialog.kind === 'reauth'" :show="ready" @vue:mounted="ready = true" :account="dialog.account" @close="emit('close')" @reauthorized="emit('updated', $event)" />
  <AccountTestModal v-else-if="dialog.kind === 'test'" :show="ready" @vue:mounted="ready = true" :account="dialog.account" :global-bps-enabled="globalBpsEnabled" @close="emit('close')" @tested="emit('reload')" />
  <AccountAcceptanceModal v-else-if="dialog.kind === 'acceptance'" :account-id="dialog.account.id" @close="emit('close')" />
  <AccountStatsModal v-else-if="dialog.kind === 'stats'" show :account="dialog.account" @close="emit('close')" />
  <IQTestModal v-else-if="dialog.kind === 'iq'" show :account="dialog.account" :accounts="accounts" @close="emit('close')" />
  <ScheduledTestsPanel v-else-if="dialog.kind === 'schedule'" show :account-id="dialog.account.id" :model-options="models" @close="emit('close')" />
  <SyncFromCrsModal v-else-if="dialog.kind === 'sync'" :show="ready" @vue:mounted="ready = true" @close="emit('close')" @synced="emit('reload')" />
  <ImportDataModal v-else-if="dialog.kind === 'import'" :show="ready" @vue:mounted="ready = true" @close="emit('close')" @imported="emit('close'); emit('reload')" />
  <TempUnschedStatusModal v-else-if="dialog.kind === 'temp'" :show="ready" @vue:mounted="ready = true" :account="dialog.account" @close="emit('close')" @reset="emit('close'); emit('updated', $event)" />
  <ErrorPassthroughRulesModal v-else-if="dialog.kind === 'rules'" :show="ready" @vue:mounted="ready = true" @close="emit('close')" />
  <TLSFingerprintProfilesModal v-else-if="dialog.kind === 'tls'" :show="ready" @vue:mounted="ready = true" @close="emit('close')" />
  <AccountPerformanceDialog v-else-if="dialog.kind === 'performance'" :account-id="dialog.account.id" :account-name="dialog.account.name" :upstream-error-threshold="threshold" @close="emit('close')" @updated="emit('performance')" />
  <BulkExport2FADialog v-else-if="dialog.kind === '2fa'" :account-ids="dialog.ids" @close="emit('close')" />
  <AccountExportDialog v-else-if="dialog.kind === 'export'" :ids="dialog.ids" :filters="dialog.filters" @close="emit('close')" />
  <DialogLoadError v-if="retry" @retry="retry" @close="emit('close')" />
</template>
