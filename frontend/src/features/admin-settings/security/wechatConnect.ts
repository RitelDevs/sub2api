import {
  defaultWeChatConnectScopesForMode,
  deriveWeChatConnectStoredMode,
  resolveWeChatConnectModeCapabilities,
  type WeChatConnectMode,
} from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'

type WeChatModes = Pick<SettingsForm,
  | 'wechat_connect_open_enabled'
  | 'wechat_connect_mp_enabled'
  | 'wechat_connect_mobile_enabled'
  | 'wechat_connect_mode'
>

// Return a patch so a save can normalize its snapshot without touching the live draft.
export function syncWeChatConnectMode(form: WeChatModes, preferredMode?: WeChatConnectMode) {
  const capabilities = resolveWeChatConnectModeCapabilities(
    form.wechat_connect_open_enabled,
    form.wechat_connect_mp_enabled,
    form.wechat_connect_mobile_enabled,
    form.wechat_connect_mode,
  )
  const open = capabilities.openEnabled
  const mp = capabilities.mpEnabled && !(capabilities.mobileEnabled && preferredMode === 'mobile')
  const mobile = capabilities.mobileEnabled && !mp
  const mode = deriveWeChatConnectStoredMode(open, mp, mobile, form.wechat_connect_mode)
  return {
    wechat_connect_open_enabled: open,
    wechat_connect_mp_enabled: mp,
    wechat_connect_mobile_enabled: mobile,
    wechat_connect_mode: mode,
    wechat_connect_scopes: defaultWeChatConnectScopesForMode(mode),
  }
}
