import { computed, onScopeDispose, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { useAppStore } from '@/stores/app'
import type { AccountPlatform, CheckMixedChannelResponse } from '@/types'

interface ChannelContext {
  show: boolean
  platform?: AccountPlatform
  groupIds: number[]
  accountId?: number
}

type Continue = () => Promise<void>
interface Warning {
  response?: CheckMixedChannelResponse
  message?: string
  onConfirm: Continue
}

function needsCheck(platform?: AccountPlatform) {
  return platform === 'antigravity' || platform === 'anthropic'
}

// Creation can pause before authorization and reuse that decision for multiple imports.
// Editing includes the existing account in the preflight request.
export function useMixedChannelConfirmation(context: () => ChannelContext, submitting: Ref<boolean>) {
  const { t } = useI18n()
  const app = useAppStore()
  const action = useConfirmedAction(() => ({ active: context().show, identity: context() }))
  const pending = shallowRef<Warning | null>(null)
  const show = computed(() => pending.value !== null)
  const fallback = () => t(context().accountId == null ? 'admin.accounts.failedToCreate' : 'admin.accounts.failedToUpdate')
  const message = computed(() => {
    const warning = pending.value
    if (!warning) return ''
    const details = warning.response?.details
    if (!details) return warning.message || warning.response?.message || fallback()
    return t('admin.accounts.mixedChannelWarning', {
      groupName: details.group_name || 'Unknown',
      currentPlatform: details.current_platform || 'Unknown',
      otherPlatform: details.other_platform || 'Unknown'
    })
  })

  let confirmed = false
  let revision = 0
  let execution: (() => boolean) | undefined

  function current() {
    const started = revision
    const active = execution
    return () => context().show && started === revision && (!active || active())
  }

  function cancel() {
    pending.value = null
  }

  function reset() {
    confirmed = false
    cancel()
  }

  watch(context, () => {
    submitting.value = false
    revision++
    cancel()
  }, { deep: true, flush: 'sync' })
  onScopeDispose(() => { revision++ })

  function open(warning: Warning) {
    if (!context().show || action.busy.value || pending.value) return
    pending.value = warning
  }

  async function confirm() {
    const warning = pending.value
    if (!context().show || !warning) return
    await action.run(async isCurrent => {
      execution = isCurrent
      submitting.value = true
      try {
        confirmed = true
        await warning.onConfirm()
        if (isCurrent()) pending.value = null
      } finally {
        execution = undefined
        if (isCurrent()) submitting.value = false
      }
    })
  }

  // The server can also return a conflict after the preflight succeeded.
  function isConflict(status?: number, code?: string) {
    return status === 409 && code === 'mixed_channel_warning' && needsCheck(context().platform)
  }

  function withConfirmation<T extends object>(payload: T, platform = context().platform): T {
    const copy: T & { confirm_mixed_channel_risk?: boolean } = { ...payload }
    if (needsCheck(platform) && confirmed) copy.confirm_mixed_channel_risk = true
    else delete copy.confirm_mixed_channel_risk
    return copy
  }

  async function check(onConfirm: Continue) {
    const { platform, groupIds, accountId } = context()
    if (!platform || !needsCheck(platform) || confirmed) return true
    const isCurrent = current()
    try {
      const response = await adminAPI.accounts.checkMixedChannelRisk({
        platform, group_ids: groupIds, ...(accountId == null ? {} : { account_id: accountId })
      })
      if (!isCurrent()) return false
      if (!response.has_risk) return true
      open({ response, onConfirm })
    } catch (error) {
      if (!isCurrent()) return false
      const failure = error as { message?: string; response?: { data?: { message?: string; detail?: string } } }
      const data = failure.response?.data
      const reason = accountId == null ? data?.message || data?.detail : failure.message
      app.showError(reason || fallback())
    }
    return false
  }

  async function run(proceed: Continue) {
    if (await check(proceed)) await proceed()
  }

  return { show, message, busy: action.busy, open, confirm, cancel, reset, current, run, isConflict, withConfirmation }
}
