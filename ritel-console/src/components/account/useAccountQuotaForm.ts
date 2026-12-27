import { reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useQuotaNotifyState } from '@/composables/useQuotaNotifyState'
import type { Account } from '@/types'
import { sanitizeUrl } from '@/utils/url'
import { supportsAccountQuota } from '@/utils/accountQuota'
import {
  applyAnthropicQuotaSettings, applyStandardQuotaSettings, invalidAnthropicQuotaField, readAnthropicQuotaSettings,
  readStandardQuotaSettings, usesAnthropicQuota,
} from './accountQuotaSettings'

export function useAccountQuotaForm() {
  const { t } = useI18n()
  const notifications = useQuotaNotifyState()
  notifications.loadGlobalState()
  const profiles = ref<{ id: number; name: string }[]>([])
  const limits = reactive(readStandardQuotaSettings())
  const anthropic = reactive(readAnthropicQuotaSettings())

  function load(account?: Account) {
    const extra = account && supportsAccountQuota(account.type) ? account.extra : undefined
    Object.assign(limits, readStandardQuotaSettings(extra))
    notifications.loadFromExtra(extra)
    Object.assign(anthropic, readAnthropicQuotaSettings(account && usesAnthropicQuota(account) ? account : undefined))
  }

  async function loadProfiles() {
    try {
      const list = await adminAPI.tlsFingerprintProfiles.list()
      profiles.value = list.map(({ id, name }) => ({ id, name }))
    } catch {
      profiles.value = []
    }
  }

  function validate(account: Pick<Account, 'platform' | 'type'>) {
    if (!usesAnthropicQuota(account)) return ''
    const field = invalidAnthropicQuotaField(anthropic)
    if (field) return t('admin.users.platformQuota.invalidNumber', { fields: t(`admin.accounts.quotaControl.${field}`) })
    if (anthropic.customBaseUrlEnabled && anthropic.customBaseUrl.trim() && !sanitizeUrl(anthropic.customBaseUrl)) {
      return t('admin.accounts.quotaControl.customBaseUrl.urlHint')
    }
    return ''
  }

  function anthropicExtra(base?: Record<string, unknown>) {
    const extra = { ...base }
    applyAnthropicQuotaSettings(extra, anthropic)
    return extra
  }

  function writeLimits(extra: Record<string, unknown>, mode: 'create' | 'update') {
    applyStandardQuotaSettings(extra, limits, mode)
    notifications.writeToExtra(extra, mode)
  }

  const fields = { limits, anthropic, profiles, notify: notifications.state, notifyEnabled: notifications.globalEnabled }
  return { fields, load, loadProfiles, validate, writeLimits, anthropicExtra }
}
