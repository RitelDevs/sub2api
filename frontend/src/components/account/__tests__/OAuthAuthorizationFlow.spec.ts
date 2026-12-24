import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OAuthAuthorizationFlow from '../OAuthAuthorizationFlow.vue'

const capabilities = vi.hoisted(() => vi.fn())
const copy = vi.hoisted(() => vi.fn())
vi.mock('@/api/admin', () => ({ adminAPI: { grok: { getCapabilities: capabilities } } }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy, copied: false }) }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: { count: number }) => params ? `${key} ${params.count}` : key })
}))

type Flow = InstanceType<typeof OAuthAuthorizationFlow>
const mountFlow = (props: Partial<Flow['$props']> = {}) => mount(OAuthAuthorizationFlow, {
  props: { addMethod: 'oauth', showCookieOption: false, ...props }
})

async function choose(wrapper: VueWrapper, key: string) {
  const option = wrapper.findAll('[role="radio"]').find(node => node.text().endsWith(`.${key}`))!
  await option.trigger('click')
}

beforeEach(() => vi.resetAllMocks())

describe('OAuth authorization inputs', () => {
  it('preserves raw cookie input, limits batch hints and keeps help until reset', async () => {
    const flow = mountFlow({ showCookieOption: true })
    await choose(flow, 'cookieAutoAuth')
    const raw = '  first  \n \n second  '
    await flow.get('textarea').setValue(raw)
    expect(flow.get('textarea').attributes('placeholder')).toMatch(/sessionKeyPlaceholderSingle$/)
    expect(flow.text()).not.toContain('keysCount')
    await flow.setProps({ allowMultiple: true })
    expect(flow.text()).toContain('keysCount 2')
    expect(flow.text()).toContain('batchCreateAccounts 2')
    await flow.get('button[aria-label="consoleFields.help"]').trigger('click')
    expect(flow.findAll('ol li')).toHaveLength(6)
    await choose(flow, 'manualAuth')
    await choose(flow, 'cookieAutoAuth')
    expect(flow.findAll('ol li')).toHaveLength(6)
    await flow.setProps({ showHelp: false })
    expect(flow.find('ol').exists()).toBe(false)
    await flow.get('.btn-primary').trigger('click')
    expect(flow.emitted('cookie-auth')).toEqual([[raw]])
    expect(flow.emitted('update:inputMethod')).toEqual([['cookie'], ['manual'], ['cookie']])
  })

  it('shares the refresh draft but dispatches mobile and regular validation separately', async () => {
    const flow = mountFlow({ platform: 'openai', showRefreshTokenOption: true, showMobileRefreshTokenOption: true })
    await choose(flow, 'refreshTokenAuth')
    const raw = '  first \n\n second  '
    await flow.get('textarea').setValue(raw)
    expect(flow.text()).toContain('batchCreateAccounts 2')
    await flow.get('.btn-primary').trigger('click')
    await choose(flow, 'mobileRefreshTokenAuth')
    expect(flow.get('textarea').element.value).toBe(raw)
    await flow.get('.btn-primary').trigger('click')
    expect(flow.emitted('validate-refresh-token')).toEqual([[raw.trim()]])
    expect(flow.emitted('validate-mobile-refresh-token')).toEqual([[raw.trim()]])
    await flow.setProps({ excelOauth: true, loading: true, error: 'first\nsecond' })
    expect(flow.text()).toContain('excelRefreshTokenDesc')
    expect(flow.get('.badge-danger').text()).toBe('first\nsecond')
    expect(flow.get('.btn-primary').attributes('disabled')).toBeDefined()
    await flow.setProps({ loading: false })
    await flow.get('textarea').setValue('   ')
    expect(flow.get('.btn-primary').attributes('disabled')).toBeDefined()
  })

  it('keeps the session and identity draft separate from PAT and counts multiline JSON once', async () => {
    const flow = mountFlow({
      platform: 'openai', showCodexSessionImportOption: true, showAgentIdentityOption: true, showCodexPatOption: true
    })
    await choose(flow, 'codexSessionAuth')
    await flow.get('textarea').setValue('first\nsecond')
    expect(flow.text()).toContain('keysCount 2')
    const json = '  {\n  "sample": true\n}  '
    await flow.get('textarea').setValue(json)
    expect(flow.text()).not.toContain('keysCount')
    await choose(flow, 'agentIdentityAuth')
    expect(flow.get('textarea').element.value).toBe(json)
    expect(flow.text()).toContain('agentIdentityHint')
    await flow.get('.btn-primary').trigger('click')
    expect(flow.emitted('import-codex-session')).toEqual([[json.trim()]])
    await choose(flow, 'codexPatAuth')
    expect(flow.get('textarea').element.value).toBe('')
    await flow.get('textarea').setValue('  sample  ')
    await flow.get('.btn-primary').trigger('click')
    expect(flow.emitted('import-codex-pat')).toEqual([['sample']])
  })

  it('only offers Grok password input after an explicit capability and never overwrites typed content', async () => {
    capabilities.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce({ password_auth_enabled: true })
    const flow = mountFlow({ platform: 'openai', showEmailPasswordOption: true })
    expect(capabilities).not.toHaveBeenCalled()
    await flow.setProps({ platform: 'grok' })
    await flushPromises()
    expect(flow.text()).not.toContain('emailPasswordAuth')
    await flow.setProps({ showEmailPasswordOption: false })
    await flow.setProps({ showEmailPasswordOption: true, initialEmailPassword: 'example----' })
    await flushPromises()
    await choose(flow, 'emailPasswordAuth')
    const input = flow.get('textarea')
    expect(input.attributes('autocomplete')).toBe('off')
    expect(input.attributes('spellcheck')).toBe('false')
    expect(input.element.value).toBe('example----')
    const raw = ' x----sample\nignored\ny----placeholder  '
    await input.setValue(raw)
    await flow.setProps({ initialEmailPassword: 'changed----' })
    expect(flow.text()).toContain('keysCount 2')
    await flow.get('.btn-primary').trigger('click')
    expect(flow.emitted('authorize-password')).toEqual([[raw]])
    await flow.setProps({ showEmailPasswordOption: false })
    expect(flow.emitted('update:inputMethod')?.at(-1)).toEqual(['manual'])
    expect(flow.text()).not.toContain('emailPasswordAuth')
  })

  it('ignores an outdated capability result after the password option is turned off and back on', async () => {
    let finish!: (value: { password_auth_enabled: boolean }) => void
    capabilities.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ password_auth_enabled: false })
    const flow = mountFlow({ platform: 'grok', showEmailPasswordOption: true })
    await flow.setProps({ showEmailPasswordOption: false })
    await flow.setProps({ showEmailPasswordOption: true })
    await flushPromises()
    finish({ password_auth_enabled: true })
    await flushPromises()
    expect(flow.text()).not.toContain('emailPasswordAuth')
    expect(flow.find('[role="radiogroup"]').exists()).toBe(false)
    flow.unmount()
  })

  it('resets hidden drafts, help and the current method through the public parent interface', async () => {
    const child = ref<Flow | null>(null)
    const host = mount(defineComponent({
      setup: () => () => h(OAuthAuthorizationFlow, {
        ref: child, addMethod: 'oauth', initialInputMethod: 'cookie', initialEmailPassword: 'example----'
      })
    }))
    await host.get('textarea').setValue('demo')
    await host.get('button[aria-label="consoleFields.help"]').trigger('click')
    await host.get('[role="radio"][aria-checked="true"]').trigger('keydown', { key: 'ArrowLeft' })
    await host.get('textarea').setValue('sample-code')
    expect(child.value?.sessionKey).toBe('demo')
    expect(child.value?.authCode).toBe('sample-code')
    child.value?.reset()
    await nextTick()
    expect(child.value?.inputMethod).toBe('cookie')
    expect(child.value?.authCode).toBe('')
    expect(child.value?.sessionKey).toBe('')
    expect(child.value?.emailPassword).toBe('')
    expect(host.find('ol').exists()).toBe(false)
    expect(host.get('textarea').element.value).toBe('')
    host.unmount()
  })

  it('exposes the callback to its parent and clears only code and state on regeneration', async () => {
    const child = ref<Flow | null>(null)
    const url = 'https://example.invalid/sample'
    const generated = vi.fn()
    const host = mount(defineComponent({
      setup: () => () => h(OAuthAuthorizationFlow, {
        ref: child, addMethod: 'oauth', authUrl: url, platform: 'gemini', showCookieOption: false,
        onGenerateUrl: generated
      })
    }))
    expect(host.text()).not.toContain('manualAuth')
    expect(host.text()).toContain('stateWarningTitle')
    await host.get('input:not([readonly])').setValue('demo-project')
    await host.get('textarea').setValue('code=abc%2Bdef&state=sample%2Bstate')
    expect(child.value?.authCode).toBe('abc+def')
    expect(child.value?.oauthState).toBe('sample+state')
    await host.get('button[title="Copy URL"]').trigger('click')
    expect(copy).toHaveBeenCalledWith(url, 'URL copied to clipboard')
    await host.get('button.theme-action-link').trigger('click')
    expect(generated).toHaveBeenCalledOnce()
    expect(child.value?.authCode).toBe('')
    expect(child.value?.oauthState).toBe('')
    expect(child.value?.projectId).toBe('demo-project')
    child.value?.reset()
    await nextTick()
    expect(host.get('input:not([readonly])').element).toHaveProperty('value', '')
    host.unmount()
  })

  it('keeps Claude input verbatim and only shows the proxy warning when requested', async () => {
    const flow = mountFlow()
    const raw = '?code=alpha&state=beta'
    await flow.get('textarea').setValue(raw)
    expect(flow.get('textarea').element.value).toBe(raw)
    expect(flow.text()).toContain('proxyWarning')
    await flow.setProps({ showProxyWarning: false })
    expect(flow.text()).not.toContain('proxyWarning')
  })

  it('uses Excel instructions without a legacy login selector and accepts the official callback', async () => {
    expect(mountFlow({ platform: 'anthropic' }).text()).not.toContain('excelLoginHint')
    const flow = mountFlow({ platform: 'openai', excelOauth: true })
    expect(flow.text()).toContain('excelLoginHint')
    expect(flow.find('select').exists()).toBe(false)
    await flow.findAll('button').find(button => button.text().includes('generateAuthUrl'))!.trigger('click')
    expect(flow.emitted('generate-url')?.at(-1)).toEqual([])
    await flow.findAll('textarea').at(-1)!.setValue('https://bps.openai.com/auth/callback?code=test-code&state=bps.test.PC')
    expect((flow.vm as unknown as { oauthState: string }).oauthState).toBe('bps.test.PC')
    expect((flow.vm as unknown as { authCode: string }).authCode).toBe('test-code')
  })
})
