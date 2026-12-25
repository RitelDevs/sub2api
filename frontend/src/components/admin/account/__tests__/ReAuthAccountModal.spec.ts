import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account } from '@/types'
import ReAuthAccountModal from '../ReAuthAccountModal.vue'

const api = vi.hoisted(() => {
  const manual = () => ({ generateAuthUrl: vi.fn(), exchangeCode: vi.fn() })
  return {
    accounts: {
      ...manual(), applyOAuthCredentials: vi.fn(), update: vi.fn(), clearError: vi.fn(), refreshOpenAIToken: vi.fn()
    },
    gemini: manual(),
    antigravity: { ...manual(), refreshAntigravityToken: vi.fn() },
    grok: { ...manual(), refreshGrokToken: vi.fn(), validateSSOToken: vi.fn(), getCapabilities: vi.fn() }
  }
})
const app = vi.hoisted(() => ({ showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: api }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copied: false, copyToClipboard: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const session = { auth_url: 'https://example.invalid/?state=generated', session_id: 'sample', state: 'generated' }
const result = { id: 37, name: 'Updated' }
const tokens = { access_token: 'sample', expires_at: 1234, email: 'demo@example.invalid' }

beforeEach(() => {
  vi.resetAllMocks()
  for (const provider of Object.values(api)) {
    provider.generateAuthUrl.mockResolvedValue(session)
    provider.exchangeCode.mockResolvedValue(tokens)
  }
  api.accounts.applyOAuthCredentials.mockResolvedValue(result)
  api.accounts.clearError.mockResolvedValue(result)
})

async function open(platform: string, fields: Partial<Account> = {}) {
  const account = { id: 37, name: 'Demo', proxy_id: 9, type: 'oauth', platform, ...fields } as Account
  const wrapper = mount(ReAuthAccountModal, {
    props: { show: false, account },
    global: { stubs: { teleport: true } }
  })
  await wrapper.setProps({ show: true })
  return wrapper
}

async function choose(wrapper: VueWrapper, key: string) {
  const option = wrapper.findAll('[role="radio"]').find(node => node.text().endsWith(`.${key}`))!
  await option.trigger('click')
}

async function generate(wrapper: VueWrapper) {
  await wrapper.get('.modal-body .btn-primary').trigger('click')
  await flushPromises()
}

async function exchange(wrapper: VueWrapper, text = '  demo-code  ') {
  await wrapper.get('textarea').setValue(text)
  await wrapper.get('.modal-footer .btn-primary').trigger('click')
  await flushPromises()
}

async function submitInput(wrapper: VueWrapper, text = ' \n  first  \n  second  ') {
  expect(wrapper.find('.modal-footer .btn-primary').exists()).toBe(false)
  await wrapper.get('textarea').setValue(text)
  await wrapper.get('.modal-body .btn-primary').trigger('click')
  await flushPromises()
}

function expectSuccess(wrapper: VueWrapper) {
  expect(wrapper.emitted('reauthorized')).toEqual([[result]])
  expect(wrapper.emitted('close')).toEqual([[]])
  expect(app.showSuccess).toHaveBeenCalledOnce()
  expect(app.showError).not.toHaveBeenCalled()
  wrapper.unmount()
}

describe('account reauthorization', () => {
  it.each(['oauth', 'setup-token'] as const)('uses the Claude %s endpoints and preserves the returned metadata', async type => {
    const flow = await open('anthropic', { type })
    api.accounts.exchangeCode.mockResolvedValue({ ...tokens, org_uuid: 'org' })
    await generate(flow)
    expect(api.accounts.generateAuthUrl).toHaveBeenCalledWith(
      type === 'oauth' ? '/admin/accounts/generate-auth-url' : '/admin/accounts/generate-setup-token-url',
      { proxy_id: 9 }
    )
    await exchange(flow)
    expect(api.accounts.exchangeCode).toHaveBeenCalledWith(
      type === 'oauth' ? '/admin/accounts/exchange-code' : '/admin/accounts/exchange-setup-token-code',
      { session_id: 'sample', code: 'demo-code', proxy_id: 9 }
    )
    expect(api.accounts.applyOAuthCredentials).toHaveBeenCalledWith(37, {
      type, credentials: { ...tokens, org_uuid: 'org' }, extra: { org_uuid: 'org' }
    })
    expectSuccess(flow)
  })

  it('keeps cookie errors inline and permits a retry without a generated URL', async () => {
    const flow = await open('anthropic', { proxy_id: null })
    await choose(flow, 'setupTokenLongLived')
    await choose(flow, 'cookieAutoAuth')
    api.accounts.exchangeCode.mockRejectedValueOnce({ response: { data: { detail: 'retry' } } })
    await submitInput(flow, '  sample  ')
    expect(api.accounts.exchangeCode).toHaveBeenCalledWith('/admin/accounts/setup-token-cookie-auth', {
      session_id: '', code: 'sample'
    })
    expect(flow.get('.badge-danger').text()).toBe('retry')
    expect(flow.emitted('close')).toBeUndefined()
    expect(api.accounts.applyOAuthCredentials).not.toHaveBeenCalled()
    await submitInput(flow, '  sample  ')
    expect(api.accounts.applyOAuthCredentials).toHaveBeenCalledWith(37, {
      type: 'setup-token', credentials: tokens, extra: undefined
    })
    expectSuccess(flow)
  })

  it('requires the OpenAI session and state, accepts the callback state and skips empty refresh tokens', async () => {
    const flow = await open('openai')
    api.accounts.generateAuthUrl.mockResolvedValue({ auth_url: 'https://example.invalid/', session_id: 'sample' })
    api.accounts.exchangeCode.mockResolvedValue({ ...tokens, refresh_token: '', name: 'Demo' })
    await exchange(flow)
    expect(api.accounts.exchangeCode).not.toHaveBeenCalled()
    await generate(flow)
    await exchange(flow)
    expect(api.accounts.exchangeCode).not.toHaveBeenCalled()
    expect(app.showError).toHaveBeenCalledWith('admin.accounts.oauth.authFailed')
    app.showError.mockClear()
    await exchange(flow, 'https://example.invalid/?code=demo-code&state=%20pasted%20')
    expect(api.accounts.exchangeCode).toHaveBeenCalledWith('/admin/openai/exchange-code', {
      session_id: 'sample', code: 'demo-code', state: 'pasted', proxy_id: 9
    })
    expect(api.accounts.applyOAuthCredentials).toHaveBeenCalledWith(37, {
      type: 'oauth', credentials: tokens, extra: { name: 'Demo', email: tokens.email }
    })
    expect(api.accounts.update).not.toHaveBeenCalled()
    expectSuccess(flow)
  })

  it('falls back to the generated OpenAI state after regeneration and resets on close', async () => {
    const flow = await open('openai')
    await generate(flow)
    await flow.get('textarea').setValue('?code=old&state=old')
    await flow.get('button.theme-action-link').trigger('click')
    await flushPromises()
    expect(flow.get('textarea').element.value).toBe('')
    api.accounts.applyOAuthCredentials.mockRejectedValueOnce({ response: { data: { detail: 'apply failed' } } })
    await exchange(flow)
    expect(api.accounts.exchangeCode).toHaveBeenCalledWith('/admin/openai/exchange-code', {
      session_id: 'sample', code: 'demo-code', state: 'generated', proxy_id: 9
    })
    expect(flow.get('.badge-danger').text()).toBe('apply failed')
    expect(app.showError).toHaveBeenCalledWith('apply failed')
    expect(flow.emitted('reauthorized')).toBeUndefined()
    await flow.get('.modal-footer .btn-secondary').trigger('click')
    expect(flow.emitted('close')).toEqual([[]])
    await flow.setProps({ show: false })
    await flow.setProps({ show: true })
    expect(flow.find('input[readonly]').exists()).toBe(false)
    expect(flow.find('.badge-danger').exists()).toBe(false)
    expect(flow.get('textarea').element.value).toBe('')
    flow.unmount()
  })

  it('never applies a delayed validation result to a different account', async () => {
    let finish!: (value: typeof tokens) => void
    api.accounts.refreshOpenAIToken.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const flow = await open('openai')
    await choose(flow, 'refreshTokenAuth')
    await submitInput(flow)
    expect(api.accounts.refreshOpenAIToken).toHaveBeenCalledOnce()
    await flow.setProps({ show: false })
    await flow.setProps({ show: true, account: { id: 38, platform: 'openai', type: 'oauth', name: 'Other' } as Account })
    finish(tokens)
    await flushPromises()
    expect(api.accounts.applyOAuthCredentials).not.toHaveBeenCalled()
    expect(flow.emitted('reauthorized')).toBeUndefined()
    expect(flow.emitted('close')).toBeUndefined()
    flow.unmount()
  })

  it.each(['code_assist', 'google_one', 'ai_studio'])('passes Gemini %s and tier, then updates before clearing the error', async oauthType => {
    const flow = await open('gemini', { credentials: { oauth_type: oauthType, tier_id: ' tier ' } })
    const project = flow.find('input:not([readonly])')
    expect(project.exists()).toBe(oauthType === 'code_assist')
    if (project.exists()) await project.setValue(' demo-project ')
    await generate(flow)
    const config = { proxy_id: 9, oauth_type: oauthType, tier_id: 'tier' }
    expect(api.gemini.generateAuthUrl).toHaveBeenCalledWith({
      ...config, ...(project.exists() ? { project_id: 'demo-project' } : {})
    })
    await exchange(flow, '?code=demo-code&state=pasted')
    expect(api.gemini.exchangeCode).toHaveBeenCalledWith({
      ...config, session_id: 'sample', code: 'demo-code', state: 'pasted'
    })
    expect(api.accounts.update).toHaveBeenCalledWith(37, {
      type: 'oauth', credentials: { access_token: 'sample', expires_at: '1234' }
    })
    expect(api.accounts.clearError).toHaveBeenCalledWith(37)
    expect(api.accounts.clearError.mock.invocationCallOrder[0]).toBeGreaterThan(api.accounts.update.mock.invocationCallOrder[0])
    expect(api.accounts.applyOAuthCredentials).not.toHaveBeenCalled()
    expectSuccess(flow)
  })

  it.each(['gemini', 'antigravity', 'grok'] as const)('does not exchange %s codes without state', async platform => {
    const flow = await open(platform)
    if (platform === 'grok') await choose(flow, 'manualAuth')
    api[platform].generateAuthUrl.mockResolvedValue({ ...session, state: '' })
    await generate(flow)
    await exchange(flow)
    expect(api[platform].exchangeCode).not.toHaveBeenCalled()
    expect(api.accounts.applyOAuthCredentials).not.toHaveBeenCalled()
    expect(api.accounts.update).not.toHaveBeenCalled()
    expect(flow.emitted('close')).toBeUndefined()
    flow.unmount()
  })

  it('updates and clears Antigravity errors for manual exchange, using generated state', async () => {
    const flow = await open('antigravity')
    await generate(flow)
    await exchange(flow)
    expect(api.antigravity.exchangeCode).toHaveBeenCalledWith({
      session_id: 'sample', state: 'generated', code: 'demo-code', proxy_id: 9
    })
    expect(api.accounts.update).toHaveBeenCalledWith(37, {
      type: 'oauth', credentials: { ...tokens, expires_at: '1234' }
    })
    expect(api.accounts.clearError).toHaveBeenCalledWith(37)
    expect(api.accounts.applyOAuthCredentials).not.toHaveBeenCalled()
    expectSuccess(flow)
  })

  it.each(['openai', 'antigravity'] as const)('validates one %s refresh token with provider-specific fallback', async platform => {
    const flow = await open(platform)
    await choose(flow, 'refreshTokenAuth')
    api.accounts.refreshOpenAIToken.mockResolvedValue(tokens)
    api.antigravity.refreshAntigravityToken.mockResolvedValue(tokens)
    await submitInput(flow)
    if (platform === 'openai') {
      expect(api.accounts.refreshOpenAIToken).toHaveBeenCalledWith('first', 9, '/admin/openai/refresh-token', undefined)
      expect(api.accounts.applyOAuthCredentials).toHaveBeenCalledWith(37, {
        type: 'oauth', credentials: tokens, extra: { email: tokens.email }
      })
    } else {
      expect(api.antigravity.refreshAntigravityToken).toHaveBeenCalledWith('first', 9)
      expect(api.accounts.applyOAuthCredentials).toHaveBeenCalledWith(37, {
        type: 'oauth', credentials: { ...tokens, expires_at: '1234', refresh_token: 'first' }
      })
    }
    expect(api.accounts.update).not.toHaveBeenCalled()
    expectSuccess(flow)
  })

  it.each([
    ['sso', { refresh_token: ' ' }], ['refresh', { has_refresh_token: true }],
    ['refresh', { refresh_token: 'available' }], ['manual', {}]
  ] as const)('selects the expected Grok input and only saves converted fields for %s', async (method, credentials) => {
    const flow = await open('grok', { credentials })
    expect(api.grok.getCapabilities).not.toHaveBeenCalled()
    expect(flow.text()).not.toContain('emailPasswordAuth')
    const response = { ...tokens, password: 'dummy', sso_token: 'dummy', sso: 'dummy', 'sso-rw': 'dummy' }
    if (method === 'manual') {
      await choose(flow, 'manualAuth')
      api.grok.exchangeCode.mockResolvedValue(response)
      await generate(flow)
      await exchange(flow, 'code=demo-code&state=pasted')
      expect(api.grok.exchangeCode).toHaveBeenCalledWith({
        session_id: 'sample', state: 'pasted', code: 'demo-code', proxy_id: 9
      })
    } else {
      const validate = method === 'sso' ? api.grok.validateSSOToken : api.grok.refreshGrokToken
      validate.mockResolvedValue(response)
      await submitInput(flow)
      expect(validate).toHaveBeenCalledWith('first', 9)
    }
    expect(api.accounts.applyOAuthCredentials).toHaveBeenCalledWith(37, {
      type: 'oauth', credentials: tokens, extra: { email: tokens.email }
    })
    expectSuccess(flow)
  })
})
