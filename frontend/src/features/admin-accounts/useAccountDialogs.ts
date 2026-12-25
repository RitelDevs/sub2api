import { computed, inject, onMounted, onScopeDispose, shallowRef, watch } from 'vue'
import { routeLocationKey } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useConfirmedAction } from '@/composables/useConfirmation'
import type { Account, AccountListItem } from '@/types'
import type UpstreamPools from '@/components/admin/operations/UpstreamPools.vue'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AccountQueryFilters } from './accountQuery'
import type { AccountTool } from './AccountManagementToolbar.vue'
import type { BulkEdit } from './useAccountSelection'

type Detail = 'edit' | 'stats' | 'test' | 'iq'
export type PoolImportSeed = Parameters<InstanceType<typeof UpstreamPools>['startImport']>[0]
type RowDialog = Exclude<Detail, 'edit'> | 'reauth' | 'temp' | 'schedule' | 'acceptance' | 'performance' | 'upstream'
export type AccountEditor =
  | { kind: 'create' }
  | { kind: 'edit'; account: Account }
  | ({ kind: 'bulk' } & BulkEdit)
export type AccountDialog =
  | AccountEditor
  | { kind: RowDialog; account: Account }
  | { kind: Exclude<AccountTool, 'export' | 'pools'> }
  | { kind: 'pools'; seed?: PoolImportSeed }
  | { kind: 'export'; ids: number[]; filters: AccountQueryFilters }
  | { kind: '2fa'; ids: number[] }
  | { kind: 'delete' | 'shadow'; account: Account }

export function useAccountDialogs(reload: () => Promise<void>) {
  const auth = useAuthStore()
  const route = inject(routeLocationKey, undefined)
  const app = useAppStore()
  const { t } = useI18n()
  const dialog = shallowRef<AccountDialog>()
  const editor = computed<AccountEditor | undefined>(() => {
    const current = dialog.value
    return current?.kind === 'create' || current?.kind === 'edit' || current?.kind === 'bulk' ? current : undefined
  })
  const loadingDetail = shallowRef<{ id: number; kind: Detail }>()
  // Keep the keyed create form mounted until the lazy pool editor accepts the draft.
  const singleEditor = computed(() => {
    if (dialog.value?.kind === 'pools' && dialog.value.seed) return { kind: 'create' } as const
    return editor.value?.kind !== 'bulk' ? editor.value : undefined
  })
  const singleEditorKey = computed(() => {
    const current = singleEditor.value
    if (current?.kind === 'create') return 'create'
    const id = current?.account.id ?? (loadingDetail.value?.kind === 'edit' ? loadingDetail.value.id : undefined)
    return id == null ? undefined : `edit-${id}`
  })
  // Keep selection.edit writable while all dialogs share one active request.
  const bulkEditor = computed({
    get: () => editor.value?.kind === 'bulk' ? editor.value : undefined,
    set(target: BulkEdit | undefined) {
      if (target) open({ ...target, kind: 'bulk' })
      else if (dialog.value?.kind === 'bulk') close()
    }
  })
  const decision = useConfirmedAction(() => ({
    active: dialog.value?.kind === 'delete' || dialog.value?.kind === 'shadow', identity: dialog.value
  }))
  function close() {
    loadingDetail.value = undefined
    dialog.value = undefined
  }
  function open(value: AccountDialog) {
    if (decision.busy.value) return
    if (!auth.isAdmin && ['2fa', 'upstream', 'rules', 'tls', 'sync', 'performance', 'pools'].includes(value.kind)) return
    loadingDetail.value = undefined
    dialog.value = value
  }
  function closeTool() {
    if (dialog.value?.kind === 'pools' && dialog.value.seed) open({ kind: 'create' })
    else close()
  }
  onMounted(() => {
    if (route?.query?.account_id || route?.query?.pool_id) open({ kind: 'pools' })
  })
  function configure(account: Account) {
    if (account.type === 'apikey' || (account.type === 'gateway' && account.credentials?.upstream_kind === 'new_api')) {
      open({ kind: 'upstream', account })
    }
  }
  async function detail(kind: Detail, { id }: AccountListItem) {
    if (decision.busy.value) return
    if (loadingDetail.value?.id === id && loadingDetail.value.kind === kind) return
    const request = { id, kind }
    loadingDetail.value = request
    dialog.value = undefined
    try {
      const account = await adminAPI.accounts.getById(id)
      if (loadingDetail.value === request) open({ kind, account })
    } catch (error) {
      if (loadingDetail.value === request) app.showError(extractApiErrorMessage(error, t('common.error')))
    } finally {
      if (loadingDetail.value === request) loadingDetail.value = undefined
    }
  }
  async function confirm() {
    const target = dialog.value
    if (target?.kind !== 'delete' && target?.kind !== 'shadow') return
    const { id, name } = target.account
    await decision.run(async current => {
      try {
        if (target.kind === 'delete') await adminAPI.accounts.delete(id)
        else await adminAPI.accounts.createSparkShadow(id, { name: `${name} (Spark)` })
        if (!current()) return
        if (target.kind === 'shadow') app.showSuccess(t('admin.accounts.createSparkShadowSuccess'))
        close()
        await reload()
      } catch (error) {
        if (current()) app.showError(extractApiErrorMessage(error, t(target.kind === 'shadow' ? 'admin.accounts.createSparkShadowFailed' : 'common.error')))
      }
    })
  }
  watch([() => auth.isAdmin, () => auth.user?.id], close, { flush: 'sync' })
  onScopeDispose(close)
  const rowDialogs = {
    test: (row: Account) => detail('test', row),
    stats: (row: Account) => detail('stats', row),
    'iq-test': (row: Account) => detail('iq', row),
    schedule: (account: Account) => open({ kind: 'schedule', account }),
    reauth: (account: Account) => open({ kind: 'reauth', account }),
    acceptance: (account: Account) => open({ kind: 'acceptance', account }),
    'create-spark-shadow': (account: Account) => open({ kind: 'shadow', account }),
    delete: (account: Account) => open({ kind: 'delete', account })
  }
  return {
    dialog, editor, singleEditor, singleEditorKey, bulkEditor, loadingDetail,
    open, close, closeTool, detail, rowDialogs, configure, confirm, decisionBusy: decision.busy
  }
}
