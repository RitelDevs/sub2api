import type { SubscriptionBulkAction } from '@/api/admin/subscriptions'
import type { User, UserSubscription } from '@/types'

export type SubscriptionUser = Pick<User, 'id' | 'email'>
export const MAX_TARGETS = 100
export const MAX_DAYS = 36500
export const DAY_MS = 24 * 60 * 60 * 1000

// Keep the row buttons and the targets of each bulk operation in sync.
export const actions = ['extend', 'reset_quota', 'revoke', 'restore'] as const satisfies readonly SubscriptionBulkAction[]
const allowed: Record<UserSubscription['status'], readonly SubscriptionBulkAction[]> = {
  active: ['extend', 'reset_quota', 'revoke'],
  expired: ['extend'],
  revoked: ['restore'],
  suspended: []
}

export function actionsFor(row: UserSubscription) {
  return allowed[row.status] ?? []
}

export const actionLabels = {
  extend: { label: 'adjust', icon: 'calendar', title: 'adjustSubscription', success: 'subscriptionAdjusted', failure: 'failedToAdjust' },
  reset_quota: { label: 'resetQuota', icon: 'refresh', title: 'resetQuotaTitle', success: 'quotaResetSuccess', failure: 'failedToResetQuota' },
  revoke: { label: 'revoke', icon: 'ban', title: 'revokeSubscription', success: 'subscriptionRevoked', failure: 'failedToRevoke' },
  restore: { label: 'restore', icon: 'refresh', title: 'restoreSubscription', success: 'subscriptionRestored', failure: 'failedToRestore' }
} as const

export function assignmentRequest(users: SubscriptionUser[], batch: boolean, groupId: number | null, days: number | '') {
  if (!users.length) return { error: 'pleaseSelectUser' } as const
  if (!groupId) return { error: 'pleaseSelectGroup' } as const
  if (!days || !Number.isInteger(days) || days < 1 || days > MAX_DAYS) return { error: 'validityDaysRequired' } as const

  const fields = { group_id: groupId, validity_days: days }
  return batch
    ? { request: { ...fields, user_ids: users.map(user => user.id) } }
    : { request: { ...fields, user_id: users[0].id } }
}
