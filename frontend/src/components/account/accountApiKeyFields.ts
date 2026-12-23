import { ref } from 'vue'
import { adminAPI } from '@/api/admin'

type Extra = Record<string, unknown>
type WebSearch = 'default' | 'enabled' | 'disabled'

export function useAccountWebSearch() {
  const available = ref(false)
  const mode = ref<WebSearch>('default')
  adminAPI.accounts.getManagementCapabilities().then(settings => {
    available.value = settings?.web_search_enabled === true
  }).catch(() => { available.value = false })

  function load(raw?: unknown) {
    // 旧账号存的是布尔值，false 表示继承全局设置。
    mode.value = raw === true || raw === 'enabled' ? 'enabled' : raw === 'disabled' ? 'disabled' : 'default'
  }

  function write(extra: Extra) {
    if (mode.value === 'default') delete extra.web_search_emulation
    else extra.web_search_emulation = mode.value
  }

  return { available, mode, load, write }
}

export interface AnthropicKeyFields {
  passthrough: boolean
  identity: 'default' | 'strip' | 'mimic'
  deductTokens: boolean
  cacheTtlBilling: boolean
  authScheme: 'x_api_key' | 'authorization_bearer'
}

export function readAnthropicKey(extra?: Extra): AnthropicKeyFields {
  // 历史数据可能同时开启两个互斥开关，优先保留抹除身份。
  const strip = extra?.anthropic_strip_claude_code_identity === true
  const mimic = !strip && extra?.anthropic_mimic_claude_code === true
  return {
    passthrough: extra?.anthropic_passthrough === true,
    identity: strip ? 'strip' : mimic ? 'mimic' : 'default',
    deductTokens: mimic && extra?.anthropic_mimic_claude_code_deduct_tokens === true,
    cacheTtlBilling: extra?.cache_ttl_billing_from_request === true,
    authScheme: extra?.anthropic_apikey_auth_scheme === 'authorization_bearer' ? 'authorization_bearer' : 'x_api_key'
  }
}

export function writeOptIn(extra: Extra, key: string, enabled: boolean) {
  if (enabled) extra[key] = true
  else delete extra[key]
}

export function applyAnthropicKey(extra: Extra, fields: AnthropicKeyFields) {
  const mimic = fields.identity === 'mimic'
  writeOptIn(extra, 'anthropic_passthrough', fields.passthrough)
  writeOptIn(extra, 'anthropic_strip_claude_code_identity', fields.identity === 'strip')
  writeOptIn(extra, 'anthropic_mimic_claude_code', mimic)
  writeOptIn(extra, 'anthropic_mimic_claude_code_deduct_tokens', mimic && fields.deductTokens)
  writeOptIn(extra, 'cache_ttl_billing_from_request', fields.cacheTtlBilling)
  if (fields.authScheme === 'authorization_bearer') extra.anthropic_apikey_auth_scheme = fields.authScheme
  else delete extra.anthropic_apikey_auth_scheme
}
