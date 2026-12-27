import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfirmation } from '@/composables/useConfirmation'
import {
  clearPriorityStickyBindings, getPrioritySnapshot, getPriorityStickyBindings, recomputePriorityScheduling,
  type PrioritySchedulingRecomputeResult, type PrioritySnapshot, type PriorityStickyBindings,
} from '@/api/admin/priorityScheduling'

// Analysis filters do not identify the pool affected by a recomputation or cleanup.
function poolKey(snapshot?: PrioritySnapshot | null) {
  if (!snapshot) return ''
  const ids = snapshot.candidates.map(row => row.account_id).sort((a, b) => a - b)
  return JSON.stringify([snapshot.at, snapshot.model, snapshot.group_id, snapshot.config_revision, snapshot.performance_scope, ids])
}
function ready(snapshot?: PrioritySnapshot | null) {
  return snapshot?.history_status === 'ready' && snapshot.history_ready && !snapshot.history_error && !snapshot.history_refreshing
}

export function usePriorityActions(adminId: Ref<number | undefined>, accountNames: Ref<Map<number, string>>) {
  const { t } = useI18n()
  const result = shallowRef<PrioritySchedulingRecomputeResult | null>(null)
  const recomputing = ref(false)
  const recomputeError = ref('')
  const checking = ref(false)
  const stickyGroup = ref(2)
  const bindings = shallowRef<PriorityStickyBindings | null>(null)
  const stickyLoading = ref(false)
  const stickyError = ref('')
  const stickyNotice = ref('')
  let reviewRequest: AbortController | undefined
  let stickyVersion = 0
  const changes = computed(() => result.value?.diff?.filter(row => row.changed) ?? [])
  const confirmation = useConfirmation(() => ({
    active: !!adminId.value,
    identity: [adminId.value, stickyGroup.value, poolKey(result.value?.after)],
  }))
  const busy = computed(() => stickyLoading.value || checking.value || confirmation.busy.value)
  const canClearChanges = computed(() => {
    const group = result.value?.after?.group_id
    return !!changes.value.length && !!group && group > 0
  })

  function invalidateReview() {
    reviewRequest?.abort()
    reviewRequest = undefined
    result.value = null
    recomputing.value = checking.value = false
    recomputeError.value = ''
    confirmation.settle(false)
  }
  function resetBindings() {
    stickyVersion++
    bindings.value = null
    stickyLoading.value = false
    stickyError.value = stickyNotice.value = ''
    checking.value = false
  }
  watch(stickyGroup, resetBindings, { flush: 'sync' })

  function reset() {
    invalidateReview()
    stickyGroup.value = 2
    resetBindings()
  }

  async function loadSticky(group = stickyGroup.value) {
    if (!adminId.value || confirmation.busy.value) return
    stickyGroup.value = group
    resetBindings()
    if (!Number.isSafeInteger(group) || group <= 0) {
      stickyError.value = 'priorityScheduling.sticky.invalidGroup'
      return
    }
    const version = stickyVersion
    stickyLoading.value = true
    try {
      const data = await getPriorityStickyBindings(group)
      if (version !== stickyVersion) return
      if (data.group_id !== group) throw new Error('Unexpected sticky group')
      bindings.value = data
    } catch {
      if (version === stickyVersion) stickyError.value = 'priorityScheduling.sticky.error'
    } finally {
      if (version === stickyVersion) stickyLoading.value = false
    }
  }

  async function recompute() {
    if (!adminId.value || recomputing.value || busy.value) return
    invalidateReview()
    reviewRequest = new AbortController()
    const { signal } = reviewRequest
    const sticky = stickyVersion
    recomputing.value = true
    try {
      const captured = await getPrioritySnapshot(signal)
      if (signal.aborted) return
      const data = await recomputePriorityScheduling()
      if (signal.aborted) return
      const key = poolKey(captured)
      if (data.timed_out || !key || !data.after || !ready(data.after) || poolKey(data.before) !== key || poolKey(data.after) !== key) {
        recomputeError.value = data.timed_out ? 'priorityScheduling.recompute.timedOut' : 'priorityScheduling.recompute.error'
        return
      }
      result.value = data
      if (data.after.group_id && sticky === stickyVersion) void loadSticky(data.after.group_id)
    } catch {
      if (!signal.aborted) recomputeError.value = 'priorityScheduling.recompute.error'
    } finally {
      if (!signal.aborted) recomputing.value = false
    }
  }

  function confirmMessage(group: number, ids: number[]) {
    const current = bindings.value?.group_id === group ? bindings.value : null
    if (!ids.length) return t('priorityScheduling.sticky.confirmAll', { group, count: current?.total ?? 0 })
    if (!current || ids.length > 1) return t('priorityScheduling.sticky.confirmSome', { group, count: ids.length })
    const id = ids[0]
    const name = accountNames.value.get(id) ?? changes.value.find(row => row.account_id === id)?.account_name
    const count = current?.by_account.find(row => row.account_id === id)?.count ?? 0
    return t('priorityScheduling.sticky.confirmAccount', { group, count, account: name ? `${name} (#${id})` : `#${id}` })
  }

  async function verifyPool(review: PrioritySnapshot) {
    const signal = reviewRequest?.signal
    const sticky = stickyVersion
    if (!signal) return false
    const latest = await getPrioritySnapshot(signal).catch(() => null)
    if (signal.aborted || sticky !== stickyVersion) return false
    if (ready(latest) && poolKey(latest) === poolKey(review)) return true
    invalidateReview()
    recomputeError.value = 'priorityScheduling.recompute.error'
    return false
  }

  async function confirmClear(group: number, ids: number[], review?: PrioritySnapshot) {
    const version = stickyVersion
    let succeeded = false
    const accepted = await confirmation.run({
      title: t('priorityScheduling.sticky.title'), message: confirmMessage(group, ids),
      confirmText: t('priorityScheduling.sticky.clear'), danger: true,
    }, async isCurrent => {
      // A new selection can arrive while the operator is reviewing the prompt.
      if (review && !await verifyPool(review)) return
      if (!isCurrent() || version !== stickyVersion) return
      stickyError.value = stickyNotice.value = ''
      try {
        const data = await clearPriorityStickyBindings({ group_id: group, account_ids: ids })
        if (!isCurrent() || version !== stickyVersion) return
        if (data.group_id !== group) throw new Error('Unexpected cleanup group')
        if (group === stickyGroup.value) {
          bindings.value = { group_id: group, total: data.remaining, by_account: data.by_account }
        }
        succeeded = true
        stickyNotice.value = t('priorityScheduling.sticky.cleared', { count: data.deleted })
      } catch {
        if (isCurrent() && version === stickyVersion) stickyError.value = 'priorityScheduling.sticky.clearError'
      }
    })
    return accepted && succeeded
  }

  async function clearDisplayed(id?: number) {
    const current = bindings.value
    if (!adminId.value || busy.value || !current?.total || current.group_id !== stickyGroup.value) return false
    if (id != null && !current.by_account.some(row => row.account_id === id)) return false
    return confirmClear(current.group_id, id == null ? [] : [id])
  }

  async function clearChanged() {
    const review = result.value?.after
    if (!adminId.value || busy.value || !canClearChanges.value || !review?.group_id) return false
    const ids = changes.value.map(row => row.account_id)
    const sticky = stickyVersion
    checking.value = true
    const valid = await verifyPool(review)
    if (review !== result.value?.after || sticky !== stickyVersion) return false
    checking.value = false
    return valid && confirmClear(review.group_id, ids, review)
  }

  return {
    result, changes, recomputing, recomputeError, recompute, invalidateReview, canClearChanges,
    stickyGroup, bindings, stickyLoading, stickyError, stickyNotice, busy, confirmation,
    loadSticky, clearDisplayed, clearChanged, reset,
  }
}
