import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import { register, sendVerifyCode } from '../auth'
import { apiClient } from '../client'

const mode = vi.hoisted(() => ({ central: false }))
vi.mock('@/utils/accountConfig', () => ({ get centralAccountEnabled() { return mode.central } }))
vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))
const adapter = apiClient.defaults.adapter
const request = {
  email: 'user@example.com', password: 'test-password', supplier_invite_token: 'Case-Sensitive',
  invitation_code: 'ONE', aff_code: 'FRIEND', promo_code: 'SAVE',
}

afterEach(() => {
  apiClient.defaults.adapter = adapter
  mode.central = false
  localStorage.clear()
  vi.useRealTimers()
})

it('limits native mail to email and proof, and takes supplier identity from the registration response', async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const auth = useAuthStore()
  const calls: unknown[] = []
  apiClient.defaults.adapter = async config => {
    const path = new URL(apiClient.getUri(config), location.origin).pathname
    calls.push([config.method, path, JSON.parse(config.data)])
    const data = path.endsWith('/register')
      ? { access_token: 'access', user: { id: 1, supplier_id: 7 } }
      : { countdown: 60 }
    return { config, status: 200, statusText: 'OK', headers: {}, data: { code: 0, data } }
  }
  const draft = { ...request, turnstile_token: 'proof' }
  await sendVerifyCode(draft)
  await auth.register({ ...request, verify_code: '123456' })
  expect(calls).toEqual([
    ['post', '/api/v1/auth/send-verify-code', { email: request.email, turnstile_token: 'proof' }],
    ['post', '/api/v1/auth/register', { ...request, verify_code: '123456' }],
  ])
  expect(auth.user?.supplier_id).toBe(7)
  expect(localStorage.getItem('auth_user')).not.toContain(request.supplier_invite_token)
})

it('rejects native registration and email challenges before any central-account request', async () => {
  mode.central = true
  setActivePinia(createPinia())
  const post = vi.spyOn(apiClient, 'post')
  try {
    await expect(useAuthStore().register(request)).rejects.toThrow('account center')
    await expect(register(request)).rejects.toThrow('account center')
    await expect(sendVerifyCode(request)).rejects.toThrow('account center')
    expect(post).not.toHaveBeenCalled()
  } finally {
    post.mockRestore()
  }
})
