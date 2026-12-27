import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import AccountActionMenu from '../AccountActionMenu.vue'
import type { Account } from '@/types'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

enableAutoUnmount(afterEach)

function mountInline(overrides: Partial<Account>) {
  const account = { id: 1, name: 'test-account', platform: 'openai', type: 'oauth', status: 'active', parent_account_id: null, ...overrides } as Account
  const wrapper = mount(AccountActionMenu, { props: { inline: true, account }, global: { stubs: { Icon: true } } })
  const button = (label: string) => wrapper.findAll('button').find(button => button.text() === label)
  return { account, wrapper, button }
}

const credentialActions = ['admin.accounts.reAuthorize', 'admin.accounts.refreshToken', 'admin.accounts.setPrivacy']
const duplicate = 'admin.accounts.duplicateAccount'
const sparkShadow = 'admin.accounts.createSparkShadow'

describe('AccountActionMenu actions', () => {
  it('renders all eligible actions in place and emits the existing operations', async () => {
    const { account, wrapper, button } = mountInline({ status: 'error' })
    const actions = [
      ['admin.accounts.testConnection', 'test'], ['admin.accounts.viewStats', 'stats'],
      ['admin.scheduledTests.schedule', 'schedule'], ['admin.accounts.pelicanTest.menu', 'iq-test'],
      ['admin.accounts.reAuthorize', 'reauth'], ['admin.accounts.refreshToken', 'refresh-token'],
      [sparkShadow, 'create-spark-shadow'], ['admin.accounts.setPrivacy', 'set-privacy'],
      ['admin.accounts.recoverState', 'recover-state'], ['common.delete', 'delete']
    ]
    for (const [label, event] of actions) {
      expect(button(label), label).toBeTruthy()
      await button(label)!.trigger('click')
      expect(wrapper.emitted(event)?.[0]).toEqual([account])
    }
    expect(wrapper.findAll('button')).toHaveLength(actions.length)
  })

  it('emits duplicate with the account', async () => {
    const { account, wrapper, button } = mountInline({ platform: 'anthropic', type: 'apikey' })
    await button(duplicate)!.trigger('click')
    expect(wrapper.emitted('duplicate')).toEqual([[account]])
  })

  // OAuth and setup tokens rotate, so those accounts cannot be duplicated; shadows own no credentials.
  it.each<[string, Partial<Account>, string[], string[]]>([
    ['anthropic API key', { platform: 'anthropic', type: 'apikey' }, [duplicate], [sparkShadow]],
    ['OpenAI OAuth parent', {}, [sparkShadow, 'admin.accounts.reAuthorize', 'admin.accounts.setPrivacy'], [duplicate]],
    ['OpenAI setup-token', { type: 'setup-token' }, [], [duplicate]],
    ['OpenAI OAuth shadow', { parent_account_id: 42 }, ['common.delete'], [duplicate, sparkShadow, ...credentialActions]],
    ['antigravity OAuth', { platform: 'antigravity' }, [], [sparkShadow]]
  ])('offers the right actions for an %s account', (_kind, overrides, shown, hidden) => {
    const { wrapper } = mountInline(overrides)
    const labels = wrapper.findAll('button').map(button => button.text())
    expect(labels).toEqual(expect.arrayContaining(shown))
    for (const label of hidden) expect(labels).not.toContain(label)
  })
})
