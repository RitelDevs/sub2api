// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { post, put } = vi.hoisted(() => ({
  post: vi.fn(),
  put: vi.fn(),
}))

vi.mock('@/api/client', () => ({
  apiClient: {
    post,
    put,
  },
}))

import {
  batchUpdateLimits,
  bindUserAuthIdentity,
  update,
  updateBalance,
  type AdminBindAuthIdentityRequest,
  type AdminBoundAuthIdentity,
  type BatchUpdateUserLimitsRequest,
  type BatchUpdateUserLimitsResponse,
} from '@/api/admin/users'

describe('admin balance requests', () => {
  it.each([
    ['subtract', true, { reverse_affiliate_rebate: true }],
    ['subtract', false, { reverse_affiliate_rebate: false }],
    ['subtract', undefined, {}],
    ['add', false, {}],
    ['set', true, {}],
  ] as const)('sends only an explicit refund choice for %s (%s)', async (operation, reverse, expected) => {
    post.mockResolvedValueOnce({ data: { id: 9 } })
    await updateBalance(9, 2, operation, 'reviewed', reverse)
    expect(post.mock.lastCall).toStrictEqual(['/admin/users/9/balance', {
      balance: 2, operation, notes: 'reviewed', ...expected,
    }])
  })
})

describe('admin users api auth identity binding', () => {
  beforeEach(() => {
    post.mockReset()
    put.mockReset()
  })

  it('posts the backend-compatible auth identity bind payload and returns the backend response shape', async () => {
    const payload: AdminBindAuthIdentityRequest = {
      provider_type: 'wechat',
      provider_key: 'wechat-main',
      provider_subject: 'union-123',
      metadata: { source: 'admin-repair' },
      channel: {
        channel: 'open',
        channel_app_id: 'wx-open',
        channel_subject: 'openid-123',
        metadata: { scene: 'migration' },
      },
    }

    const response: AdminBoundAuthIdentity = {
      user_id: 9,
      provider_type: 'wechat',
      provider_key: 'wechat-main',
      provider_subject: 'union-123',
      verified_at: '2026-04-22T00:00:00Z',
      issuer: null,
      metadata: { source: 'admin-repair' },
      created_at: '2026-04-22T00:00:00Z',
      updated_at: '2026-04-22T00:00:00Z',
      channel: {
        channel: 'open',
        channel_app_id: 'wx-open',
        channel_subject: 'openid-123',
        metadata: { scene: 'migration' },
        created_at: '2026-04-22T00:00:00Z',
        updated_at: '2026-04-22T00:00:00Z',
      },
    }
    post.mockResolvedValue({ data: response })

    const result = await bindUserAuthIdentity(9, payload)

    expect(post).toHaveBeenCalledWith('/admin/users/9/auth-identities', payload)
    expect(result).toEqual(response)
  })

  it('posts batch limit updates once with only the supplied limit fields', async () => {
    const request: BatchUpdateUserLimitsRequest = {
      user_ids: [4, 7],
      all: false,
      rpm_limit: 0,
    }
    post.mockResolvedValue({ data: { affected: 2 } satisfies BatchUpdateUserLimitsResponse })

    const result = await batchUpdateLimits(request)

    expect(post).toHaveBeenCalledWith('/admin/users/batch-limits', request)
    expect(result).toEqual({ affected: 2 })
  })

  it('uses the existing user management update endpoint with only status and audit reason', async () => {
    const user = { id: 306, status: 'active' }
    put.mockResolvedValue({ data: user })
    expect(await update(306, { status: 'active', reason: 'reviewed disable source' })).toEqual(user)
    expect(put).toHaveBeenCalledTimes(1)
    expect(put).toHaveBeenCalledWith('/admin/users/306', { status: 'active', reason: 'reviewed disable source' })
    expect(post).not.toHaveBeenCalled()
  })
})
