import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GatewayResources from '../GatewayResources.vue'

enableAutoUnmount(afterEach)
const { settings, accounts, getAll, showError } = vi.hoisted(() => ({
  settings: {
    getOpenAIWebSocketIngressSettings: vi.fn(), updateOpenAIWebSocketIngressSettings: vi.fn(),
    getOpenAIResponseHeaderTimeoutSettings: vi.fn(), updateOpenAIResponseHeaderTimeoutSettings: vi.fn(),
    getOverloadCooldownSettings: vi.fn(), updateOverloadCooldownSettings: vi.fn(),
    getRateLimit429CooldownSettings: vi.fn(), updateRateLimit429CooldownSettings: vi.fn(),
    getRequestFailoverSettings: vi.fn(), updateRequestFailoverSettings: vi.fn(),
    getStreamTimeoutSettings: vi.fn(), updateStreamTimeoutSettings: vi.fn(),
    getRectifierSettings: vi.fn(), updateRectifierSettings: vi.fn(),
    getBetaPolicySettings: vi.fn(), updateBetaPolicySettings: vi.fn(),
    getAccountPerformanceSettings: vi.fn(), updateAccountPerformanceSettings: vi.fn(),
  },
  accounts: {
    getUpstreamBillingProbeSettings: vi.fn(), updateUpstreamBillingProbeSettings: vi.fn(),
    getOllamaCloudUsageSettings: vi.fn(), updateOllamaCloudUsageSettings: vi.fn(),
    getOpenCodeGoUsageSettings: vi.fn(), updateOpenCodeGoUsageSettings: vi.fn(),
  },
  getAll: vi.fn(), showError: vi.fn(),
}))
vi.mock('@/api', () => ({ adminAPI: { settings, accounts, groups: { getAll } } }))
vi.mock('@/stores', () => ({
  useAuthStore: () => ({ user: { id: 41 } }),
  useAppStore: () => ({ showSuccess: vi.fn(), showError }),
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({}) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

beforeEach(() => {
  vi.resetAllMocks()
  for (const [name, method] of Object.entries({ ...accounts, ...settings })) {
    if (name.startsWith('update')) method.mockImplementation(async value => value)
  }
  getAll.mockResolvedValue([{ id: 5, name: 'Images', platform: 'openai' }])
  settings.getOpenAIWebSocketIngressSettings.mockResolvedValue({ mode: 'auto', enabled: true })
  settings.getOpenAIResponseHeaderTimeoutSettings.mockResolvedValue({ enabled: false, seconds: 20 })
  settings.getOverloadCooldownSettings.mockResolvedValue({ enabled: true, cooldown_minutes: 10 })
  settings.getRateLimit429CooldownSettings.mockResolvedValue({ enabled: true, cooldown_seconds: 5 })
  settings.getRequestFailoverSettings.mockRejectedValue({ status: 404 })
  settings.getStreamTimeoutSettings.mockResolvedValue({
    enabled: true, action: 'temp_unsched', temp_unsched_minutes: 5, threshold_count: 3, threshold_window_minutes: 10,
  })
  settings.getRectifierSettings.mockResolvedValue({
    enabled: true, thinking_signature_enabled: true, thinking_budget_enabled: true,
    apikey_signature_enabled: true, apikey_signature_patterns: null,
  })
  settings.getBetaPolicySettings.mockResolvedValue({ rules: [
    { beta_token: 'context-1m-2025-08-07', action: 'block', scope: 'all' },
  ] })
  settings.getAccountPerformanceSettings.mockResolvedValue({ window_minutes: 60 })
  accounts.getUpstreamBillingProbeSettings.mockResolvedValue({ enabled: true, interval_minutes: 45 })
  accounts.getOllamaCloudUsageSettings.mockResolvedValue({ enabled: false, interval_minutes: 60, debounce_minutes: 1 })
  accounts.getOpenCodeGoUsageSettings.mockResolvedValue({ enabled: false, interval_minutes: 15, debounce_minutes: 1 })
})

// Exercise the same public ref and outer form that the settings tab uses.
async function open() {
  const editor = ref<InstanceType<typeof GatewayResources>>()
  const wrapper = mount(defineComponent({
    setup: () => () => h('form', [h(GatewayResources, { ref: editor })]),
  }), { global: { stubs: { NewFeatureBadge: true, GroupBadge: true, Icon: true } } })
  await flushPromises()
  const byId = (id: string) => wrapper.get(`[data-testid="${id}"]`)
  const input = (id: string) => wrapper.get<HTMLInputElement>(`#${id}`)
  return { wrapper, editor: editor.value!, byId, input }
}

describe('GatewayResources', () => {
  it('saves only changed failover fields, including zero, and rechecks an uncertain write before retrying', async () => {
    const initial = { enabled: true, first_output_seconds: 45, high_effort_first_output_seconds: 180, max_timeout_switches: 3 }
    let saved = { ...initial }
    settings.getRequestFailoverSettings.mockImplementation(async () => ({ ...saved }))
    settings.updateRequestFailoverSettings.mockImplementation(async patch => {
      saved = { ...saved, ...patch }
      throw new Error('lost reply')
    })
    const { editor, input, byId } = await open()
    await input('request-failover-switches').setValue('0')
    saved.first_output_seconds = 60
    await editor.save()
    expect(settings.updateRequestFailoverSettings).toHaveBeenCalledWith({ max_timeout_switches: 0 })
    expect(editor.dirty).toBe(true)
    await editor.save()
    expect(settings.updateRequestFailoverSettings).toHaveBeenCalledOnce()
    expect(editor.dirty).toBe(false)
    expect(input('request-failover-standard').element.value).toBe('60')
    await byId('request-failover-enabled').trigger('click')
    settings.updateRequestFailoverSettings.mockImplementation(async patch => (saved = { ...saved, ...patch }))
    await editor.save()
    expect(settings.updateRequestFailoverSettings).toHaveBeenLastCalledWith({ enabled: false })
    expect(editor.dirty).toBe(false)
  })

  it('keeps edited waits visible and saves them when disabling failover', async () => {
    let current = { enabled: true, first_output_seconds: 45, high_effort_first_output_seconds: 180, max_timeout_switches: 1 }
    settings.getRequestFailoverSettings.mockImplementation(async () => current)
    settings.updateRequestFailoverSettings.mockImplementation(async patch => (current = { ...current, ...patch }))
    const { editor, input, byId } = await open()
    await input('request-failover-standard').setValue(75)
    await byId('request-failover-enabled').trigger('click')
    expect(input('request-failover-standard').element.value).toBe('75')
    expect(await editor.save()).toBe(true)
    expect(settings.updateRequestFailoverSettings).toHaveBeenCalledWith({ enabled: false, first_output_seconds: 75 })
  })

  it('requires a read after a lost confirmation, including after discarding local edits', async () => {
    const initial = { enabled: false, first_output_seconds: 45, high_effort_first_output_seconds: 180, max_timeout_switches: 1 }
    settings.getRequestFailoverSettings.mockResolvedValueOnce(initial).mockResolvedValueOnce(initial)
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ...initial, enabled: true })
    const { editor, byId } = await open()
    const toggle = byId('request-failover-enabled')
    await toggle.trigger('click')
    expect(await editor.save()).toBe(false)
    expect(toggle.element.matches(':disabled')).toBe(true)
    editor.discard()
    await byId('request-failover-check').trigger('click')
    await flushPromises()
    expect(toggle.attributes('aria-checked')).toBe('true')
    expect(toggle.element.matches(':disabled')).toBe(false)
    expect(settings.updateRequestFailoverSettings).toHaveBeenCalledOnce()
    expect(editor.dirty).toBe(false)
  })

  it('uses the observed values for discard after only part of a patch takes effect', async () => {
    const initial = { enabled: true, first_output_seconds: 45, high_effort_first_output_seconds: 180, max_timeout_switches: 2 }
    settings.getRequestFailoverSettings.mockResolvedValueOnce(initial).mockResolvedValueOnce(initial)
      .mockResolvedValue({ ...initial, max_timeout_switches: 0 })
    const { editor, input } = await open()
    await input('request-failover-standard').setValue(60)
    await input('request-failover-switches').setValue(0)
    expect(await editor.save()).toBe(false)
    expect(input('request-failover-standard').element.value).toBe('60')
    editor.discard()
    await flushPromises()
    expect(input('request-failover-standard').element.value).toBe('45')
    expect(input('request-failover-switches').element.value).toBe('0')
  })

  it('locks incomplete failover data and validates both waits before saving any gateway changes', async () => {
    const initial = { enabled: false, first_output_seconds: 45, high_effort_first_output_seconds: 90, max_timeout_switches: 1 }
    settings.getRequestFailoverSettings.mockResolvedValueOnce({ enabled: true }).mockResolvedValue(initial)
    const { editor, byId, wrapper, input } = await open()
    expect(wrapper.find('[data-testid=request-failover-enabled]').exists()).toBe(false)
    await byId('request-failover-retry').trigger('click')
    await flushPromises()
    await byId('request-failover-enabled').trigger('click')
    await input('overload-cooldown-minutes').setValue(30)
    for (const [field, value, issue] of [['standard', '91', 'order'], ['standard', '4', 'timeRange'], ['extended', '1801', 'timeRange'], ['switches', '1.5', 'switchRange']]) {
      const inputField = input(`request-failover-${field}`)
      const original = inputField.element.value
      await inputField.setValue(value)
      expect(editor.validation).toBe(`admin.settings.requestFailover.${issue}`)
      expect(await editor.save()).toBe(false)
      await inputField.setValue(original)
    }
    expect(settings.updateRequestFailoverSettings).not.toHaveBeenCalled()
    expect(settings.updateOverloadCooldownSettings).not.toHaveBeenCalled()
    editor.discard()
    expect(editor.dirty).toBe(false)
  })

  it('keeps a concurrent failover edit intact on conflict or mismatched readback', async () => {
    const initial = { enabled: true, first_output_seconds: 45, high_effort_first_output_seconds: 180, max_timeout_switches: 2 }
    settings.getRequestFailoverSettings.mockResolvedValueOnce(initial).mockResolvedValueOnce({ ...initial, first_output_seconds: 50 }).mockResolvedValue(initial)
    const { editor, input } = await open()
    await input('request-failover-standard').setValue(60)
    expect(await editor.save()).toBe(false)
    expect(settings.updateRequestFailoverSettings).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('admin.settings.requestFailover.conflict')
    expect(await editor.save()).toBe(false)
    expect(showError).toHaveBeenCalledWith('admin.settings.requestFailover.mismatch')
    expect(input('request-failover-standard').element.value).toBe('60')
    expect(editor.dirty).toBe(true)
  })

  it('loads once, keeps failed sources read-only and retries only their own requests', async () => {
    settings.getRateLimit429CooldownSettings.mockRejectedValueOnce(new Error('busy'))
    getAll.mockRejectedValueOnce(new Error('groups unavailable'))
    const { wrapper, editor, input } = await open()
    expect(wrapper.findAll('h2[id^="settings-section-"]')).toHaveLength(11)
    expect(wrapper.get('#settings-section-rate-limit429cooldown').element.closest('fieldset')?.disabled).toBe(true)
    expect(wrapper.find('[data-testid="openai-header-timeout-save"]').exists()).toBe(false)
    expect(editor.dirty).toBe(false)
    await input('overload-cooldown-minutes').setValue(30)
    await editor.save()
    expect(settings.updateOverloadCooldownSettings).toHaveBeenCalledWith({ enabled: true, cooldown_minutes: 30 })
    expect(settings.updateRateLimit429CooldownSettings).not.toHaveBeenCalled()
    expect(settings.updateOpenAIResponseHeaderTimeoutSettings).not.toHaveBeenCalled()
    for (const button of wrapper.findAll('[role="alert"] button')) await button.trigger('click')
    await flushPromises()
    expect(input('rate-limit429-cooldown-seconds').element.value).toBe('5')
    expect(wrapper.find('[data-testid="openai-header-timeout-save"]').exists()).toBe(true)
    expect(settings.getRateLimit429CooldownSettings).toHaveBeenCalledTimes(2)
    expect(getAll).toHaveBeenCalledTimes(2)
    expect(settings.getStreamTimeoutSettings).toHaveBeenCalledTimes(1)
    expect(editor.dirty).toBe(false)
  })

  it('keeps failed ingress reads locked, retries old boolean settings and reconciles a mismatched readback', async () => {
    settings.getOpenAIWebSocketIngressSettings.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ enabled: false })
    const { editor, byId, wrapper } = await open()
    expect(wrapper.find('[data-testid="openai-ws-ingress-save"]').exists()).toBe(false)
    await byId('openai-ws-ingress-retry').trigger('click')
    await flushPromises()
    expect(byId('openai-ws-ingress-mode-disabled').attributes('aria-checked')).toBe('true')
    await byId('openai-ws-ingress-mode-enabled').trigger('click')
    settings.updateOpenAIWebSocketIngressSettings.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ mode: 'auto' })
    await editor.save()
    expect(editor.dirty).toBe(true)
    expect(byId('openai-ws-ingress-mode-enabled').attributes('aria-checked')).toBe('true')
    await editor.save()
    expect(settings.updateOpenAIWebSocketIngressSettings).toHaveBeenLastCalledWith({ mode: 'enabled' })
    expect(byId('openai-ws-ingress-mode-auto').attributes('aria-checked')).toBe('true')
    expect(byId('openai-ws-ingress-settings').text()).toContain('admin.settings.openaiWebSocketIngress.mismatch')
    expect(editor.dirty).toBe(false)
    expect(settings.getOpenAIResponseHeaderTimeoutSettings).toHaveBeenCalledOnce()
  })

  it('acknowledges in order, stops on a failure and retries only unsaved changes', async () => {
    const { editor, input, byId } = await open()
    await byId('openai-header-timeout-enabled').trigger('click')
    await input('rate-limit429-cooldown-seconds').setValue(17)
    await byId('ollama-cloud-usage-global-enabled').trigger('click')
    await byId('opencode-go-usage-global-enabled').trigger('click')
    await input('account-performance-window').setValue(90)
    accounts.updateOllamaCloudUsageSettings.mockRejectedValueOnce(new Error('try again'))
    await Promise.all([editor.save(), editor.save()])
    expect(showError).toHaveBeenCalledWith('try again')
    expect(editor.dirty).toBe(true)
    expect(accounts.updateOpenCodeGoUsageSettings).not.toHaveBeenCalled()
    expect(settings.updateAccountPerformanceSettings).not.toHaveBeenCalled()
    const search = vi.fn().mockResolvedValue(true)
    await editor.save(search)
    expect(settings.updateRateLimit429CooldownSettings).toHaveBeenCalledTimes(1)
    expect(accounts.updateOllamaCloudUsageSettings).toHaveBeenCalledTimes(2)
    const order = [
      settings.updateOpenAIResponseHeaderTimeoutSettings, settings.updateRateLimit429CooldownSettings,
      accounts.updateOllamaCloudUsageSettings, accounts.updateOpenCodeGoUsageSettings,
      search, settings.updateAccountPerformanceSettings,
    ].flatMap(method => method.mock.invocationCallOrder)
    expect(order).toHaveLength(7)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(editor.dirty).toBe(false)
  })

  it('saves only the header settings, restores missing image fields and accepts partial server readback', async () => {
    const { editor, byId, input } = await open()
    await byId('openai-header-timeout-save').trigger('click')
    await flushPromises()
    expect(settings.updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenCalledWith({
      enabled: false, seconds: 20, image_group_ids: [], image_seconds: 180,
    })
    await input('account-performance-window').setValue(90)
    await byId('openai-header-timeout-enabled').trigger('click')
    await byId('openai-image-header-timeout-groups').get('input').setValue(true)
    await byId('openai-image-header-timeout-seconds').setValue(240)
    settings.updateOpenAIResponseHeaderTimeoutSettings.mockResolvedValueOnce({ enabled: true, seconds: 61 })
    await byId('openai-header-timeout-save').trigger('click')
    await flushPromises()
    expect(editor.dirty).toBe(true)
    expect(settings.updateAccountPerformanceSettings).not.toHaveBeenCalled()
    editor.discard()
    await flushPromises()
    expect(input('openai-header-timeout-seconds').element.value).toBe('61')
    expect(input('openai-image-header-timeout-seconds').element.value).toBe('240')
    expect(input('account-performance-window').element.value).toBe('60')
    expect(editor.dirty).toBe(false)
  })

  it('joins an in-flight single save and stops the batch at a failed parent step', async () => {
    let finish!: () => void
    settings.updateOpenAIResponseHeaderTimeoutSettings.mockImplementationOnce(payload =>
      new Promise(resolve => { finish = () => resolve(payload) }))
    const { editor, byId, input } = await open()
    await byId('openai-header-timeout-enabled').trigger('click')
    await byId('openai-header-timeout-save').trigger('click')
    await input('account-performance-window').setValue(120)
    const search = vi.fn().mockResolvedValue(false)
    const batch = editor.save(search)
    expect(search).not.toHaveBeenCalled()
    expect(settings.updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenCalledTimes(1)
    finish()
    await batch
    expect(search).toHaveBeenCalledOnce()
    expect(settings.updateAccountPerformanceSettings).not.toHaveBeenCalled()
    expect(editor.dirty).toBe(true)
    await editor.save()
    expect(settings.updateAccountPerformanceSettings).toHaveBeenCalledWith({ window_minutes: 120 })
    expect(editor.dirty).toBe(false)
  })

  it.each([
    ['upstream-billing-probe', 'interval', accounts.updateUpstreamBillingProbeSettings],
    ['ollama-cloud-usage-global', 'interval', accounts.updateOllamaCloudUsageSettings],
    ['ollama-cloud-usage-global', 'debounce', accounts.updateOllamaCloudUsageSettings],
    ['opencode-go-usage-global', 'interval', accounts.updateOpenCodeGoUsageSettings],
    ['opencode-go-usage-global', 'debounce', accounts.updateOpenCodeGoUsageSettings],
  ] as const)('saves only %s on %s Enter and retains newer edits', async (prefix, field, update) => {
    let finish!: () => void
    update.mockImplementationOnce(payload => new Promise(resolve => { finish = () => resolve(payload) }))
    const { editor, input, byId } = await open()
    await input('rate-limit429-cooldown-seconds').setValue(30)
    if (prefix.endsWith('global')) await byId(`${prefix}-enabled`).trigger('click')
    const target = byId(`${prefix}-${field}`)
    const value = field === 'interval' ? 80 : 3
    await target.setValue(value)
    await target.trigger('keydown.enter')
    await target.trigger('keydown.enter')
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, [`${field}_minutes`]: value }))
    expect(settings.updateRateLimit429CooldownSettings).not.toHaveBeenCalled()
    await target.setValue(value + 1)
    finish()
    await flushPromises()
    expect((target.element as HTMLInputElement).value).toBe(String(value + 1))
    editor.discard()
    await flushPromises()
    expect((target.element as HTMLInputElement).value).toBe(String(value))
    expect(input('rate-limit429-cooldown-seconds').element.value).toBe('5')
    expect(editor.dirty).toBe(false)
  })

  it('cleans patterns and drops obsolete fallback fields without mutating a failed draft', async () => {
    const { wrapper, editor } = await open()
    const button = (key: string) => wrapper.findAll('button').find(node => node.text() === key)!
    await button('admin.settings.rectifier.addPattern').trigger('click')
    await wrapper.get('input[placeholder="admin.settings.rectifier.apikeyPatternPlaceholder"]').setValue('signature')
    await button('admin.settings.rectifier.addPattern').trigger('click')
    await button('admin.settings.betaPolicy.presetOpusOnly').trigger('click')
    await button('claude-opus-4-6').trigger('click')
    await button('admin.settings.betaPolicy.addModelPattern').trigger('click')
    const patterns = () => wrapper.findAll('input[placeholder="admin.settings.betaPolicy.modelPatternPlaceholder"]')
    expect(patterns()).toHaveLength(2)
    settings.updateBetaPolicySettings.mockRejectedValueOnce(new Error('busy'))
    await editor.save()
    expect(settings.updateRectifierSettings).toHaveBeenCalledWith(expect.objectContaining({ apikey_signature_patterns: ['signature'] }))
    expect(settings.updateBetaPolicySettings).toHaveBeenCalledWith({ rules: [{
      beta_token: 'context-1m-2025-08-07', scope: 'all', action: 'pass', allow_account_ids: [], allow_group_ids: [],
      model_whitelist: ['claude-opus-4-6'], fallback_action: 'filter',
    }] })
    expect(patterns()).toHaveLength(2)
    await patterns()[0].setValue('  ')
    await editor.save()
    expect(settings.updateBetaPolicySettings).toHaveBeenLastCalledWith({ rules: [
      { beta_token: 'context-1m-2025-08-07', scope: 'all', action: 'pass', allow_account_ids: [], allow_group_ids: [] },
    ] })
    expect(editor.dirty).toBe(false)
  })
})
