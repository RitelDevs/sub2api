import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { keysAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { useConfirmedAction } from '@/composables/useConfirmation'
import type { ApiKey } from '@/types'
import { isPersonalKey, isSwitchable } from './keyAccess'
import { groupBindings } from './keyDraft'
import type { KeyDirectory } from './useKeyDirectory'

type ConfirmationKind = 'delete' | 'quota' | 'rate'
type Confirmation = { kind: ConfirmationKind; target: ApiKey }

export function useKeyActions(
  directory: Pick<KeyDirectory, 'findKey' | 'replaceKey' | 'removeKey' | 'loadApiKeys' | 'resetApiKeys' |
    'appliedSearch' | 'sortState' | 'loading' | 'refreshing' | 'loadingMore'>,
  onReset: (saved: ApiKey) => void,
) {
  const app = useAppStore()
  const { t } = useI18n()
  const { copyToClipboard } = useClipboard()
  const busyKeyIds = ref(new Set<number>())
  const copiedKeyId = ref<number | null>(null)
  const confirmation = shallowRef<Confirmation>()
  let copiedTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  onScopeDispose(() => {
    disposed = true
    clearTimeout(copiedTimer)
  })

  function canManage(key: ApiKey) {
    return !disposed && isPersonalKey(key) && !busyKeyIds.value.has(key.id)
  }

  async function copyKey(key: ApiKey) {
    if (!canManage(key) || !await copyToClipboard(key.key, t('keys.copied')) || disposed) return
    copiedKeyId.value = key.id
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copiedKeyId.value = null }, 1800)
  }

  async function mutate(key: ApiKey, action: () => Promise<void>, failure: string) {
    if (!canManage(key)) return false
    busyKeyIds.value.add(key.id)
    try {
      await action()
      return true
    } catch {
      if (!disposed) app.showError(t(failure))
      return false
    } finally {
      busyKeyIds.value.delete(key.id)
    }
  }

  async function renameKey(row: ApiKey, value: string) {
    const name = value.trim()
    const key = directory.findKey(row.id)
    if (!name || !key || !canManage(key)) return false
    if (name === key.name) return true
    return mutate(key, async () => {
      const saved = await keysAPI.update(key.id, { name })
      if (disposed) return
      // A rename can change membership in a server-side search.
      if (directory.appliedSearch.value || directory.loading.value) void directory.resetApiKeys()
      else {
        directory.replaceKey({ ...key, ...saved })
        if (directory.sortState.value.sort_by === 'name' || directory.refreshing.value || directory.loadingMore.value) {
          void directory.loadApiKeys()
        }
      }
      app.showSuccess(t('keys.keyUpdatedSuccess'))
    }, 'keys.failedToSave')
  }

  function toggleKeyStatus(key: ApiKey) {
    if (!isSwitchable(key)) return
    const next = key.status === 'active' ? 'inactive' : 'active'
    return mutate(key, async () => {
      const saved = await keysAPI.toggleStatus(key.id, next)
      if (disposed) return
      if (saved.id === key.id) directory.replaceKey(saved)
      app.showSuccess(t(next === 'active' ? 'keys.keyEnabledSuccess' : 'keys.keyDisabledSuccess'))
      await directory.loadApiKeys()
    }, 'keys.failedToUpdateStatus')
  }

  function changeGroup(key: ApiKey, id: number, multiGroup: boolean) {
    if (key.group_id === id || (key.group_ids?.length ?? 0) > 1) return
    return mutate(key, async () => {
      const saved = await keysAPI.update(key.id, groupBindings(id, [], multiGroup))
      if (disposed) return
      if (saved.id === key.id) directory.replaceKey(saved)
      app.showSuccess(t('keys.groupChangedSuccess'))
      await directory.loadApiKeys()
    }, 'keys.failedToChangeGroup')
  }

  const { busy: confirming, run } = useConfirmedAction(() => ({
    active: !!confirmation.value,
    identity: [confirmation.value?.kind, confirmation.value?.target.id],
  }))
  const prompt = computed(() => {
    const request = confirmation.value
    if (!request) return null
    const { kind, target } = request
    const params = { name: target.name, used: target.quota_used?.toFixed(4) }
    const reset = kind === 'quota' ? 'resetQuota' : 'resetRateLimit'
    return {
      title: t(kind === 'delete' ? 'keys.deleteKey' : `keys.${reset}Title`),
      message: t(kind === 'delete' ? 'keys.deleteConfirmMessage' : `keys.${reset}ConfirmMessage`, params),
      confirmText: t(kind === 'delete' ? 'common.delete' : 'keys.reset'),
    }
  })
  function ask(kind: ConfirmationKind, target: ApiKey) {
    if (canManage(target) && !confirming.value && !confirmation.value) confirmation.value = { kind, target }
  }
  function cancel() { confirmation.value = undefined }

  function confirm() {
    return run(async isCurrent => {
      const request = confirmation.value
      if (!request || !canManage(request.target)) return
      const { kind, target } = request
      const current = directory.findKey(target.id)
      if (!current || !isPersonalKey(current)) return cancel()
      busyKeyIds.value.add(target.id)
      try {
        if (kind === 'delete') {
          await keysAPI.delete(target.id)
          // A completed deletion still changes this user's list if the prompt was dismissed.
          if (!disposed) directory.removeKey(target.id)
        } else {
          const saved = await keysAPI.update(target.id, kind === 'quota' ? { reset_quota: true } : { reset_rate_limit_usage: true })
          if (disposed) return
          if (saved.id === target.id) {
            directory.replaceKey(saved)
            if (isCurrent()) onReset(saved)
          }
          if (kind === 'rate') await directory.loadApiKeys()
        }
        if (!isCurrent()) return
        app.showSuccess(t(kind === 'delete' ? 'keys.keyDeletedSuccess' : kind === 'quota' ? 'keys.quotaResetSuccess' : 'keys.rateLimitResetSuccess'))
        cancel()
      } catch (cause) {
        if (!isCurrent()) return
        const error = cause as { message?: string; response?: { data?: { detail?: string } } }
        app.showError(kind === 'delete' ? error?.message || t('keys.failedToDelete')
          : error?.response?.data?.detail || t(kind === 'quota' ? 'keys.failedToResetQuota' : 'keys.failedToResetRateLimit'))
      } finally {
        busyKeyIds.value.delete(target.id)
      }
    })
  }
  return { busyKeyIds, copiedKeyId, copyKey, canManage, renameKey, toggleKeyStatus, changeGroup,
    ask, cancel, prompt, confirming, confirm }
}
