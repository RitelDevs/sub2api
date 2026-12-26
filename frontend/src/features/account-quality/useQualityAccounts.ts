import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import { storeToRefs } from 'pinia'
import * as accountsAPI from '@/api/admin/accounts'
import type { QualityRuleAccountFilter } from '@/api/admin/accountQuality'
import type { AccountListItem, QualityPolicy } from '@/types'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useQualityPresentation } from './useQualityPresentation'
import type { QualitySession } from './useQualitySession'
import { isAdmission, ruleScope } from './qualityRules'

export function supportsStateProbeAccount(account: AccountListItem) {
  return (
    account.platform === 'openai' &&
    ['oauth', 'setup-token'].includes(account.type) &&
    account.extra?.synthetic_ui_test !== true
  )
}

type PickerOptions = {
  visible: () => boolean
  editingTemplate: Readonly<Ref<number | null>>
  bulkEditing: Readonly<Ref<boolean>>
  bulkRuleIds: Ref<number[]>
  copying: Readonly<Ref<boolean>>
  isProbe: Readonly<Ref<boolean>>
  action: () => QualityPolicy['action']
}
export function useQualityAccounts(session: QualitySession, options: PickerOptions) {
  const { visible: showAccountPicker, editingTemplate, bulkEditing, bulkRuleIds, copying, isProbe } = options
  const { busy, planTemplate } = session
  const { t } = useI18n()
  const { message } = useQualityPresentation()
  const { plans } = storeToRefs(useAccountQualityStore())
  const selectedAccounts = ref<number[]>([])
  const search = ref(''),
    accountSearchActive = ref(false)
  const accountGroup = ref(''),
    accountType = ref(''),
    accountsError = ref(''),
    selectingAccounts = ref(false)
  // 状态筛选默认「正常」（全不勾 = 全部状态）；范围默认「所有匹配账户」，保存时按筛选自动包含。
  const accountStatuses = ref<string[]>(['active']),
    accountScope = ref<'all' | 'manual'>('all')
  const bulkSourceScope = ref('quarantine')
  const existingAccountIds = computed(
    () =>
      new Set(
        plans.value
          .filter(
            (plan) =>
              ruleScope(plan.pelican_config?.quality?.action) ===
              (bulkEditing.value ? bulkSourceScope.value : ruleScope(options.action()))
          )
          .map((plan) => plan.account_id)
      )
  )
  const selectableAccounts = computed(() => accounts.value.filter((account) => !accountDisabledReason(account)))
  let accountSelectionRequest = 0
  const accountFilters = () => ({
    search: search.value.trim(),
    group: accountGroup.value || undefined,
    type: accountType.value || undefined,
    status: accountStatuses.value.join(',') || undefined,
    lite: 'true',
    sort_by: 'id',
    sort_order: 'asc' as const
  })
  const accountList = useInfiniteList<AccountListItem>({
    pageSize: 50,
    keyOf: (account) => account.id,
    fetchPage: async (page, signal) => {
      const data = await accountsAPI.list(page, 50, accountFilters(), { signal })
      if (!signal.aborted) rememberAccounts(data.items)
      return { items: data.items, total: data.total, pages: Math.max(1, Math.ceil(data.total / 50)) }
    }
  })
  const { items: accounts, hasMore: accountHasMore, error: accountListError } = accountList
  const accountsLoading = computed(
    () => accountList.loading.value || accountList.loadingMore.value || accountList.refreshing.value
  )
  const accountsTotal = computed(() => accountList.total.value ?? 0)
  const accountPickerError = computed(
    () => accountsError.value || (accountListError.value ? message(accountListError.value) : '')
  )
  function invalidateAccountRequests() {
    accountSelectionRequest++
    selectingAccounts.value = false
    accountSearchActive.value = false
    accountList.clear()
    accountsError.value = ''
  }
  watch([search, accountGroup, accountType, accountStatuses], invalidateAccountRequests, { flush: 'sync' })
  const templateAccountIds = computed(
    () =>
      new Set(
        plans.value
          .filter((plan) => planTemplate.value[plan.id] === editingTemplate.value)
          .map((plan) => plan.account_id)
      )
  )

  // Retain explicitly selected rules across filters, including mixed selections. When adding
  // accounts, never expand a checked rule to its siblings on the same account.
  const eligibleRules = computed(() =>
    plans.value.filter(
      (plan) =>
        !isAdmission(plan) &&
        !session.pending.value[plan.id] &&
        ruleScope(plan.pelican_config?.quality?.action) === bulkSourceScope.value
    )
  )
  const eligibleIds = computed(() => new Set(eligibleRules.value.map((plan) => plan.account_id)))
  const pickerAccountIds = computed({
    get: () => {
      if (!bulkEditing.value) return selectedAccounts.value
      const selected = new Set(bulkRuleIds.value)
      return [...new Set(plans.value.filter((plan) => selected.has(plan.id)).map((plan) => plan.account_id))]
    },
    set: (ids: number[]) => {
      if (!bulkEditing.value) {
        selectedAccounts.value = ids
        return
      }
      const next = new Set(ids)
      const selected = new Set(bulkRuleIds.value)
      const existing = new Set(plans.value.filter((plan) => selected.has(plan.id)).map((plan) => plan.account_id))
      const eligible = new Set(eligibleRules.value.map((plan) => plan.id))
      bulkRuleIds.value = plans.value
        .filter(
          (plan) =>
            next.has(plan.account_id) &&
            !isAdmission(plan) &&
            (existing.has(plan.account_id) ? selected.has(plan.id) : eligible.has(plan.id))
        )
        .map((plan) => plan.id)
    }
  })
  function accountDisabledReason(account: AccountListItem) {
    if (bulkEditing.value)
      return eligibleIds.value.has(account.id) || pickerAccountIds.value.includes(account.id)
        ? ''
        : t('qualityOps.accountNoRule')
    if (editingTemplate.value && templateAccountIds.value.has(account.id))
      return t('qualityOps.accountCoveredByTemplate')
    if (!copying.value && existingAccountIds.value.has(account.id)) return t('qualityOps.accountHasRule')
    if (isProbe.value && !supportsStateProbeAccount(account)) return t('qualityOps.probeAccountUnsupported')
    return ''
  }
  const knownAccounts = new Map<number, AccountListItem>()
  function rememberAccounts(items: AccountListItem[]) {
    for (const account of items) knownAccounts.set(account.id, account)
  }
  watch(
    showAccountPicker,
    (show) => {
      if (!show) invalidateAccountRequests()
    },
    { flush: 'sync' }
  )
  watch(
    accounts,
    (items) => {
      session.pickerAccounts.value = items
    },
    { flush: 'sync' }
  )
  watch(
    session.revision,
    () => {
      invalidateAccountRequests()
      knownAccounts.clear()
    },
    { flush: 'sync' }
  )
  onScopeDispose(() => {
    accountSelectionRequest++
  })
  function cancelSelection() {
    accountSelectionRequest++
    selectingAccounts.value = false
  }
  function refreshAccounts() {
    if (showAccountPicker() && accountSearchActive.value) return accountList.refresh()
  }
  async function searchAccounts() {
    cancelSelection()
    accountsError.value = ''
    accountSearchActive.value = true
    await accountList.reset()
  }
  function loadMoreAccounts() {
    if (showAccountPicker() && accountSearchActive.value && !selectingAccounts.value) return accountList.loadMore()
  }
  function retryAccounts() {
    if (showAccountPicker() && accountSearchActive.value && !selectingAccounts.value) return accountList.retry()
  }
  function selectCurrentPage() {
    if (accountsLoading.value || selectingAccounts.value) return
    pickerAccountIds.value = [
      ...new Set([...pickerAccountIds.value, ...selectableAccounts.value.map((account) => account.id)])
    ]
  }
  function clearAccountSelection() {
    cancelSelection()
    pickerAccountIds.value = []
  }
  // 按当前筛选翻完所有页，返回没有禁用原因（已有同类规则、探针不支持等）的账号 id。
  // 中途被打断（切筛选、关弹窗）返回 null；翻页失败抛错，绝不返回半批结果。
  async function collectSelectableAccountIds(aborted: () => boolean): Promise<number[] | null> {
    const filters = accountFilters()
    const ids = new Set<number>()
    for (let page = 1, pages = 1; page <= pages; page++) {
      const data = await accountsAPI.list(page, 50, filters)
      if (aborted()) return null
      pages = Math.max(1, Math.ceil(data.total / 50))
      rememberAccounts(data.items)
      for (const account of data.items) if (!accountDisabledReason(account)) ids.add(account.id)
    }
    return [...ids]
  }
  async function selectMatchingAccounts() {
    if (accountsLoading.value || selectingAccounts.value || busy.value) return
    const request = ++accountSelectionRequest
    selectingAccounts.value = true
    accountsError.value = ''
    try {
      const ids = await collectSelectableAccountIds(() => request !== accountSelectionRequest)
      if (ids == null) return
      pickerAccountIds.value = [...new Set([...pickerAccountIds.value, ...ids])].filter(
        (id) => copying.value || bulkEditing.value || !existingAccountIds.value.has(id)
      )
    } catch (e) {
      if (request === accountSelectionRequest) accountsError.value = message(e)
    } finally {
      if (request === accountSelectionRequest) selectingAccounts.value = false
    }
  }
  function templateFilter(): QualityRuleAccountFilter {
    return {
      group: accountGroup.value || undefined,
      type: accountType.value || undefined,
      search: search.value.trim() || undefined,
      statuses: [...accountStatuses.value]
    }
  }

  function setFilter(filter: QualityRuleAccountFilter, scope: 'all' | 'manual' = 'all') {
    search.value = filter.search || ''
    accountGroup.value = filter.group || ''
    accountType.value = filter.type || ''
    accountStatuses.value = [...(filter.statuses ?? [])]
    accountScope.value = scope
  }
  return {
    search,
    accountGroup,
    accountType,
    accountStatuses,
    accountScope,
    selectedAccounts,
    existingAccountIds,
    selectingAccounts,
    accounts,
    accountHasMore,
    accountListError,
    accountsLoading,
    accountsTotal,
    accountPickerError,
    accountSearchActive,
    accountDisabledReason,
    pickerAccountIds,
    bulkSourceScope,
    knownAccounts,
    setFilter,
    templateFilter,
    cancelSelection,
    invalidateAccountRequests,
    refreshAccounts,
    searchAccounts,
    loadMoreAccounts,
    retryAccounts,
    selectCurrentPage,
    clearAccountSelection,
    selectMatchingAccounts
  }
}
