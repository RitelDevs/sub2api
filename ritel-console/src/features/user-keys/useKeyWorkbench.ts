import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ApiKey } from '@/types'
import type { KeyWorkbenchRow } from '@/components/keys/keyWorkbenchTypes'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { maskApiKey } from '@/utils/maskApiKey'
import { connectionStatus, dailyExhausted, isPersonalKey, isSwitchable, managedKeyLabel } from './keyAccess'
import type { KeyDirectory } from './useKeyDirectory'
import type { useKeyActions } from './useKeyActions'

export function useKeyWorkbench(
  { apiKeys, linkedKey, formatUsageCost, pendingUsage, canAnalyze, now }: Pick<KeyDirectory, 'apiKeys' | 'linkedKey' | 'formatUsageCost' | 'pendingUsage' | 'canAnalyze' | 'now'>,
  { busyKeyIds, copiedKeyId }: Pick<ReturnType<typeof useKeyActions>, 'busyKeyIds' | 'copiedKeyId'>,
  groupName: (group: ApiKey['group']) => string,
) {
  const { t } = useI18n()
  // Keep directory rows stable across appends. Only mounted rows and the selected
  // detail read their live amounts, status and translated fields.
  const directoryRows = new WeakMap<ApiKey, KeyWorkbenchRow>()
  function directoryRow(key: ApiKey): KeyWorkbenchRow {
    const cached = directoryRows.get(key)
    if (cached) return cached
    const amount = computed(() => formatUsageCost(key.id, 'today_actual_cost', 2))
    const blocked = computed(() => isPersonalKey(key) && connectionStatus(key, now.value.getTime()))
    const blockedWhenActive = () => key.status === 'active' && !!blocked.value
    const row: KeyWorkbenchRow = {
      id: key.id,
      name: key.name,
      managed: isPersonalKey(key) ? undefined : key.pelican_self_test ? 'pelican' : 'app',
      get maskedKey() { return isPersonalKey(key) ? maskApiKey(key.key) : t(managedKeyLabel(key)) },
      get quotaUsed() { return key.quota_used },
      get quotaLimit() { return key.quota },
      get dailyLimit() { return key.rate_limit_1d },
      get dailyUsed() { return key.usage_1d },
      get dailyExhausted() { return dailyExhausted(key) },
      get groupName() { return groupName(key.group) },
      get statusLabel() { return t(blocked.value || (dailyExhausted(key) ? 'keys.dailyExhausted' : `keys.status.${key.status}`)) },
      get active() { return !blocked.value && key.status === 'active' },
      get switchable() { return isSwitchable(key) && !blockedWhenActive() },
      get copied() { return copiedKeyId.value === key.id },
      get busy() { return busyKeyIds.value.has(key.id) },
      get usagePending() { return pendingUsage.value.has(key.id) },
      get usageLabel() { return amount.value },
      get canAnalyze() { return canAnalyze(key.id, 'today_actual_cost') },
      get lastUsedLabel() { return formatTimestamp(key.last_used_at) || '—' },
      get expiryLabel() { return key.expires_at ? formatTimestamp(key.expires_at) : t('keys.noExpiration') },
    }
    directoryRows.set(key, row)
    return row
  }
  const workbenchRows = computed(() => apiKeys.value.map(directoryRow))
  const linkedRow = computed(() => linkedKey.value && directoryRow(linkedKey.value))
  return { workbenchRows, linkedRow }
}
