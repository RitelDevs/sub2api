import { getAutoConfig } from '@/api/admin/autoConfig'
import { defaultExcelBPSDefaults } from '@/utils/excelBPSDefaults'
vi.mock('@/api/admin/autoConfig', () => ({ getAutoConfig: vi.fn() }))
beforeEach(() => { vi.mocked(getAutoConfig).mockResolvedValue({ excel_bps: defaultExcelBPSDefaults() } as Awaited<ReturnType<typeof getAutoConfig>>) })
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import BulkEditAccountModal from '../BulkEditAccountModal.vue'
import ModelWhitelistSelector from '../ModelWhitelistSelector.vue'
import { adminAPI } from '@/api/admin'

const { showError, showSuccess, translate, authIsSimpleMode } = vi.hoisted(() => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  translate: vi.fn((key: string) => key),
  authIsSimpleMode: { value: true }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError,
    showSuccess,
    showInfo: vi.fn()
  })
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    get isSimpleMode() {
      return authIsSimpleMode.value
    }
  })
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    accounts: {
      getManagementCapabilities: vi.fn().mockResolvedValue({ web_search_enabled: false, account_quota_notify_enabled: false }),
      bulkUpdate: vi.fn(),
      checkMixedChannelRisk: vi.fn()
    }
  }
}))

vi.mock('@/api/admin/accounts', () => ({
  getAntigravityDefaultModelMapping: vi.fn()
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: translate
    })
  }
})

function mountModal(extraProps: Record<string, unknown> = {}) {
  return mount(BulkEditAccountModal, {
    props: {
      show: true,
      accountIds: [1, 2],
      selectedPlatforms: ['antigravity'],
      selectedTypes: ['apikey'],
      proxies: [],
      groups: [],
      ...extraProps
    } as any,
    global: {
      stubs: {
        BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
        ConfirmDialog: true,
        Select: {
          props: ['modelValue', 'options'],
          emits: ['update:modelValue'],
          template: `
            <select
              v-bind="$attrs"
              :value="modelValue"
              @change="$emit('update:modelValue', $event.target.value)"
            >
              <option v-for="option in options" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          `
        },
        ProxySelector: true,
        GroupSelector: true,
        NewFeatureBadge: true,
        Icon: true
      }
    }
  })
}

async function save(wrapper: ReturnType<typeof mountModal>) {
  await wrapper.get('#bulk-edit-account-form').trigger('submit.prevent')
  await flushPromises()
}

const openaiOAuth = { selectedPlatforms: ['openai'], selectedTypes: ['oauth'] }
const openaiAPIKey = { selectedPlatforms: ['openai'], selectedTypes: ['apikey'] }

describe('BulkEditAccountModal', () => {
  it('keeps unselected batch switches disabled to keyboard activation', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['oauth'] })
    const toggle = wrapper.get<HTMLButtonElement>('#bulk-edit-openai-passthrough-toggle')
    expect(toggle.element.disabled).toBe(true)
    expect(toggle.attributes('role')).toBe('switch')
    expect(toggle.attributes('aria-labelledby')).toBe('bulk-edit-openai-passthrough-label')
    expect(toggle.attributes('aria-checked')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-checked')).toBe('false')
    await wrapper.get('#bulk-edit-openai-passthrough-enabled').setValue(true)
    expect(toggle.element.disabled).toBe(false)
    await toggle.trigger('click')
    expect(toggle.attributes('aria-checked')).toBe('true')
    wrapper.unmount()
  })
  it.each<[string, string[], string, boolean]>([
    ['openai', ['apikey'], '[data-testid="enable-model-aliases"]', false],
    ['grok,anthropic', ['apikey'], '[data-testid="grok-base-url-preset"]', false],
    ...['kimi', 'zhipu', 'deepseek', 'minimax'].flatMap((platform): [string, string[], string, boolean][] => [
      [platform, ['apikey'], '#bulk-edit-header-override-enabled', true],
      [platform, ['oauth'], '#bulk-edit-header-override-enabled', false]
    ]),
    ['openai', ['oauth', 'setup-token'], '#bulk-edit-openai-flatten-namespaces-enabled', false],
    ['openai', ['apikey'], '#bulk-edit-openai-ws-mode-enabled', false],
    ['openai', ['oauth'], '#bulk-edit-openai-long-context-billing-enabled', true],
    ['openai', ['setup-token'], '#bulk-edit-openai-long-context-billing-enabled', true],
    ['openai', ['apikey'], '#bulk-edit-openai-long-context-billing-enabled', true],
    ['openai', ['oauth', 'setup-token', 'apikey'], '#bulk-edit-openai-long-context-billing-enabled', true],
    ['openai,anthropic', ['apikey'], '#bulk-edit-openai-long-context-billing-enabled', false],
    ['openai,anthropic', ['apikey'], '#bulk-edit-openai-endpoint-capabilities-enabled', false],
    ['openai,anthropic', ['apikey'], '#bulk-edit-openai-responses-mode-enabled', false],
    ['openai,anthropic', ['apikey'], '[data-testid="bulk-apply-azure-headers"]', false],
    ['openai', ['oauth', 'apikey'], '#bulk-edit-codex-video-read-bridge-enabled', false],
    ['openai', ['apikey'], '#bulk-edit-openai-endpoint-capabilities-enabled', true],
    ['openai', ['apikey'], '#bulk-edit-openai-responses-mode-enabled', true],
    ['openai', ['oauth'], '#bulk-edit-openai-endpoint-capabilities-enabled', false],
    ['openai', ['oauth'], '#bulk-edit-openai-responses-mode-enabled', false],
    ['openai', ['oauth'], '#bulk-edit-upstream-billing-auto-probe-enabled', false]
  ])('%s %j targets: offers %s = %s', (platforms, selectedTypes, selector, offered) => {
    const wrapper = mountModal({ selectedPlatforms: platforms.split(','), selectedTypes })
    expect(wrapper.find(selector).exists()).toBe(offered)
  })

  const enable = (field: string, value: unknown = true): [string, unknown] => [`#bulk-edit-${field}-enabled`, value]
  const click = (field: string): [string] => [`#bulk-edit-${field}-toggle`]
  const pick = (testid: string, value: string): [string, string] => [`[data-testid="${testid}"]`, value]
  const grokOAuth = { selectedPlatforms: ['grok'], selectedTypes: ['oauth'] }
  const baseURL = (url: string): [string, unknown][] => [enable('base-url'), ['#bulk-edit-base-url', url]]

  // Each step sets the value on the control, or clicks it when there is no value.
  it.each<[string, Record<string, unknown>, ([string] | [string, unknown])[], Record<string, unknown>]>([
    ['repairs OAuth alias scope without replacing mappings or enabling BPS', openaiOAuth,
      [['[data-testid="enable-model-aliases"]', true]], { credentials: { model_mapping_mode: 'aliases' } }],
    ['全部目标为 Grok OAuth 时，官方主机 base_url 作为手动端点切换正常提交', grokOAuth,
      baseURL('https://api.x.ai/v1'), { credentials: { base_url: 'https://api.x.ai/v1' } }],
    ['全部目标为 Grok OAuth 时，第三方 base_url 正常提交', grokOAuth,
      baseURL('https://relay.example.com/v1'), { credentials: { base_url: 'https://relay.example.com/v1' } }],
    ['混合类型选择（含 apikey）时官方主机 base_url 不拦截', { selectedPlatforms: ['grok'], selectedTypes: ['apikey', 'oauth'] },
      baseURL('https://api.x.ai/v1'), { credentials: { base_url: 'https://api.x.ai/v1' } }],
    ['OpenAI OAuth 仅开启自动透传时保留原有模型筛选设置', openaiOAuth,
      [enable('openai-passthrough'), click('openai-passthrough')], { extra: { openai_passthrough: true } }],
    ['OpenAI API Key 仅开启自动透传时保留原有模型筛选设置', openaiAPIKey,
      [enable('openai-passthrough'), click('openai-passthrough')], { extra: { openai_passthrough: true } }],
    ['OpenAI OAuth 仅关闭自动透传时保留原有模型筛选设置', openaiOAuth,
      [enable('openai-passthrough')], { extra: { openai_passthrough: false, openai_oauth_passthrough: false } }],
    ['OpenAI API Key 仅关闭自动透传时保留原有模型筛选设置', openaiAPIKey,
      [enable('openai-passthrough')], { extra: { openai_passthrough: false, openai_oauth_passthrough: false } }],
    ['OpenAI OAuth 批量编辑可开启 namespace 摊平兼容开关', openaiOAuth,
      [enable('openai-flatten-namespaces'), click('openai-flatten-namespaces')], { extra: { openai_responses_flatten_namespaces: true } }],
    ['OpenAI OAuth 批量编辑应提交 OAuth 专属 WS mode 字段（含 http_bridge）', openaiOAuth,
      [enable('openai-ws-mode'), pick('bulk-edit-openai-ws-mode-select', 'http_bridge')],
      { extra: { openai_oauth_responses_websockets_v2_mode: 'http_bridge', openai_oauth_responses_websockets_v2_enabled: true } }],
    ['OpenAI API Key 批量编辑应提交 API Key 专属 WS mode 字段', openaiAPIKey,
      [enable('openai-apikey-ws-mode'), pick('bulk-edit-openai-apikey-ws-mode-select', 'ctx_pool')],
      { extra: { openai_apikey_responses_websockets_v2_mode: 'ctx_pool', openai_apikey_responses_websockets_v2_enabled: true } }],
    ['OpenAI OAuth 批量编辑应提交 codex_cli_only 字段', openaiOAuth,
      [enable('openai-codex-cli-only'), click('openai-codex-cli-only')], { extra: { codex_cli_only: true } }],
    ['OpenAI OAuth 批量编辑应提交 codex_cli_only_allow_app_server 字段（需同时开启父开关）', openaiOAuth,
      [enable('openai-codex-cli-only'), click('openai-codex-cli-only'), enable('openai-codex-app-server'), click('openai-codex-app-server')],
      { extra: { codex_cli_only: true, codex_cli_only_allow_app_server: true } }],
    // 下拉框默认就是 off，只勾选「编辑该项」即提交；空 extra 会被后端拒绝（issue #6327）。
    ['OpenAI OAuth 批量编辑选择「关闭」时应显式提交 codex_fingerprint_mode=off', openaiOAuth,
      [enable('openai-codex-fingerprint-mode')], { extra: { codex_fingerprint_mode: 'off' } }],
    ['OpenAI OAuth 批量编辑显式 opt-in 模式仍原样提交', openaiOAuth,
      [enable('openai-codex-fingerprint-mode'), pick('bulk-codex-fingerprint-mode-select', 'session')],
      { extra: { codex_fingerprint_mode: 'session' } }],
    ['长上下文设置独立启用并提交 true', openaiOAuth,
      [enable('openai-long-context-billing'), ['[data-testid="bulk-edit-openai-long-context-billing-toggle"]']],
      { extra: { openai_long_context_billing_enabled: true } }],
    ['长上下文设置独立启用并提交 false', { selectedPlatforms: ['openai'], selectedTypes: ['setup-token'] },
      [enable('openai-long-context-billing')], { extra: { openai_long_context_billing_enabled: false } }],
    ['端点能力默认值提交 null，表示恢复两个默认端点', openaiAPIKey,
      [enable('openai-endpoint-capabilities')], { credentials: { openai_capabilities: null } }],
    ['Responses 路由独立启用，auto 提交 null', openaiAPIKey,
      [enable('openai-responses-mode')], { extra: { openai_responses_mode: null } }],
    ['按入站协议转发不改 Azure 响应头', openaiAPIKey,
      [enable('openai-responses-mode'), pick('bulk-edit-openai-responses-mode-select', 'follow_inbound')],
      { extra: { openai_responses_mode: 'follow_inbound' } }],
    ['开启 Azure 响应头不改路由', openaiAPIKey,
      [['[data-testid="bulk-apply-azure-headers"]', true], ['[data-testid="openai-azure-response-headers"]']],
      { extra: { openai_azure_response_headers: true } }],
    ['批量关闭 Azure 响应头显式提交 false', openaiAPIKey,
      [['[data-testid="bulk-apply-azure-headers"]', true]], { extra: { openai_azure_response_headers: false } }],
    ['Responses 路由强制模式提交明确值', openaiAPIKey,
      [enable('openai-responses-mode'), pick('bulk-edit-openai-responses-mode-select', 'force_responses')],
      { extra: { openai_responses_mode: 'force_responses' } }],
    ['OpenAI API Key 批量编辑可统一开启上游倍率自动探测', openaiAPIKey,
      [enable('upstream-billing-auto-probe')], { upstream_billing_probe_enabled: true }],
    // 探测已放宽到全部 API-key 平台，混合平台选择只要求类型全为 apikey。
    ['非 OpenAI 平台的 API Key 批量编辑同样可开启上游倍率自动探测', { selectedPlatforms: ['grok', 'anthropic'], selectedTypes: ['apikey'] },
      [enable('upstream-billing-auto-probe')], { upstream_billing_probe_enabled: true }],
    ['OpenAI API Key 批量编辑可统一关闭上游倍率自动探测', openaiAPIKey,
      [enable('upstream-billing-auto-probe'), pick('bulk-edit-upstream-billing-auto-probe-select', 'disabled')],
      { upstream_billing_probe_enabled: false }]
  ])('%s', async (_title, props, steps, expected) => {
    const wrapper = mountModal(props)
    for (const [selector, value] of steps) {
      if (value === undefined) await wrapper.get(selector).trigger('click')
      else await wrapper.get(selector).setValue(value)
    }
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], expected)
  })

  it('applies only the independent cost multiplier when selected', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['oauth'] })
    expect(wrapper.get<HTMLInputElement>('#bulk-edit-cost-multiplier').element.value).toBe('0.1')
    expect(wrapper.get<HTMLInputElement>('#bulk-edit-cost-multiplier').element.disabled).toBe(true)
    await wrapper.get('#bulk-edit-cost-multiplier-enabled').setValue(true)
    await wrapper.get('#bulk-edit-cost-multiplier').setValue(0)
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { extra: { cost_multiplier: 0 } })
    wrapper.unmount()
  })
  it('corrects the displayed scheduling inputs even when the normalized values match their defaults', async () => {
    const wrapper = mountModal()
    await wrapper.get('#bulk-edit-concurrency-enabled').setValue(true)
    await wrapper.get('#bulk-edit-load-factor-enabled').setValue(true)
    const concurrency = wrapper.get<HTMLInputElement>('#bulk-edit-concurrency')
    const factor = wrapper.get<HTMLInputElement>('#bulk-edit-load-factor')
    await concurrency.setValue(0)
    await factor.setValue(-1)
    expect(concurrency.element.value).toBe('1')
    expect(factor.element.value).toBe('')
    expect(wrapper.get<HTMLFormElement>('#bulk-edit-account-form').element.checkValidity()).toBe(true)
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { concurrency: 1, load_factor: 0 })
    wrapper.unmount()
  })

  it('applies only checked numbers and forgets the group rate when reopening for other accounts', async () => {
    const wrapper = mountModal()
    await wrapper.get('#bulk-edit-group-rate-multiplier-enabled').setValue(true)
    await wrapper.get('#bulk-edit-group-rate-multiplier').setValue('0')
    await wrapper.get('#bulk-edit-cost-multiplier-enabled').setValue(true)
    await wrapper.get('#bulk-edit-cost-multiplier').setValue('0.125')
    await wrapper.get('#bulk-edit-load-factor-enabled').setValue(true)
    await wrapper.get('#bulk-edit-load-factor').setValue(25)
    await wrapper.get('#bulk-edit-load-factor').setValue('')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      group_rate_multiplier: 0, load_factor: 0, extra: { cost_multiplier: 0.125 }
    })
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, accountIds: [3, 4] })
    expect(wrapper.get<HTMLInputElement>('#bulk-edit-group-rate-multiplier-enabled').element.checked).toBe(false)
    expect(wrapper.get<HTMLInputElement>('#bulk-edit-group-rate-multiplier').element.value).toBe('1')
    await wrapper.get('#bulk-edit-priority-enabled').setValue(true)
    await wrapper.get('#bulk-edit-priority').setValue(4)
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([3, 4], { priority: 4 })
    wrapper.unmount()
  })

  it('keeps an unfinished invalid HTTP code from passing native form validation', async () => {
    const wrapper = mountModal()
    await wrapper.get('#bulk-edit-custom-error-codes-enabled').setValue(true)
    const code = wrapper.get<HTMLInputElement>('#bulk-edit-custom-error-code-input')
    const form = wrapper.get<HTMLFormElement>('#bulk-edit-account-form').element
    for (const value of [99, 600]) {
      await code.setValue(value)
      expect(form.checkValidity()).toBe(false)
    }
    for (const value of [100, 599]) {
      await code.setValue(value)
      expect(form.checkValidity()).toBe(true)
    }
    wrapper.unmount()
  })

  it('blocks an empty header replacement but allows an explicit clear on a mixed Grok batch', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['grok'], selectedTypes: ['oauth', 'apikey'] })
    await wrapper.get('#bulk-edit-header-override-enabled').setValue(true)
    const toggle = wrapper.get('[aria-label="admin.accounts.headerOverride.title"]')
    await toggle.trigger('click')
    expect(wrapper.find('[data-testid="header-override-variables"]').exists()).toBe(false)
    await save(wrapper)
    expect(showError).toHaveBeenCalledWith('admin.accounts.headerOverride.bulkEmptyRows')
    expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
    await toggle.trigger('click')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      credentials: { header_override_enabled: false, header_overrides: {} }
    })
    wrapper.unmount()
  })

  it('blocks an invalid cost without issuing a batch request', async () => {
    const wrapper = mountModal()
    await wrapper.get('#bulk-edit-cost-multiplier-enabled').setValue(true)
    await wrapper.get('#bulk-edit-cost-multiplier').setValue(-1)
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
    expect(showError).toHaveBeenLastCalledWith('admin.accounts.costMultiplierInvalid')
    wrapper.unmount()
  })

  beforeEach(() => {
    authIsSimpleMode.value = true
    vi.mocked(adminAPI.accounts.bulkUpdate).mockReset()
    vi.mocked(adminAPI.accounts.checkMixedChannelRisk).mockReset()
    showError.mockReset()
    showSuccess.mockReset()
    translate.mockClear()

    vi.mocked(adminAPI.accounts.bulkUpdate).mockResolvedValue({
      success: 2,
      failed: 0,
      results: []
    } as any)
    vi.mocked(adminAPI.accounts.checkMixedChannelRisk).mockResolvedValue({
      has_risk: false
    } as any)
  })

  describe('Excel / BPS bulk settings', () => {
    const oauthProps = { selectedPlatforms: ['openai'], selectedTypes: ['oauth'] }
    const defaultExtra = {
      openai_excel_bps_config_mode: 'initial',
      openai_excel_bps: true,
      openai_excel_bps_models: ['gpt-6-astra', 'gpt-5.6-sol', 'gpt-5.6-terra'],
      openai_excel_bps_mihomo: false,
      openai_excel_bps_proxy_source: 'mihomo',
      openai_excel_bps_cache_creation_as_input: false,
      openai_excel_bps_ignore_encrypted_content: false,
      openai_excel_bps_web_search: false,
      openai_excel_bps_web_search_auto: false,
      openai_excel_bps_omit_unsupported_tools: false,
      openai_excel_bps_auto_disable_on_403: false,
      openai_excel_bps_auto_recover_on_403: false,
      openai_excel_bps_403_recovery_interval_minutes: 60,
      openai_excel_bps_auto_move_on_403: false,
      openai_excel_bps_403_target_group_id: null
    }
    const submit = async (wrapper: ReturnType<typeof mountModal>) => {
      await save(wrapper)
    }
    const enableBPS = async (wrapper: ReturnType<typeof mountModal>) => {
      await wrapper.get('#bulk-edit-excel-bps-enabled').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-toggle"]').trigger('click')
    await flushPromises()
    }

    it.each([
      { selectedPlatforms: ['openai'], selectedTypes: ['apikey'] },
      { selectedPlatforms: ['openai'], selectedTypes: ['setup-token'] },
      { selectedPlatforms: ['openai'], selectedTypes: ['oauth', 'apikey'] },
      { selectedPlatforms: ['anthropic'], selectedTypes: ['oauth'] },
      { selectedPlatforms: ['openai', 'anthropic'], selectedTypes: ['oauth'] },
      { selectedPlatforms: ['openai'], selectedTypes: [] }
    ])('hides BPS for incompatible targets: %j', (props) => {
      expect(mountModal(props).find('#bulk-edit-excel-bps-enabled').exists()).toBe(false)
    })

    it('leaves existing BPS settings untouched unless the apply checkbox is selected', async () => {
      const wrapper = mountModal(oauthProps)
      expect(wrapper.get('#bulk-edit-excel-bps-body').attributes('disabled')).toBeDefined()
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      await wrapper.get('#bulk-edit-excel-bps-enabled').setValue(false)
      await wrapper.get('#bulk-edit-status-enabled').setValue(true)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { status: 'active' })
    })

    it.each(['', '0', '-1', '1.5', '10081'])('rejects invalid bulk recovery interval %s', async (value) => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-recover-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-recovery-interval"]').setValue(value)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.accounts.openai.excelBPS403RecoveryIntervalInvalid')
      wrapper.unmount()
    })

    it.each([30, 360])('saves a %i minute interval only with automatic shutdown enabled', async (minutes) => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      const recovery = '[data-testid="bulk-excel-bps-auto-recover-on-403"]'
      expect(wrapper.get<HTMLInputElement>(recovery).element.disabled).toBe(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(true)
      await wrapper.get(recovery).setValue(true)
      const interval = wrapper.get<HTMLInputElement>('[data-testid="bulk-excel-bps-recovery-interval"]')
      expect(interval.element.value).toBe('60')
      await interval.setValue(String(minutes))
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([1, 2], {
        extra: { ...defaultExtra, openai_excel_bps_auto_disable_on_403: true, openai_excel_bps_auto_recover_on_403: true, openai_excel_bps_403_recovery_interval_minutes: minutes }
      })
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(false)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([1, 2], { extra: { ...defaultExtra, openai_excel_bps_403_recovery_interval_minutes: minutes } })
    })

    it('defaults BPS to Astra, 5.6 Sol and 5.6 Terra without changing other protocol settings', async () => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      expect(wrapper.get('[data-testid="bulk-excel-bps-model-selection"]').getComponent(ModelWhitelistSelector).props('modelValue'))
        .toEqual(defaultExtra.openai_excel_bps_models)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
        extra: defaultExtra
      })
    })

    it.each<[string, string[], Record<string, unknown>]>([
      ['hosted tool omission', ['bulk-excel-bps-omit-unsupported-tools'], { openai_excel_bps_omit_unsupported_tools: true }],
      ['session proxy', ['excel-bps-mihomo'], { openai_excel_bps_mihomo: true }],
      ['IP management pool session proxy source', ['excel-bps-mihomo', 'bulk-excel-bps-proxy-source-ip-pool'],
        { openai_excel_bps_mihomo: true, openai_excel_bps_proxy_source: 'ip_pool' }]
    ])('saves the %s opt-in in bulk', async (_name, checkboxes, added) => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      expect(wrapper.find('[data-testid="bulk-excel-bps-proxy-source-ip-pool"]').exists()).toBe(false)
      for (const testid of checkboxes) await wrapper.get(`[data-testid="${testid}"]`).setValue(true)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
        extra: { ...defaultExtra, ...added }
      })
    })

    it('submits normalized selected models and cache creation billing', async () => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      wrapper.get('[data-testid="bulk-excel-bps-model-selection"]')
        .getComponent(ModelWhitelistSelector).vm.$emit('update:modelValue', [' gpt-6-sol ', 'gpt-6-astra', 'gpt-6-sol', ' '])
      await wrapper.get('[data-testid="bulk-excel-bps-cache-creation-as-input"]').setValue(true)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
        extra: {
          ...defaultExtra,
          openai_excel_bps_models: ['gpt-6-sol', 'gpt-6-astra'],
          openai_excel_bps_cache_creation_as_input: true
        }
      })
    })

    it.each([false, true])('preserves the distinction between empty and all models: all=%s', async (allModels) => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      wrapper.get('[data-testid="bulk-excel-bps-model-selection"]')
        .getComponent(ModelWhitelistSelector).vm.$emit('update:modelValue', [])
      await wrapper.get('[data-testid="bulk-excel-bps-all-models"]').setValue(allModels)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
        extra: {
          ...defaultExtra,
          openai_excel_bps_models: allModels ? null : []
        }
      })
    })

    it('restores Astra-only selection with the shortcut', async () => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      const selector = wrapper.get('[data-testid="bulk-excel-bps-model-selection"]').getComponent(ModelWhitelistSelector)
      selector.vm.$emit('update:modelValue', ['gpt-6-sol'])
      await nextTick()
      await wrapper.get('[data-testid="bulk-excel-bps-astra-only"]').trigger('click')
      expect(selector.props('modelValue')).toEqual(['gpt-6-astra'])
    })

    it('explicitly disables BPS and clears subordinate settings', async () => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-omit-unsupported-tools"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-cache-creation-as-input"]').setValue(true)
      await wrapper.get('[data-testid="excel-bps-mihomo"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-403-target-group"]').setValue('0')
      await wrapper.get('[data-testid="bulk-excel-bps-toggle"]').trigger('click')
    await flushPromises()
      expect(wrapper.find('[data-testid="bulk-excel-bps-auto-disable-on-403"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="bulk-excel-bps-auto-move-on-403"]').exists()).toBe(false)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
        extra: {
          ...defaultExtra,
          openai_excel_bps_config_mode: null,
          openai_excel_bps: false,
          openai_excel_bps_models: null
        }
      })
    })

    it('resets BPS controls when the modal is reopened', async () => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      wrapper.get('[data-testid="bulk-excel-bps-model-selection"]')
        .getComponent(ModelWhitelistSelector).vm.$emit('update:modelValue', ['gpt-6-sol'])
      await wrapper.get('[data-testid="bulk-excel-bps-all-models"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-omit-unsupported-tools"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-cache-creation-as-input"]').setValue(true)
      await wrapper.get('[data-testid="excel-bps-mihomo"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-403-target-group"]').setValue('0')
      await wrapper.setProps({ show: false })
      await wrapper.setProps({ show: true })
      expect((wrapper.get('#bulk-edit-excel-bps-enabled').element as HTMLInputElement).checked).toBe(false)
      expect(wrapper.get('[data-testid="bulk-excel-bps-toggle"]').attributes('aria-checked')).toBe('false')
      await enableBPS(wrapper)
      expect(wrapper.get('[data-testid="bulk-excel-bps-model-selection"]').getComponent(ModelWhitelistSelector).props('modelValue'))
        .toEqual(defaultExtra.openai_excel_bps_models)
      expect((wrapper.get('[data-testid="bulk-excel-bps-cache-creation-as-input"]').element as HTMLInputElement).checked).toBe(false)
      expect(wrapper.get<HTMLInputElement>('[data-testid="excel-bps-mihomo"]').element.checked).toBe(false)
      expect(wrapper.get<HTMLInputElement>('[data-testid="bulk-excel-bps-auto-disable-on-403"]').element.checked).toBe(false)
      expect(wrapper.get<HTMLInputElement>('[data-testid="bulk-excel-bps-auto-move-on-403"]').element.checked).toBe(false)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      expect(wrapper.get<HTMLSelectElement>('[data-testid="bulk-excel-bps-403-target-group"]').element.value).toBe('')
    })

    it('does not submit hidden settings after target eligibility changes', async () => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      await wrapper.setProps({ selectedTypes: ['apikey'] })
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.accounts.bulkEdit.noFieldsSelected')
      await wrapper.get('#bulk-edit-status-enabled').setValue(true)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { status: 'active' })
    })

    it('supports all filtered OAuth accounts', async () => {
      const filters = { platform: 'openai', type: 'oauth', status: 'active' }
      const wrapper = mountModal({
        accountIds: [],
        target: { mode: 'filtered', filters, previewCount: 20, ...oauthProps }
      })
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      await wrapper.get('[data-testid="bulk-excel-bps-403-target-group"]').setValue('0')
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
        filters,
        extra: {
          ...defaultExtra,
          openai_excel_bps_auto_disable_on_403: true,
          openai_excel_bps_auto_move_on_403: true,
          openai_excel_bps_403_target_group_id: 0
        }
      })
    })

    it.each([
      { disable: true, move: false, target: null },
      { disable: false, move: true, target: 0 },
      { disable: false, move: true, target: 7 },
      { disable: true, move: true, target: 0 },
      { disable: true, move: true, target: 7 }
    ])('saves independent BPS 403 actions: %j', async ({ disable, move, target }) => {
      const wrapper = mountModal({ ...oauthProps, groups: [{ id: 7, name: 'Quarantine', platform: 'openai' }] })
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-disable-on-403"]').setValue(disable)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(move)
      if (move) await wrapper.get('[data-testid="bulk-excel-bps-403-target-group"]').setValue(String(target))
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
        extra: {
          ...defaultExtra,
          openai_excel_bps_auto_disable_on_403: disable,
          openai_excel_bps_auto_move_on_403: move,
          openai_excel_bps_403_target_group_id: target
        }
      })
      expect(showError).not.toHaveBeenCalled()
    })

    it('requires an explicit 403 group choice and clears it when the action is unchecked', async () => {
      const wrapper = mountModal(oauthProps)
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.accounts.openai.excelBPS403SelectTarget')
      await wrapper.get('[data-testid="bulk-excel-bps-403-target-group"]').setValue('0')
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(false)
      expect(wrapper.find('[data-testid="bulk-excel-bps-403-target-group"]').exists()).toBe(false)
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { extra: defaultExtra })
    })

    it.each([false, true])('filters 403 destinations for simple mode %s and validates stale selections', async simpleMode => {
      authIsSimpleMode.value = simpleMode
      const wrapper = mountModal({ ...oauthProps, groups: [
        { id: 7, name: 'Quarantine', platform: 'openai' },
        { id: 8, name: 'Composite', platform: 'composite' },
        { id: 9, name: 'Anthropic', platform: 'anthropic' }
      ] })
      await enableBPS(wrapper)
      await wrapper.get('[data-testid="bulk-excel-bps-auto-move-on-403"]').setValue(true)
      const selector = wrapper.get('[data-testid="bulk-excel-bps-403-target-group"]')
      expect(selector.findAll('option').map(option => option.element.value))
        .toEqual(simpleMode ? ['', '0', '7'] : ['', '0', '7', '8'])
      await selector.setValue(simpleMode ? '7' : '8')
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
        extra: {
          ...defaultExtra,
          openai_excel_bps_auto_move_on_403: true,
          openai_excel_bps_403_target_group_id: simpleMode ? 7 : 8
        }
      })
      vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
      await wrapper.setProps({ groups: [] })
      await submit(wrapper)
      expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.accounts.openai.excelBPS403SelectTarget')
    })
  })

  it('批量修改倍率时提示自动同步账号需要先关闭同步', async () => {
    const wrapper = mountModal()

    expect(wrapper.find('[data-testid="bulk-rate-sync-warning"]').exists()).toBe(false)
    await wrapper.get('#bulk-edit-rate-multiplier-enabled').setValue(true)

    expect(wrapper.get('[data-testid="bulk-rate-sync-warning"]').text()).toContain(
      'admin.accounts.bulkEdit.rateSyncWarning'
    )
  })

  it('后端拒绝修改同步账号倍率时展示专用错误', async () => {
    vi.mocked(adminAPI.accounts.bulkUpdate).mockRejectedValueOnce({
      status: 409,
      reason: 'UPSTREAM_BILLING_RATE_SYNC_BULK_CONFLICT',
      metadata: { count: '2' },
      message: 'conflict'
    })
    const wrapper = mountModal()

    await wrapper.get('#bulk-edit-rate-multiplier-enabled').setValue(true)
    await save(wrapper)

    expect(showError).toHaveBeenCalledWith('admin.accounts.bulkEdit.rateSyncConflict')
  })

  it('antigravity 白名单包含 Gemini 图片模型且过滤掉普通 GPT 模型', async () => {
    const wrapper = mountModal()
    const selector = wrapper.findComponent(ModelWhitelistSelector)
    expect(selector.exists()).toBe(true)

    await selector.find('div.cursor-pointer').trigger('click')

    expect(wrapper.text()).toContain('gemini-3.1-flash-image')
    expect(wrapper.text()).toContain('gemini-2.5-flash-image')
    expect(wrapper.text()).not.toContain('gpt-5.3-codex')
  })

  it('antigravity 映射预设包含图片映射并过滤 OpenAI 预设', async () => {
    const wrapper = mountModal()

    const mappingTab = wrapper.findAll('button').find((btn) => btn.text().includes('admin.accounts.modelMapping'))
    expect(mappingTab).toBeTruthy()
    await mappingTab!.trigger('click')

    expect(wrapper.text()).toContain('3.1-Flash-Image透传')
    expect(wrapper.text()).toContain('3-Pro-Image→3.1')
    expect(wrapper.text()).not.toContain('GPT-5.3 Codex Spark')
  })

  it('批量更新 TypeSafe 白名单时清除历史 allowed_models', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['typesafe'], selectedTypes: ['apikey'] })
    await wrapper.get('#bulk-edit-model-restriction-enabled').setValue(true)
    wrapper.getComponent(ModelWhitelistSelector).vm.$emit('update:modelValue', ['clef-2'])
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      credentials: { model_mapping: { 'clef-2': 'clef-2' } }, extra: { allowed_models: null }
    })
  })

  it('仅勾选模型限制且白名单留空时，必须明确确认才提交空 model_mapping', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['anthropic'],
      selectedTypes: ['apikey']
    })

    await wrapper.get('#bulk-edit-model-restriction-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
    const confirmation = wrapper.findAllComponents({ name: 'ConfirmDialog' })
      .find(dialog => dialog.props('confirmText') === 'admin.accounts.batchUpstream.clearConfirm')!
    expect(confirmation.props('show')).toBe(true)
    confirmation.vm.$emit('confirm')
    await flushPromises()
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      credentials: {
        model_mapping: {}
      }
    })
  })

  it('所选全为 grok 时展示快捷端点，点击后填入并自动勾选 base_url', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['grok'],
      selectedTypes: ['oauth']
    })

    const presets = wrapper.findAll('[data-testid="grok-base-url-preset"]')
    expect(presets.length).toBe(5)

    // 第三个预设为区域 API (us-east-1.api.x.ai/v1)
    await presets[2].trigger('click')
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      credentials: {
        base_url: 'https://us-east-1.api.x.ai/v1'
      }
    })
  })

  it('未同时开启父开关时不应写入 codex_cli_only_allow_app_server', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['oauth']
    })

    // 仅开启子开关、不批量设置父开关 codex_cli_only：不应写入孤立字段，也不应调用接口
    await wrapper.get('#bulk-edit-openai-codex-app-server-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-codex-app-server-toggle').trigger('click')
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
  })

  it('仅启用 Embeddings 时恢复 Responses 自动模式并精确提交联动字段', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['apikey']
    })

    await wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-responses-mode-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-responses-mode-select"]').setValue('force_chat_completions')
    await wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-chat_completions"]').setValue(false)

    expect((wrapper.get('[data-testid="bulk-edit-openai-responses-mode-select"]').element as HTMLSelectElement).value)
      .toBe('auto')
    expect(wrapper.find('[data-testid="bulk-edit-openai-responses-mode-not-applicable"]').exists()).toBe(true)

    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      credentials: { openai_capabilities: ['embeddings'] },
      extra: { openai_responses_mode: null }
    })
  })

  it('persists Seedance in a two-capability bulk update', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['apikey'] })
    await wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-embeddings"]').setValue(false)
    await wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-seedance"]').setValue(true)
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      credentials: { openai_capabilities: ['chat_completions', 'seedance'] }
    })
  })

  it('关闭端点能力修改后 Responses 路由恢复独立可编辑', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['apikey']
    })

    await wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-chat_completions"]').setValue(false)
    await wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').setValue(false)
    await wrapper.get('#bulk-edit-openai-responses-mode-enabled').setValue(true)

    const select = wrapper.get('[data-testid="bulk-edit-openai-responses-mode-select"]')
    expect(select.attributes('disabled')).toBeUndefined()
    await select.setValue('force_responses')
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: { openai_responses_mode: 'force_responses' }
    })
  })

  it('目标变化后不提交已经隐藏的 OpenAI 设置', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['apikey']
    })

    await wrapper.get('#bulk-edit-openai-long-context-billing-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-responses-mode-enabled').setValue(true)
    await wrapper.setProps({ selectedPlatforms: ['anthropic'], selectedTypes: ['apikey'] })
    await wrapper.get('#bulk-edit-status-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      status: 'active'
    })
  })

  it('至少保留一个端点能力', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['apikey']
    })
    await wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-chat_completions"]').setValue(false)
    await wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-embeddings"]').setValue(false)

    expect((wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-embeddings"]').element as HTMLInputElement).checked)
      .toBe(true)
  })

  it('关闭弹窗后重置新增设置的启用状态和值', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['apikey']
    })
    await wrapper.get('#bulk-edit-openai-long-context-billing-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-long-context-billing-toggle"]').trigger('click')
    await wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-chat_completions"]').setValue(false)
    await wrapper.get('#bulk-edit-openai-responses-mode-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-apply-azure-headers"]').setValue(true)
    await wrapper.get('[data-testid="openai-azure-response-headers"]').trigger('click')
    await wrapper.get('#bulk-edit-codex-video-read-bridge-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-codex-video-read-bridge-select"]').setValue('enabled')

    await wrapper.setProps({ show: false })
    await nextTick()

    expect((wrapper.get('#bulk-edit-openai-long-context-billing-enabled').element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.get('[data-testid="bulk-edit-openai-long-context-billing-toggle"]').attributes('aria-checked')).toBe('false')
    expect((wrapper.get('#bulk-edit-openai-endpoint-capabilities-enabled').element as HTMLInputElement).checked).toBe(false)
    expect((wrapper.get('[data-testid="bulk-edit-openai-endpoint-capability-chat_completions"]').element as HTMLInputElement).checked).toBe(true)
    expect((wrapper.get('[data-testid="bulk-edit-openai-responses-mode-select"]').element as HTMLSelectElement).value).toBe('auto')
    expect(wrapper.get<HTMLInputElement>('[data-testid="bulk-apply-azure-headers"]').element.checked).toBe(false)
    expect(wrapper.get('[data-testid="openai-azure-response-headers"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.get<HTMLInputElement>('#bulk-edit-codex-video-read-bridge-enabled').element.checked).toBe(false)
    expect(wrapper.get<HTMLSelectElement>('[data-testid="bulk-codex-video-read-bridge-select"]').element.value).toBe('disabled')
  })

  it('筛选全量模式固定展示影子继承说明并按 filters 提交', async () => {
    const wrapper = mountModal({
      accountIds: [],
      selectedPlatforms: [],
      selectedTypes: [],
      target: {
        mode: 'filtered',
        filters: { platform: 'openai', type: 'oauth', status: 'active' },
        previewCount: 20,
        selectedPlatforms: ['openai'],
        selectedTypes: ['oauth']
      }
    })

    expect(wrapper.get('[data-testid="bulk-edit-openai-long-context-shadow-hint"]').text())
      .toContain('admin.accounts.bulkEdit.longContextShadowHint')
    await wrapper.get('#bulk-edit-openai-long-context-billing-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-long-context-billing-toggle"]').trigger('click')
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: { platform: 'openai', type: 'oauth', status: 'active' },
      extra: { openai_long_context_billing_enabled: true }
    })
  })

  it.each([
    { result: { success: 2, failed: 0 }, toast: showSuccess, key: 'successWithInherited', params: { count: 2, inherited: 1 } },
    { result: { success: 1, failed: 1 }, toast: showError, key: 'partialSuccessWithInherited', params: { success: 1, failed: 1, inherited: 1 } }
  ])('reports $key when shadow accounts inherited long-context billing', async ({ result, toast, key, params }) => {
    vi.mocked(adminAPI.accounts.bulkUpdate).mockResolvedValueOnce({ ...result, long_context_inherited_count: 1, results: [] } as any)
    const wrapper = mountModal(openaiOAuth)
    await wrapper.get('#bulk-edit-openai-long-context-billing-enabled').setValue(true)
    await save(wrapper)

    expect(toast).toHaveBeenCalledWith(`admin.accounts.bulkEdit.${key}`)
    expect(translate).toHaveBeenCalledWith(`admin.accounts.bulkEdit.${key}`, params)
  })

  it('全影子长上下文错误使用专用提示并保持弹窗打开', async () => {
    vi.mocked(adminAPI.accounts.bulkUpdate).mockRejectedValueOnce({
      status: 400,
      reason: 'OPENAI_LONG_CONTEXT_PARENT_REQUIRED',
      message: 'select parent'
    })
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['oauth']
    })
    await wrapper.get('#bulk-edit-openai-long-context-billing-enabled').setValue(true)
    await save(wrapper)

    expect(showError).toHaveBeenCalledWith('admin.accounts.bulkEdit.longContextParentRequired')
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('按筛选快照判断视频和路由资格，不提交已取消的 Azure 修改', async () => {
    const filters = { platform: 'openai', type: 'apikey', status: 'active' }
    const wrapper = mountModal({ accountIds: [], target: { mode: 'filtered', filters, previewCount: 20, ...openaiAPIKey } })
    const azure = wrapper.get('[data-testid="bulk-apply-azure-headers"]')
    await azure.setValue(true)
    await wrapper.get('[data-testid="openai-azure-response-headers"]').trigger('click')
    await azure.setValue(false)
    await wrapper.get('#bulk-edit-codex-video-read-bridge-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-responses-mode-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-responses-mode-select"]').setValue('follow_inbound')
    expect(wrapper.text()).toContain('admin.accounts.openai.responsesFollowInboundHint')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters, extra: { openai_responses_mode: 'follow_inbound', codex_video_read_bridge: null, codex_video_read_bridge_enabled: null }
    })
  })

  it('筛选结果批量编辑可统一开启上游倍率自动探测', async () => {
    const wrapper = mountModal({
      accountIds: [],
      selectedPlatforms: [],
      selectedTypes: [],
      target: {
        mode: 'filtered',
        filters: { platform: 'openai', type: 'apikey', status: 'active' },
        previewCount: 20,
        selectedPlatforms: ['openai'],
        selectedTypes: ['apikey']
      }
    })

    await wrapper.get('#bulk-edit-upstream-billing-auto-probe-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: { platform: 'openai', type: 'apikey', status: 'active' },
      upstream_billing_probe_enabled: true
    })
  })

  it('筛选 OpenAI 账号批量编辑应提交 Compact 模式和专属模型映射', async () => {
    const wrapper = mountModal({
      accountIds: [],
      selectedPlatforms: [],
      selectedTypes: [],
      target: {
        mode: 'filtered',
        filters: { platform: 'openai' },
        previewCount: 12,
        selectedPlatforms: ['openai'],
        selectedTypes: ['oauth', 'apikey']
      }
    })

    await wrapper.get('#bulk-edit-openai-compact-mode-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-compact-mode-select"]').setValue('force_on')
    await wrapper.get('#bulk-edit-openai-compact-model-mapping-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-edit-openai-compact-model-mapping-add"]').trigger('click')
    const inputs = wrapper.findAll('[data-testid="bulk-edit-openai-compact-model-mapping-input"]')
    await inputs[0].setValue('gpt-5.4')
    await inputs[1].setValue('gpt-5.4-openai-compact')
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: { platform: 'openai' },
      extra: {
        openai_compact_mode: 'force_on'
      },
      credentials: {
        compact_model_mapping: {
          'gpt-5.4': 'gpt-5.4-openai-compact'
        }
      }
    })
  })

  it('明确关闭模型筛选并开启 OpenAI 自动透传时不再同时提交模型限制', async () => {
    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['oauth']
    })

    await wrapper.get('#bulk-edit-openai-passthrough-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-passthrough-toggle').trigger('click')
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(true)
    await wrapper.get('#bulk-edit-model-restriction-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: {
        openai_passthrough: true,
        openai_passthrough_model_filter: false
      }
    })
    expect(wrapper.text()).toContain('admin.accounts.openai.modelRestrictionDisabledByPassthrough')
  })

  it('uses the frozen OAuth selection for group changes even if live selection changes', async () => {
    const wrapper = mountModal({
      accountIds: [101, 102],
      selectedPlatforms: ['openai'],
      selectedTypes: ['oauth'],
      target: {
        mode: 'selected', accountIds: [101, 102],
        selectedPlatforms: ['openai'], selectedTypes: ['oauth']
      }
    })
    await wrapper.setProps({ accountIds: [101, 102, 201, 202] })
    await wrapper.get('#bulk-edit-groups-enabled').setValue(true)
    wrapper.findComponent({ name: 'GroupSelector' }).vm.$emit('update:modelValue', [11, 15])
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([101, 102], { group_ids: [11, 15] })
  })

  it('does not replace an empty frozen selection with live account IDs', async () => {
    const wrapper = mountModal({ target: { mode: 'selected', accountIds: [] } })
    await wrapper.get('#bulk-edit-status-enabled').setValue(true)
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('admin.accounts.bulkEdit.noSelection')
  })

  it('can bulk-enable passthrough model filtering and submit an explicit whitelist', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['apikey'] })
    await wrapper.get('#bulk-edit-openai-passthrough-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-passthrough-toggle').trigger('click')
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-openai-passthrough-model-filter"]').setValue(true)
    await wrapper.get('#bulk-edit-model-restriction-enabled').setValue(true)
    wrapper.findComponent({ name: 'ModelWhitelistSelector' }).vm.$emit('update:modelValue', ['qwen3.8-max'])
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: { openai_passthrough: true, openai_passthrough_model_filter: true },
      credentials: { model_mapping: { 'qwen3.8-max': 'qwen3.8-max' } }
    })
  })

  it.each([
    ['oauth', true],
    ['oauth', false],
    ['apikey', true],
    ['apikey', false]
  ])('can set model filtering to %s/%s without changing passthrough', async (type, enabled) => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: [type] })
    const filter = wrapper.get('[data-testid="bulk-openai-passthrough-model-filter"]')
    expect(filter.attributes('disabled')).toBeDefined()
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(true)
    await filter.setValue(enabled)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: { openai_passthrough_model_filter: enabled }
    })
  })

  it('can update a whitelist while preserving existing passthrough model filtering', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['oauth'] })
    await wrapper.get('#bulk-edit-openai-passthrough-enabled').setValue(true)
    await wrapper.get('#bulk-edit-openai-passthrough-toggle').trigger('click')
    await wrapper.get('#bulk-edit-model-restriction-enabled').setValue(true)
    wrapper.findComponent(ModelWhitelistSelector).vm.$emit('update:modelValue', ['qwen3.8-max'])
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: { openai_passthrough: true },
      credentials: { model_mapping: { 'qwen3.8-max': 'qwen3.8-max' } }
    })
    expect(wrapper.text()).not.toContain('admin.accounts.openai.modelRestrictionDisabledByPassthrough')
  })

  it('can independently disable model filtering for filtered results', async () => {
    const wrapper = mountModal({
      accountIds: [],
      target: {
        mode: 'filtered',
        filters: { platform: 'openai', status: 'active' },
        previewCount: 12,
        selectedPlatforms: ['openai'],
        selectedTypes: ['oauth', 'apikey']
      }
    })
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: { platform: 'openai', status: 'active' },
      extra: { openai_passthrough_model_filter: false }
    })
  })

  it('omits model filtering after its modification checkbox is cleared', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['apikey'] })
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-openai-passthrough-model-filter"]').setValue(true)
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(false)
    await wrapper.get('#bulk-edit-status-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { status: 'active' })
  })

  it('resets model filtering and its modification checkbox when reopened', async () => {
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['apikey'] })
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-openai-passthrough-model-filter"]').setValue(true)
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true })
    expect((wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').element as HTMLInputElement).checked).toBe(false)
    expect((wrapper.get('[data-testid="bulk-openai-passthrough-model-filter"]').element as HTMLInputElement).checked).toBe(false)
    await wrapper.get('#bulk-edit-status-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { status: 'active' })
  })

  it('omits model filtering when the target changes to mixed platforms', async () => {
    const wrapper = mountModal({
      accountIds: [],
      target: {
        mode: 'filtered',
        filters: { platform: 'openai' },
        previewCount: 12,
        selectedPlatforms: ['openai'],
        selectedTypes: ['apikey']
      }
    })
    await wrapper.get('#bulk-edit-openai-passthrough-model-filter-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-openai-passthrough-model-filter"]').setValue(true)
    await wrapper.setProps({
      target: {
        mode: 'filtered',
        filters: { status: 'active' },
        previewCount: 20,
        selectedPlatforms: ['openai', 'anthropic'],
        selectedTypes: ['apikey']
      }
    })
    expect(wrapper.find('#bulk-edit-openai-passthrough-model-filter-enabled').exists()).toBe(false)
    await wrapper.get('#bulk-edit-status-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: { status: 'active' },
      status: 'active'
    })
  })

  it('filtered-results 模式下应提交 filters 而不是 account_ids', async () => {
    const wrapper = mountModal({
      accountIds: [],
      target: {
        mode: 'filtered',
        filters: {
          platform: 'openai',
          type: 'oauth',
          status: 'active',
          group: '12',
          search: 'bulk-target',
          privacy_mode: 'training_set_cf_blocked'
        },
        previewCount: 5,
        selectedPlatforms: ['openai'],
        selectedTypes: ['oauth']
      }
    })

    await wrapper.get('#bulk-edit-status-enabled').setValue(true)
    await save(wrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: {
        platform: 'openai',
        type: 'oauth',
        status: 'active',
        group: '12',
        search: 'bulk-target',
        privacy_mode: 'training_set_cf_blocked'
      },
      status: 'active'
    })
  })
  it('仅对全 OpenAI API Key 账号显示忽略上游 default 档位降级开关并独立提交布尔值', async () => {
    const nonApiKey = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['oauth']
    })
    expect(
      nonApiKey.find('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled').exists()
    ).toBe(false)
    nonApiKey.unmount()

    const mixedTypes = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['oauth', 'apikey']
    })
    expect(
      mixedTypes.find('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled').exists()
    ).toBe(false)
    mixedTypes.unmount()

    const enabledWrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['apikey']
    })
    const toggle = enabledWrapper.get<HTMLButtonElement>(
      '[data-testid="bulk-edit-openai-ignore-default-service-tier-downgrade-toggle"]'
    )
    expect(toggle.element.disabled).toBe(true)
    expect(toggle.attributes('aria-labelledby')).toBe('bulk-edit-openai-ignore-default-service-tier-downgrade-label')
    await enabledWrapper
      .get('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled')
      .setValue(true)
    expect(toggle.element.disabled).toBe(false)
    await toggle.trigger('click')
    await save(enabledWrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([1, 2], {
      extra: {
        openai_ignore_default_service_tier_downgrade: true
      }
    })
    enabledWrapper.unmount()

    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
    const disabledWrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['apikey']
    })
    await disabledWrapper
      .get('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled')
      .setValue(true)
    await save(disabledWrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: {
        openai_ignore_default_service_tier_downgrade: false
      }
    })
    disabledWrapper.unmount()
  })

  it('支持筛选结果批量编辑并能通过取消勾选或重新打开弹窗重置忽略上游 default 档位降级开关', async () => {
    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
    const filteredWrapper = mountModal({
      accountIds: [],
      selectedPlatforms: [],
      selectedTypes: [],
      target: {
        mode: 'filtered',
        previewCount: 5,
        filters: { platform: 'openai', type: 'apikey' },
        selectedPlatforms: ['openai'],
        selectedTypes: ['apikey']
      }
    })

    await filteredWrapper
      .get('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled')
      .setValue(true)
    await filteredWrapper
      .get('[data-testid="bulk-edit-openai-ignore-default-service-tier-downgrade-toggle"]')
      .trigger('click')
    await save(filteredWrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: {
        platform: 'openai',
        type: 'apikey'
      },
      extra: { openai_ignore_default_service_tier_downgrade: true }
    })

    // 关闭再重新打开后复选框与开关均应复位
    await filteredWrapper.setProps({ show: false })
    await filteredWrapper.setProps({ show: true })
    expect(
      (
        filteredWrapper.get('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled')
          .element as HTMLInputElement
      ).checked
    ).toBe(false)
    expect(
      filteredWrapper
        .get('[data-testid="bulk-edit-openai-ignore-default-service-tier-downgrade-toggle"]')
        .attributes('aria-checked')
    ).toBe('false')

    // 勾选后再取消勾选并仅修改状态时，不应提交该 extra 键
    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
    await filteredWrapper
      .get('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled')
      .setValue(true)
    await filteredWrapper
      .get('[data-testid="bulk-edit-openai-ignore-default-service-tier-downgrade-toggle"]')
      .trigger('click')
    await filteredWrapper
      .get('#bulk-edit-openai-ignore-default-service-tier-downgrade-enabled')
      .setValue(false)
    await filteredWrapper.get('#bulk-edit-status-enabled').setValue(true)
    await save(filteredWrapper)

    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith({
      filters: {
        platform: 'openai',
        type: 'apikey'
      },
      status: 'active'
    })
    filteredWrapper.unmount()
  })

  it('video_read only changes audio on explicit bulk opt-in for verified direct OAuth selections', async () => {
    const selected = { selectedPlatforms: ['openai'], selectedTypes: ['oauth'] }
    const wrapper = mountModal(selected)
    const selector = '[data-testid="bulk-codex-video-read-audio"]'
    expect(wrapper.find(selector).exists()).toBe(false)
    await wrapper.setProps({ directVideoEligible: true })
    const apply = wrapper.get('#bulk-edit-codex-video-read-audio-enabled')
    expect(wrapper.get(selector).attributes('disabled')).toBeDefined()
    await apply.setValue(true)
    await wrapper.get(selector).trigger('click')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([1, 2], {
      extra: { codex_video_read_audio: true }
    })

    await wrapper.get(selector).trigger('click')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([1, 2], {
      extra: { codex_video_read_audio: false }
    })
    wrapper.unmount()
  })

  it('OpenAI API Key 批量视频中继默认关闭，显式启用写 true，关闭清除新旧键', async () => {
    const wrapper = mountModal(openaiAPIKey)
    const bridge = wrapper.get<HTMLSelectElement>('[data-testid="bulk-codex-video-read-bridge-select"]')
    expect(bridge.element.value).toBe('disabled')
    expect(bridge.element.disabled).toBe(true)
    expect(bridge.findAll('option').map(option => option.attributes('value'))).toEqual(['disabled', 'enabled'])
    expect(wrapper.find('[data-testid="bulk-codex-video-read-audio"]').exists()).toBe(false)
    await wrapper.get('#bulk-edit-codex-video-read-bridge-enabled').setValue(true)
    await bridge.setValue('enabled')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: { codex_video_read_bridge: true, codex_video_read_bridge_enabled: null }
    })
    await bridge.setValue('disabled')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([1, 2], {
      extra: { codex_video_read_bridge: null, codex_video_read_bridge_enabled: null }
    })
    wrapper.unmount()
  })

  it('OpenAI OAuth 批量编辑应支持设置 codex_video_read_bridge 三态并仅对纯 OAuth 可见', async () => {
    const setupTokenWrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['setup-token']
    })
    expect(setupTokenWrapper.find('#bulk-edit-codex-video-read-bridge-enabled').exists()).toBe(false)
    expect(setupTokenWrapper.find('[data-testid="bulk-codex-video-read-audio"]').exists()).toBe(false)
    setupTokenWrapper.unmount()

    const wrapper = mountModal({
      selectedPlatforms: ['openai'],
      selectedTypes: ['oauth'],
      directVideoEligible: true
    })
    expect(wrapper.find('#bulk-edit-codex-video-read-bridge-enabled').exists()).toBe(true)

    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
    await wrapper.get('#bulk-edit-codex-video-read-bridge-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-codex-video-read-bridge-select"]').setValue('enabled')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: {
        codex_video_read_bridge: true,
        codex_video_read_bridge_enabled: null
      }
    })

    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
    await wrapper.get('[data-testid="bulk-codex-video-read-bridge-select"]').setValue('disabled')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: {
        codex_video_read_bridge: false,
        codex_video_read_bridge_enabled: null
      }
    })

    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
    await wrapper.get('[data-testid="bulk-codex-video-read-bridge-select"]').setValue('inherit')
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], {
      extra: {
        codex_video_read_bridge: null,
        codex_video_read_bridge_enabled: null
      }
    })
    wrapper.unmount()
  })
})

describe('bulk BPS defaults integration', () => {
  it('applies saved default selections when enabling the bulk BPS edit', async () => {
    vi.mocked(getAutoConfig).mockResolvedValueOnce({ excel_bps: { ...defaultExcelBPSDefaults(), web_search: true, web_search_auto: true } } as Awaited<ReturnType<typeof getAutoConfig>>)
    const wrapper = mountModal({ selectedPlatforms: ['openai'], selectedTypes: ['oauth'] })
    await wrapper.get('#bulk-edit-excel-bps-enabled').setValue(true)
    await wrapper.get('[data-testid="bulk-excel-bps-defaults-toggle"]').trigger('click'); await flushPromises()
    await save(wrapper)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenLastCalledWith([1, 2], expect.objectContaining({ extra: expect.objectContaining({
      openai_excel_bps: true, openai_excel_bps_ignore_encrypted_content: true,
      openai_excel_bps_web_search: true, openai_excel_bps_web_search_auto: true,
      openai_excel_bps_auto_disable_on_403: true, openai_excel_bps_cache_creation_as_input: true
    }) }))
    wrapper.unmount()
  })
})

describe('bulk mixed-channel confirmation ownership', () => {
  it('rejects stale acceptance after switching selected accounts', async () => {
    const wrapper = mountModal()
    await flushPromises()
    const vm = wrapper.vm as any
    vm.pendingUpdatesForConfirm = { priority: 3 }
    vm.showMixedChannelWarning = true
    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear()
    await wrapper.setProps({ accountIds: [33] })
    await vm.handleMixedChannelConfirm()
    expect(adminAPI.accounts.bulkUpdate).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('locks submitted account IDs and ignores completion after closing and reopening', async () => {
    const wrapper = mountModal()
    await flushPromises()
    const vm = wrapper.vm as any
    let finish!: (result: any) => void
    vi.mocked(adminAPI.accounts.bulkUpdate).mockClear().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    vm.pendingUpdatesForConfirm = { priority: 3 }
    vm.showMixedChannelWarning = true
    const request = vm.handleMixedChannelConfirm()
    void vm.handleMixedChannelConfirm()
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledTimes(1)
    expect(adminAPI.accounts.bulkUpdate).toHaveBeenCalledWith([1, 2], { priority: 3, confirm_mixed_channel_risk: true })
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, accountIds: [33] })
    finish({ success: 2, failed: 0 })
    await request
    expect(wrapper.emitted('updated')).toBeUndefined()
    expect(wrapper.emitted('close')).toBeUndefined()
    wrapper.unmount()
  })
})
