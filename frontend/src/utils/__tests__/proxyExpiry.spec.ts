// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { daysUntil, proxyExpiryBadgeClass, proxyExpiryLabelKey } from '../proxyExpiry'

// 固定「现在」,按天数构造确定输入:isoInDays(n) 距今正好 n 天
const NOW = new Date('2026-06-02T00:00:00Z')
const DAY = 86400000
const atOffset = (ms: number): string => new Date(NOW.getTime() + ms).toISOString()
const isoInDays = (n: number): string => atOffset(n * DAY)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('daysUntil', () => {
  it('返回距今整天数', () => {
    expect(daysUntil(isoInDays(10))).toBe(10)
    expect(daysUntil(isoInDays(-3))).toBe(-3)
  })
})

describe('proxyExpiryBadgeClass', () => {
  it('过期或 ≤3 天为 danger，4–7 天为 warning，>7 天为 gray（含边界）', () => {
    expect(proxyExpiryBadgeClass(isoInDays(30), 'expired')).toBe('badge badge-danger')
    expect(proxyExpiryBadgeClass(isoInDays(2), 'active')).toBe('badge badge-danger')
    expect(proxyExpiryBadgeClass(isoInDays(3), 'active')).toBe('badge badge-danger')
    expect(proxyExpiryBadgeClass(isoInDays(5), 'active')).toBe('badge badge-warning')
    expect(proxyExpiryBadgeClass(isoInDays(7), 'active')).toBe('badge badge-warning')
    expect(proxyExpiryBadgeClass(isoInDays(30), 'active')).toBe('text-gray-500')
  })
})

describe('proxyExpiryLabelKey', () => {
  it('status=expired → expired key', () => {
    expect(proxyExpiryLabelKey(isoInDays(30), 'expired')).toEqual({ key: 'admin.proxies.expired' })
  })

  it.each([0, -1, -60 * 60 * 1000, -DAY + 1])(
    'shows expired at offset %i before the backend status changes', offset => {
      expect(proxyExpiryLabelKey(atOffset(offset), 'active')).toEqual({ key: 'admin.proxies.expired' })
    }
  )

  it.each([
    [1, 'expiringInDays', 1],
    [5 * DAY, 'expiringInDays', 5],
    [30 * DAY, 'remainingDays', 30],
    [-DAY, 'overdueDays', 1],
    [-3 * DAY, 'overdueDays', 3]
  ])('at offset %i → %s with %i days', (offset, key, days) => {
    expect(proxyExpiryLabelKey(atOffset(offset), 'active')).toEqual({ key: `admin.proxies.${key}`, params: { days } })
  })
})
