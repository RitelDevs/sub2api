import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AccountTestModal from '../AccountTestModal.vue'

vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/api/admin', () => ({ adminAPI: { accounts: { getAvailableModels: vi.fn().mockResolvedValue([]) } } }))
vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))

const eligible = { id: 7, name: 'BPS', platform: 'openai', type: 'oauth', status: 'active', extra: { openai_excel_bps: true }, credentials: {} }

describe('BPS probe mode eligibility', () => {
  it.each([
    ['an eligible account', eligible, true, true],
    ['the global switch being off', eligible, false, false],
    ['a free plan', { ...eligible, credentials: { plan_type: ' Free ' } }, true, false],
    ['agent identity', { ...eligible, credentials: { auth_mode: 'agentIdentity' } }, true, false],
    ['a personal access token', { ...eligible, credentials: { openai_auth_mode: 'personalAccessToken' } }, true, false],
    ['a shadow account', { ...eligible, parent_account_id: 3 }, true, false],
    ['Sign in with ChatGPT', { ...eligible, extra: { openai_excel_bps: true, openai_siwc: true } }, true, false],
    ['authorization still pending', { ...eligible, extra: { openai_excel_bps: true, openai_excel_bps_authorization_pending: true } }, true, false]
  ])('follows the backend rule for %s', async (_, account, globalBpsEnabled, offered) => {
    const wrapper = mount(AccountTestModal, {
      props: { show: true, account: account as any, globalBpsEnabled },
      global: { stubs: { BaseDialog: { template: '<div><slot /></div>' }, Select: true, TextArea: true, Icon: true } }
    })
    await flushPromises()
    expect(wrapper.text().includes('admin.accounts.openai.testModeBPSTools')).toBe(offered)
    expect(wrapper.text().includes('admin.accounts.openai.testModeCompact')).toBe(!offered)
    wrapper.unmount()
  })
})
