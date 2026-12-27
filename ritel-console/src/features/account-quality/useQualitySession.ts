import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useAccountQualityStore } from '@/stores/accountQuality'
import type { AccountListItem, ScheduledTestPlan } from '@/types'

/** Shared selection and write locks live only for this page. Pinia retains the server summaries. */
export function useQualitySession(contextAccountId: Readonly<Ref<number | undefined>>) {
  const auth = useAuthStore()
  const store = useAccountQualityStore()
  const userKey = computed(() => (auth.user ? `${auth.user.id}:${auth.user.role}` : ''))
  const isAdmin = computed(() => auth.user?.role === 'admin')
  const busy = ref(false),
    error = ref(''),
    notice = ref('')
  const selectedRuleIds = ref<number[]>([])
  const pending = ref<Record<number, 'toggle' | 'run'>>({})
  const selectedRulesPending = computed(() => selectedRuleIds.value.some((id) => !!pending.value[id]))
  const pickerAccounts = shallowRef<AccountListItem[]>([])
  const accountNames = computed(() => {
    const names: Record<number, string> = {}
    for (const op of store.operations) if (op.account_name) names[op.account_id] = op.account_name
    for (const p of store.plans) if (p.account_name) names[p.account_id] = p.account_name
    for (const account of pickerAccounts.value) names[account.id] = account.name
    return names
  })
  function name(plan: ScheduledTestPlan) {
    return plan.account_name || accountNames.value[plan.account_id] || `#${plan.account_id ?? plan.id}`
  }
  const planTemplate = computed(() => {
    const owners: Record<number, number> = {}
    for (const tpl of store.templates) for (const id of tpl.plan_ids) owners[id] = tpl.id
    return owners
  })

  // A -> B -> A in one tick must still invalidate work started in the first session.
  const revision = ref(0)
  watch(
    [userKey, contextAccountId],
    () => {
      revision.value++
      error.value = notice.value = ''
      pending.value = {}
      selectedRuleIds.value = []
      pickerAccounts.value = []
      store.selectedPlanId = null
    },
    { flush: 'sync' }
  )
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })
  function capture() {
    const initial = revision.value
    return () => !disposed && initial === revision.value
  }
  return {
    userKey,
    revision,
    capture,
    isAdmin,
    canCopyRules: isAdmin,
    busy,
    error,
    notice,
    pending,
    selectedRuleIds,
    selectedRulesPending,
    pickerAccounts,
    name,
    planTemplate
  }
}
export type QualitySession = ReturnType<typeof useQualitySession>
