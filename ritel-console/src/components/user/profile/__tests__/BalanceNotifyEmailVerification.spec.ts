import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import BalanceNotifyEmailVerification from '../BalanceNotifyEmailVerification.vue'
import BalanceNotifyRecipients from '../BalanceNotifyRecipients.vue'

const api = vi.hoisted(() => ({ sendNotifyEmailCode: vi.fn(), verifyNotifyEmail: vi.fn(), toggleNotifyEmail: vi.fn(), removeNotifyEmail: vi.fn() }))
const auth = vi.hoisted(() => ({ user: { id: 7 }, refreshUserIfCurrent: vi.fn() }))
const app = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/user', () => api)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  api.sendNotifyEmailCode.mockResolvedValue({})
})
afterEach(() => vi.useRealTimers())

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { resolve, promise }
}

async function mountRecipients(...emails: string[]) {
  const wrapper = mount(BalanceNotifyRecipients, {
    props: { owner: 7, entries: [{ email: 'saved@example.org', verified: false, disabled: false }], primaryEmail: '' },
    global: { stubs: { teleport: true } }
  })
  wrapper.get('details').element.setAttribute('open', '')
  await vi.advanceTimersByTimeAsync(0) // Flush the native details toggle event.
  if (emails.length > 0) await wrapper.setProps({ entries: [] })
  for (const email of emails) {
    await wrapper.get('input[type=email]').setValue(email)
    await wrapper.get('form').trigger('submit')
  }
  const rows = () => wrapper.findAll('[data-testid="pending-recipient"]')
  const pending = () => rows().map(row => row.get('strong').text())
  return { wrapper, rows, pending }
}

describe('Balance notification email verification', () => {
  it('keeps separate server cooldowns for saved and pending addresses', async () => {
    api.sendNotifyEmailCode.mockResolvedValueOnce({ countdown: 125 }).mockResolvedValueOnce({ countdown: 142 })
    const { wrapper, rows } = await mountRecipients()
    const existing = wrapper.get('li')
    await existing.get('.btn-secondary').trigger('click')
    await wrapper.get('input[type=email]').setValue('new@example.org')
    await wrapper.get('form').trigger('submit')
    await rows()[0].get('.btn-secondary').trigger('click')
    await flushPromises()
    expect(existing.text()).toContain('125s')
    expect(wrapper.text()).toContain('142s')
    expect(api.sendNotifyEmailCode.mock.calls).toEqual([['saved@example.org'], ['new@example.org']])
    await vi.advanceTimersByTimeAsync(125000)
    expect(existing.text()).toContain('auth.resendCode')
    expect(wrapper.text()).toContain('17s')
  })

  it('reopens a cancelled saved verification without resending', async () => {
    api.sendNotifyEmailCode.mockResolvedValueOnce({ countdown: 120 })
    const { wrapper } = await mountRecipients()
    const row = wrapper.getComponent(BalanceNotifyEmailVerification)
    await row.get('button').trigger('click')
    await flushPromises()
    await row.get('input').setValue('123')
    await row.get('.btn-ghost').trigger('click')
    await vi.advanceTimersByTimeAsync(5000)
    await row.get('button').trigger('click')
    await flushPromises()
    expect(row.text()).toContain('115s')
    expect(row.get<HTMLInputElement>('input[maxlength="6"]').element.value).toBe('123')
    expect(api.sendNotifyEmailCode).toHaveBeenCalledOnce()
  })

  it.each([true, false])('accepts an existing code on a server cooldown (saved=%s)', async saved => {
    api.sendNotifyEmailCode.mockRejectedValueOnce({ status: 429, metadata: { retry_after: '110' } })
    const { wrapper } = saved ? await mountRecipients() : await mountRecipients('new@example.org')
    const row = wrapper.getComponent(BalanceNotifyEmailVerification)
    const address = saved ? 'saved@example.org' : 'new@example.org'
    await row.get('button').trigger('click')
    await flushPromises()
    expect(row.text()).toContain('110s')
    expect(row.get('.btn-secondary').attributes('disabled')).toBeDefined()
    expect(app.showSuccess).not.toHaveBeenCalled()
    await row.get('input[maxlength="6"]').setValue('123456')
    await row.get('.btn-tonal').trigger('click')
    await flushPromises()
    expect(api.verifyNotifyEmail).toHaveBeenCalledWith(address, '123456')
    expect(row.emitted('verified')).toEqual([[address]])
    expect(auth.refreshUserIfCurrent).toHaveBeenCalledWith(7)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['remove', 'unmount', 'saved'])('ignores late delivery after %s', async action => {
    const request = deferred()
    api.sendNotifyEmailCode.mockReturnValueOnce(request.promise)
    const { wrapper } = action === 'saved' ? await mountRecipients() : await mountRecipients('new@example.org')
    const row = wrapper.getComponent(BalanceNotifyEmailVerification)
    await row.get('button').trigger('click')
    if (action === 'remove') await row.get('.btn-danger').trigger('click')
    else wrapper.unmount()
    request.resolve()
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
    expect(app.showSuccess).not.toHaveBeenCalled()
  })

  it('rejects duplicate recipients and retries a failed refresh without repeating a removal', async () => {
    const { wrapper } = await mountRecipients()
    await wrapper.get('input[type=email]').setValue('SAVED@example.org')
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined()
    await wrapper.get('li [role=switch]').trigger('click')
    await flushPromises()
    expect(api.toggleNotifyEmail).toHaveBeenCalledWith('saved@example.org', true)
    auth.refreshUserIfCurrent.mockRejectedValueOnce(Error('offline'))
    await wrapper.get('li .btn-danger').trigger('click')
    expect(api.removeNotifyEmail).not.toHaveBeenCalled()
    await wrapper.get('[role=dialog] .btn-danger').trigger('click')
    await flushPromises()
    expect(api.removeNotifyEmail).toHaveBeenCalledWith('saved@example.org')
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(api.removeNotifyEmail).toHaveBeenCalledOnce()
  })

  it.each([0, 1])('removes only verified addresses when request %i finishes first', async first => {
    const emails = ['first@example.org', 'second@example.org', 'third@example.org']
    const requests = [deferred(), deferred()]
    api.verifyNotifyEmail.mockImplementation((email: string) => requests[emails.indexOf(email)].promise)
    const { wrapper, pending, rows } = await mountRecipients(...emails)
    expect(wrapper.find('input[type=email]').exists()).toBe(false)
    for (const row of rows()) await row.get('button').trigger('click')
    await flushPromises()
    for (const row of rows()) await row.get('input').setValue('123456')
    for (const row of rows().slice(0, 2)) await row.get('.btn-tonal').trigger('click')
    expect(api.verifyNotifyEmail.mock.calls).toEqual(emails.slice(0, 2).map(email => [email, '123456']))
    requests[first].resolve()
    await flushPromises()
    expect(pending()).toEqual(emails.filter((_, i) => i !== first))
    requests[1 - first].resolve()
    await flushPromises()
    expect(pending()).toEqual([emails[2]])
    expect(rows()[0].get<HTMLInputElement>('input').element.value).toBe('123456')
    expect(auth.refreshUserIfCurrent).toHaveBeenCalledTimes(2)
  })
})
