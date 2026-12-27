import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import OpenAITwoFAImport from '../OpenAITwoFAImport.vue'
import { apiClient } from '@/api/client'
import { getCredentialEncryption, initializeCredentialEncryption } from '@/api/admin/credentialEncryption'
import { deleteTwoFALogin, getTwoFALogin, startTwoFALogin } from '@/api/admin/openaiRelogin'
import type { OpenAIReloginCredentials, TwoFALoginJob } from '@/api/admin/openaiRelogin'

vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/api/admin/credentialEncryption', () => ({
  getCredentialEncryption: vi.fn(), initializeCredentialEncryption: vi.fn(),
}))
vi.mock('@/api/admin/openaiRelogin', async original => ({
  ...await original<typeof import('@/api/admin/openaiRelogin')>(),
  startTwoFALogin: vi.fn(), getTwoFALogin: vi.fn(), deleteTwoFALogin: vi.fn(),
}))

enableAutoUnmount(afterEach)
const emails = ['a', 'b', 'c', 'd', 'e'].map(name => `${name}@example.test`)
const input = emails.map((email, i) => `${email}----password-${i}----secret-${i}`).join('\n')
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(yes => { resolve = yes })
  return { promise, resolve }
}
const success = (id: string): TwoFALoginJob => ({ id, status: 'succeeded', credential: { synthetic_account: id } })
async function begin(wrapper: ReturnType<typeof mount>, text = input) {
  await flushPromises()
  await wrapper.get('textarea').setValue(text)
  await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
  await flushPromises()
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getCredentialEncryption).mockResolvedValue({ configured: true, source: 'server_config' })
  vi.mocked(startTwoFALogin).mockImplementation(async entry => ({ id: entry.email, status: 'running' }))
  vi.mocked(getTwoFALogin).mockImplementation(async id => success(id))
  vi.mocked(deleteTwoFALogin).mockResolvedValue()
})

describe('OpenAI initial 2FA import', () => {
  it('imports each account, skips completed rows, and retries creation without logging in again', async () => {
    const importCredential = vi.fn().mockResolvedValueOnce('created').mockRejectedValueOnce(new Error('do not display credential'))
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await begin(wrapper, 'a@example.com----p1----s1\nb@example.com----p2----s2')
    expect(importCredential).toHaveBeenCalledTimes(2)
    expect(startTwoFALogin).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('openaiRelogin.twoFA.states.created')
    expect(wrapper.text()).toContain('openaiRelogin.twoFA.states.importFailed')
    expect(wrapper.text()).not.toContain('do not display credential')
    expect(wrapper.find('textarea').exists()).toBe(false)
    importCredential.mockResolvedValueOnce('created')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(importCredential).toHaveBeenCalledTimes(3)
    expect(startTwoFALogin).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).not.toContain('openaiRelogin.twoFA.retry')
    expect(importCredential.mock.calls[1]?.[2]).toEqual({ email: 'b@example.com', password: 'p2', mfa_secret: 's2' })
    expect(importCredential.mock.calls[2]?.[2]).toEqual({ email: 'b@example.com', password: 'p2', mfa_secret: 's2' })
    expect(wrapper.emitted('busy')).toEqual([[true], [false], [true], [false]])
  })

  it('never imports when login fails, and rejects malformed batch lines before sending anything', async () => {
    const importCredential = vi.fn()
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await begin(wrapper, 'a@example.com----p----s\ninvalid')
    expect(startTwoFALogin).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('invalid')
    vi.mocked(getTwoFALogin).mockResolvedValue({ id: 'a@example.com', status: 'failed' })
    await begin(wrapper, 'a@example.com----p----s')
    expect(importCredential).not.toHaveBeenCalled()
    expect(deleteTwoFALogin).toHaveBeenCalledWith('a@example.com')
  })

  it('resumes a job after a polling failure instead of starting another login', async () => {
    const importCredential = vi.fn().mockResolvedValue('created')
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    vi.mocked(getTwoFALogin).mockRejectedValueOnce(new Error('network failure'))
    await begin(wrapper, 'a@example.com----p----s')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(1)
    expect(importCredential).toHaveBeenCalledTimes(1)
  })

  it('blocks 2FA login and account creation until encryption initialization succeeds', async () => {
    vi.mocked(getCredentialEncryption).mockResolvedValue({ configured: false, source: 'unconfigured' })
    vi.mocked(initializeCredentialEncryption).mockResolvedValue({ configured: true, source: 'local_file' })
    const importCredential = vi.fn().mockResolvedValue('created')
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await flushPromises()
    await wrapper.get('textarea').setValue('a@example.com----password----secret')
    expect(wrapper.get('[data-testid="two-fa-start"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
    expect(startTwoFALogin).not.toHaveBeenCalled()
    expect(importCredential).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="initialize-credential-encryption"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="two-fa-start"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
    await flushPromises()
    expect(importCredential).toHaveBeenCalledTimes(1)
  })
})

describe('mounted 2FA bounded account pipelines', () => {
  it('overlaps exactly three complete pipelines, holds slots through enrollment, and keeps input order', async () => {
    const logins = new Map(emails.map(email => [email, deferred<TwoFALoginJob>()]))
    const imports = new Map(emails.map(email => [email, deferred<void>()]))
    const enrollments = new Map(emails.map(email => [email, deferred<void>()]))
    const events: string[] = []
    let active = 0
    let peak = 0
    vi.mocked(startTwoFALogin).mockImplementation(async entry => {
      active++
      peak = Math.max(peak, active)
      events.push(`login:${entry.email}`)
      return { id: entry.email, status: 'running' }
    })
    vi.mocked(getTwoFALogin).mockImplementation(id => logins.get(id)!.promise)
    const importCredential = vi.fn(async (credential: Record<string, unknown>, email: string, login: OpenAIReloginCredentials) => {
      expect(credential).toEqual({ synthetic_account: email })
      expect(login).toEqual({ email, password: `password-${emails.indexOf(email)}`, mfa_secret: `secret-${emails.indexOf(email)}` })
      events.push(`import:${email}`)
      await imports.get(email)!.promise
      events.push(`enroll:${email}`)
      await enrollments.get(email)!.promise
      active--
      return email === emails[1] ? 'skipped' as const : 'created' as const
    })
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await begin(wrapper)
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    expect(importCredential).not.toHaveBeenCalled()
    expect(wrapper.findAll('li').map(row => row.find('span').text())).toEqual(emails.map((email, i) => `${i + 1}. ${email}`))

    // Complete the second account first. Neither login completion nor import
    // completion alone may release the account's bounded worker slot.
    logins.get(emails[1]!)!.resolve(success(emails[1]!))
    await flushPromises()
    expect(importCredential).toHaveBeenCalledTimes(1)
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    imports.get(emails[1]!)!.resolve()
    await flushPromises()
    expect(events).toContain(`enroll:${emails[1]}`)
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    enrollments.get(emails[1]!)!.resolve()
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(4)
    for (const email of emails) {
      logins.get(email)!.resolve(success(email))
      imports.get(email)!.resolve()
      enrollments.get(email)!.resolve()
    }
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(5)
    expect(importCredential).toHaveBeenCalledTimes(5)
    expect(peak).toBe(3)
    expect(active).toBe(0)
    for (const email of emails) {
      expect(events.indexOf(`login:${email}`)).toBeLessThan(events.indexOf(`import:${email}`))
      expect(events.indexOf(`import:${email}`)).toBeLessThan(events.indexOf(`enroll:${email}`))
    }
    expect(wrapper.findAll('li').map(row => row.find('span').text())).toEqual(emails.map((email, i) => `${i + 1}. ${email}`))
    expect(wrapper.emitted('busy')).toEqual([[true], [false]])
  })

  it('isolates start, provider and import failures without automatically replaying side effects', async () => {
    vi.mocked(startTwoFALogin).mockImplementation(async entry => {
      if (entry.email === emails[0]) throw Error('synthetic start failure')
      return { id: entry.email, status: 'running' }
    })
    vi.mocked(getTwoFALogin).mockImplementation(async id => id === emails[1] ? { id, status: 'failed' } : success(id))
    const importCredential = vi.fn(async (_credential: Record<string, unknown>, email: string) => {
      if (email === emails[2]) throw Error('synthetic enrollment failure')
      return 'created' as const
    })
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await begin(wrapper)
    expect(startTwoFALogin).toHaveBeenCalledTimes(5)
    expect(importCredential.mock.calls.map(call => call[1])).toEqual(expect.arrayContaining(emails.slice(2)))
    expect(importCredential).toHaveBeenCalledTimes(3)
    expect(wrapper.findAll('li').map(row => row.findAll('span')[1]!.text())).toEqual([
      'openaiRelogin.twoFA.states.failed', 'openaiRelogin.twoFA.states.failed',
      'openaiRelogin.twoFA.states.importFailed', 'openaiRelogin.twoFA.states.created', 'openaiRelogin.twoFA.states.created',
    ])
    expect(wrapper.text()).not.toContain('synthetic enrollment failure')
  })

  it('rejects case-insensitive duplicate accounts atomically before any login', async () => {
    const importCredential = vi.fn().mockResolvedValue('created')
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await begin(wrapper, 'A@example.test----p----s\na@example.test----other----secret')
    expect(wrapper.get('[role="alert"]').text()).toContain('invalid')
    expect(startTwoFALogin).not.toHaveBeenCalled()
    expect(importCredential).not.toHaveBeenCalled()
  })

  it('ignores overlapping start clicks while the first batch owns its workers', async () => {
    const login = deferred<TwoFALoginJob>()
    vi.mocked(getTwoFALogin).mockReturnValue(login.promise)
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential: vi.fn().mockResolvedValue('created') } })
    await flushPromises()
    await wrapper.get('textarea').setValue(input)
    const button = wrapper.get('[data-testid="two-fa-start"]')
    const first = button.trigger('click')
    const second = button.trigger('click')
    await Promise.all([first, second])
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    expect(wrapper.emitted('busy')).toEqual([[true]])
    wrapper.unmount()
    login.resolve({ id: 'unused', status: 'failed' })
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
  })

  it.each(['stop', 'unmount'])('%s recovers late start IDs without aborting their POST or starting queued accounts', async action => {
    const starts = new Map(emails.map(email => [email, deferred<TwoFALoginJob>()]))
    vi.mocked(startTwoFALogin).mockImplementation(entry => starts.get(entry.email)!.promise)
    const importCredential = vi.fn().mockResolvedValue('created')
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await begin(wrapper)
    const requests = vi.mocked(startTwoFALogin).mock.calls as unknown as [unknown, { signal?: AbortSignal }?][]
    expect(requests).toHaveLength(3)
    if (action === 'stop') await wrapper.get('button').trigger('click')
    else wrapper.unmount()
    for (const [, request] of requests) expect(request?.signal).toBeUndefined()
    for (const email of emails) starts.get(email)!.resolve({ id: email, status: 'running' })
    await flushPromises()
    expect(getTwoFALogin).not.toHaveBeenCalled()
    expect(importCredential).not.toHaveBeenCalled()
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    expect(vi.mocked(deleteTwoFALogin).mock.calls.map(call => call[0]).sort()).toEqual(emails.slice(0, 3))
  })

  it('clears all polling delays immediately on stop without polling or dequeuing again', async () => {
    vi.useFakeTimers()
    try {
      vi.mocked(getTwoFALogin).mockImplementation(async id => ({ id, status: 'running' }))
      const importCredential = vi.fn().mockResolvedValue('created')
      const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
      await begin(wrapper)
      expect(vi.getTimerCount()).toBe(3)
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(vi.getTimerCount()).toBe(0)
      expect(deleteTwoFALogin).toHaveBeenCalledTimes(3)
      expect(wrapper.emitted('busy')).toEqual([[true], [false]])
      await vi.advanceTimersByTimeAsync(3000)
      expect(getTwoFALogin).toHaveBeenCalledTimes(3)
      expect(startTwoFALogin).toHaveBeenCalledTimes(3)
      expect(importCredential).not.toHaveBeenCalled()
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each(['stop', 'unmount'])('%s propagates cancellation through active imports and keeps queued rows untouched', async action => {
    const imports = deferred<'created'>()
    const importCredential = vi.fn().mockReturnValue(imports.promise)
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential } })
    await begin(wrapper)
    expect(importCredential).toHaveBeenCalledTimes(3)
    if (action === 'stop') await wrapper.get('button').trigger('click')
    else wrapper.unmount()
    for (const call of importCredential.mock.calls) expect((call[3] as AbortSignal).aborted).toBe(true)
    imports.resolve('created')
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    expect(importCredential).toHaveBeenCalledTimes(3)
  })
})

describe('mounted 2FA ownership fences', () => {
  it('retains live polling-failed jobs inside the three-slot budget through explicit Retry', async () => {
    const live = new Set<string>()
    let peak = 0
    vi.mocked(startTwoFALogin).mockImplementation(async entry => {
      expect(live.has(entry.email)).toBe(false)
      live.add(entry.email)
      peak = Math.max(peak, live.size)
      return { id: entry.email, status: 'running' }
    })
    vi.mocked(deleteTwoFALogin).mockImplementation(async id => { live.delete(id) })
    vi.mocked(getTwoFALogin).mockRejectedValue(Error('synthetic polling transport failure'))
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential: vi.fn().mockResolvedValue('created') } })
    await begin(wrapper)
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    expect(live.size).toBe(3)
    expect(wrapper.emitted('busy')).toEqual([[true]])
    // A failed read does not prove the detached backend job has terminated.
    await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(3)
    expect(getTwoFALogin).toHaveBeenCalledTimes(6)
    vi.mocked(getTwoFALogin).mockImplementation(async id => success(id))
    await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
    await flushPromises()
    expect(startTwoFALogin).toHaveBeenCalledTimes(5)
    expect(live.size).toBe(0)
    expect(peak).toBe(3)
  })

  it('keeps Stop busy through deferred DELETEs and admits Retry only after retirement', async () => {
    vi.useFakeTimers()
    try {
      const deletions = new Map(emails.map(email => [email, deferred<void>()]))
      const live = new Set<string>()
      let peak = 0
      vi.mocked(startTwoFALogin).mockImplementation(async entry => {
        expect(live.has(entry.email)).toBe(false)
        live.add(entry.email);peak = Math.max(peak, live.size)
        return { id: entry.email, status: 'running' }
      })
      vi.mocked(getTwoFALogin).mockImplementation(async id => ({ id, status: 'running' }))
      vi.mocked(deleteTwoFALogin).mockImplementation(async id => { await deletions.get(id)!.promise;live.delete(id) })
      const wrapper = mount(OpenAITwoFAImport, { props: { importCredential: vi.fn().mockResolvedValue('created') } })
      await begin(wrapper)
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(deleteTwoFALogin).toHaveBeenCalledTimes(3)
      expect(wrapper.find('[data-testid="two-fa-start"]').exists()).toBe(false)
      expect(wrapper.emitted('busy')).toEqual([[true]])
      expect(live.size).toBe(3)
      deletions.get(emails[0]!)!.resolve()
      await flushPromises()
      expect(wrapper.find('[data-testid="two-fa-start"]').exists()).toBe(false)
      expect(startTwoFALogin).toHaveBeenCalledTimes(3)
      for (const deletion of deletions.values()) deletion.resolve()
      await flushPromises()
      expect(live.size).toBe(0)
      expect(wrapper.emitted('busy')).toEqual([[true], [false]])
      vi.mocked(getTwoFALogin).mockImplementation(async id => success(id))
      await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
      await flushPromises()
      expect(startTwoFALogin).toHaveBeenCalledTimes(8)
      expect(live.size).toBe(0)
      expect(peak).toBe(3)
      wrapper.unmount()
    } finally { vi.useRealTimers() }
  })

  it.each([503, 404])('fences failed DELETE (%i) across Retry and refuses reset until cleanup is confirmed', async status => {
    vi.useFakeTimers()
    try {
      vi.mocked(getTwoFALogin).mockImplementation(async id => ({ id, status: 'running' }))
      vi.mocked(deleteTwoFALogin).mockRejectedValue({ status })
      const wrapper = mount(OpenAITwoFAImport, { props: { importCredential: vi.fn().mockResolvedValue('created') } })
      await begin(wrapper)
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(deleteTwoFALogin).toHaveBeenCalledTimes(3)
      expect(wrapper.findAll('button').at(-1)!.attributes('disabled')).toBeDefined()
      await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
      await flushPromises()
      expect(deleteTwoFALogin).toHaveBeenCalledTimes(6)
      expect(startTwoFALogin).toHaveBeenCalledTimes(3)
      expect(getTwoFALogin).toHaveBeenCalledTimes(3)
      expect(wrapper.findAll('button').at(-1)!.attributes('disabled')).toBeDefined()
      vi.mocked(deleteTwoFALogin).mockResolvedValue()
      vi.mocked(getTwoFALogin).mockImplementation(async id => success(id))
      await wrapper.get('[data-testid="two-fa-start"]').trigger('click')
      await flushPromises()
      expect(startTwoFALogin).toHaveBeenCalledTimes(8)
      expect(wrapper.text()).not.toContain('openaiRelogin.twoFA.states.failed')
      wrapper.unmount()
    } finally { vi.useRealTimers() }
  })

  it('recovers accepted start IDs through real Axios after Stop and waits for deferred retirement', async () => {
    const actual = await vi.importActual<typeof import('@/api/admin/openaiRelogin')>('@/api/admin/openaiRelogin')
    const adapterBefore = apiClient.defaults.adapter
    const responses: { config: InternalAxiosRequestConfig; gate: ReturnType<typeof deferred<void>>; email: string }[] = []
    const retirement = deferred<void>()
    const live = new Set<string>()
    const adapter: AxiosAdapter = async config => {
      const { email } = JSON.parse(config.data)
      live.add(email)
      const gate = deferred<void>()
      responses.push({ config, gate, email })
      await gate.promise
      // Use the real Axios dispatch/cancellation machinery. On the reviewed
      // implementation an aborted signal discards this accepted start ID.
      return { config, status: 202, statusText: 'Accepted', headers: {}, data: { code: 0, data: { id: email, status: 'running' } } }
    }
    apiClient.defaults.adapter = adapter
    vi.mocked(startTwoFALogin).mockImplementation(actual.startTwoFALogin)
    vi.mocked(deleteTwoFALogin).mockImplementation(async id => { await retirement.promise;live.delete(id) })
    const wrapper = mount(OpenAITwoFAImport, { props: { importCredential: vi.fn().mockResolvedValue('created') } })
    try {
      await begin(wrapper)
      expect(responses).toHaveLength(3)
      await wrapper.get('button').trigger('click')
      await flushPromises()
      for (const response of responses) response.gate.resolve()
      await flushPromises()
      expect(deleteTwoFALogin).toHaveBeenCalledTimes(3)
      expect(vi.mocked(deleteTwoFALogin).mock.calls.map(call => call[0]).sort()).toEqual(emails.slice(0, 3))
      expect(live.size).toBe(3)
      expect(wrapper.find('[data-testid="two-fa-start"]').exists()).toBe(false)
      expect(getTwoFALogin).not.toHaveBeenCalled()
      retirement.resolve()
      await flushPromises()
      expect(live.size).toBe(0)
      expect(startTwoFALogin).toHaveBeenCalledTimes(3)
      expect(wrapper.emitted('busy')).toEqual([[true], [false]])
    } finally {
      retirement.resolve()
      for (const response of responses) response.gate.resolve()
      wrapper.unmount()
      await flushPromises()
      apiClient.defaults.adapter = adapterBefore
    }
  })
})
