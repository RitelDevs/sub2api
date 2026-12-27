import { computed, onMounted, ref } from 'vue'
import { useRequestFailover } from './requestFailover'
import { useSettingsResources } from '../../useSettingsResources'
import { adminAPI } from '@/api'
import type { BetaPolicySettings, OpenAIWebSocketIngressSettings } from '@/api/admin/settings'
import type AccountPerformanceSettings from '@/components/settings/AccountPerformanceSettings.vue'
import type { AdminGroup } from '@/types'

function nonEmpty(patterns: string[]) {
  return patterns.filter(pattern => pattern.trim() !== '')
}

function ingressDraft({ mode, enabled }: OpenAIWebSocketIngressSettings): Pick<OpenAIWebSocketIngressSettings, 'mode'> {
  if (mode === 'auto' || mode === 'enabled' || mode === 'disabled') return { mode }
  if (typeof enabled === 'boolean') return { mode: enabled ? 'auto' : 'disabled' }
  throw new Error('Invalid WebSocket ingress settings')
}

function betaDraft({ rules }: BetaPolicySettings): BetaPolicySettings {
  if (!Array.isArray(rules)) throw new Error('Invalid Beta policy')
  return {
    rules: rules.map(rule => ({
      ...rule,
      allow_account_ids: rule.allow_account_ids ?? [],
      allow_group_ids: rule.allow_group_ids ?? [],
    })),
  }
}

function betaPayload({ rules }: BetaPolicySettings): BetaPolicySettings {
  return {
    rules: rules.map(rule => {
      const whitelist = nonEmpty(rule.model_whitelist ?? [])
      const fallback = whitelist.length ? rule.fallback_action || 'pass' : undefined
      return {
        beta_token: rule.beta_token,
        allow_account_ids: rule.allow_account_ids ?? [],
        allow_group_ids: rule.allow_group_ids ?? [],
        action: rule.action,
        scope: rule.scope,
        error_message: rule.error_message,
        model_whitelist: whitelist.length ? whitelist : undefined,
        fallback_action: fallback,
        fallback_error_message: fallback === 'block' ? rule.fallback_error_message : undefined,
      }
    }),
  }
}

export function useGatewayResources() {
  const imageGroups = ref<AdminGroup[]>([])
  const performanceSettings = ref<InstanceType<typeof AccountPerformanceSettings>>()
  let batch: Promise<boolean> | undefined

  const resources = useSettingsResources(() => !!batch)
  const { source, dirty: anyDirty } = resources
  const { resource: requestFailover, validation, pending: pendingFailover } = useRequestFailover(resources)
  const { settings, accounts } = adminAPI
  // Declaration order is the write order. The displayed order is independent.
  const sources = {
    requestFailover,
    headerTimeout: source('openaiResponseHeaderTimeout', {
      enabled: false, seconds: 20, image_group_ids: [], image_seconds: 180,
    }, async () => {
      const [timeout, groups] = await Promise.all([
        settings.getOpenAIResponseHeaderTimeoutSettings(), adminAPI.groups.getAll(),
      ])
      imageGroups.value = groups
      return timeout
    }, settings.updateOpenAIResponseHeaderTimeoutSettings),
    ingress: source('openaiWebSocketIngress', { mode: 'auto' },
      async () => ingressDraft(await settings.getOpenAIWebSocketIngressSettings()),
      async ({ mode }) => ingressDraft(await settings.updateOpenAIWebSocketIngressSettings({ mode })),
      undefined, (submitted, result) => result.mode === submitted.mode),
    overload: source('overloadCooldown', { enabled: true, cooldown_minutes: 10 },
      settings.getOverloadCooldownSettings, settings.updateOverloadCooldownSettings),
    rateLimit429: source('rateLimit429Cooldown', { enabled: true, cooldown_seconds: 5 },
      settings.getRateLimit429CooldownSettings, settings.updateRateLimit429CooldownSettings),
    streamTimeout: source('streamTimeout', {
      enabled: true, action: 'temp_unsched', temp_unsched_minutes: 5,
      threshold_count: 3, threshold_window_minutes: 10,
    }, settings.getStreamTimeoutSettings, settings.updateStreamTimeoutSettings),
    rectifier: source('rectifier', {
      enabled: true, thinking_signature_enabled: true, thinking_budget_enabled: true,
      apikey_signature_enabled: true, apikey_signature_patterns: [],
    }, settings.getRectifierSettings, settings.updateRectifierSettings, form => ({
      ...form, apikey_signature_patterns: nonEmpty(form.apikey_signature_patterns),
    })),
    betaPolicy: source('betaPolicy', { rules: [] },
      async () => betaDraft(await settings.getBetaPolicySettings()),
      async payload => betaDraft(await settings.updateBetaPolicySettings(payload)), betaPayload),
    upstreamBillingProbe: source('upstreamBillingProbe', { enabled: true, interval_minutes: 30 },
      accounts.getUpstreamBillingProbeSettings, accounts.updateUpstreamBillingProbeSettings),
    ollamaCloudUsage: source('ollamaCloudUsage', { enabled: false, interval_minutes: 60, debounce_minutes: 1 },
      accounts.getOllamaCloudUsageSettings, accounts.updateOllamaCloudUsageSettings),
    opencodeGoUsage: source('opencodeGoUsage', { enabled: false, interval_minutes: 15, debounce_minutes: 1 },
      accounts.getOpenCodeGoUsageSettings, accounts.updateOpenCodeGoUsageSettings),
  }
  const ordered = Object.values(sources)
  onMounted(() => { for (const item of ordered) void item.load() })

  const dirty = computed(() => anyDirty.value || !!performanceSettings.value?.dirty)
  function discard() {
    for (const item of ordered) item.discard()
    performanceSettings.value?.discard()
  }

  // The page can interleave its own web search editor at the original boundary.
  async function commit(beforePerformance?: () => Promise<boolean>) {
    if (validation.value) return false
    for (const item of ordered) {
      if ((item.dirty || item.saving) && !(await item.save())) return false
    }
    if (beforePerformance && !(await beforePerformance())) return false
    if (performanceSettings.value?.dirty) await performanceSettings.value.save()
    return !dirty.value
  }

  function save(beforePerformance?: () => Promise<boolean>) {
    batch ??= commit(beforePerformance).finally(() => { batch = undefined })
    return batch
  }

  return { sources, imageGroups, performanceSettings, pendingFailover, validation, dirty, save, discard }
}

export type GatewaySources = ReturnType<typeof useGatewayResources>['sources']
