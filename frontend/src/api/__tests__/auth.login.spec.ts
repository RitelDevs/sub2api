import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isTotp2FARequired, login } from '../auth'

const post = vi.hoisted(() => vi.fn())
vi.mock('../client', () => ({ apiClient: { post } }))

describe('login', () => {
  beforeEach(() => {
    localStorage.clear()
    post.mockReset()
  })

  it('stores no session while the second factor is still required', async () => {
    post.mockResolvedValue({ data: { requires_2fa: true, temp_token: 'temp-123' } })
    const response = await login({ email: 'a@example.test', password: 'x' })
    expect(isTotp2FARequired(response)).toBe(true)
    expect(localStorage.length).toBe(0)
  })

  it('stores the session when no second factor is required', async () => {
    post.mockResolvedValue({ data: { access_token: 'token-1', user: { id: 1 } } })
    const response = await login({ email: 'a@example.test', password: 'x' })
    expect(isTotp2FARequired(response)).toBe(false)
    expect(localStorage.getItem('auth_token')).toBe('token-1')
  })
})
