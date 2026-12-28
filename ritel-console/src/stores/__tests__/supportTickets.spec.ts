import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSupportTicketStore } from '../supportTickets'

const mocks = vi.hoisted(() => ({
  getMySummary: vi.fn(),
  getAdminSummary: vi.fn(),
  auth: { isAuthenticated: true, isAdmin: false, isObserver: false },
  app: { cachedPublicSettings: { support_ticket_enabled: true } as Record<string, unknown> | null },
}))
vi.mock('@/api/supportTickets', () => ({
  getMySummary: mocks.getMySummary,
  getAdminSummary: mocks.getAdminSummary,
  SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES: 5 * 1024 * 1024,
  SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE: 4,
  SUPPORT_TICKET_DEFAULT_MAX_MESSAGE_CHARS: 10000,
}))
vi.mock('../auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../app', () => ({ useAppStore: () => mocks.app }))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.useFakeTimers()
  mocks.auth.isAuthenticated = true
  mocks.auth.isAdmin = false
  mocks.auth.isObserver = false
  mocks.app.cachedPublicSettings = { support_ticket_enabled: true }
  mocks.getMySummary.mockResolvedValue({ unread_count: 3, banned: false, max_message_chars: 10000 })
  mocks.getAdminSummary.mockResolvedValue({ pending_count: 8 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('support ticket badge store', () => {
  it('reads the user summary at most once a minute unless forced', async () => {
    const store = useSupportTicketStore()
    await store.refresh()
    expect(store.userUnread).toBe(3)
    await store.refresh()
    expect(mocks.getMySummary).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    await store.refresh()
    expect(mocks.getMySummary).toHaveBeenCalledTimes(2)
    await store.refresh(true)
    expect(mocks.getMySummary).toHaveBeenCalledTimes(3)
    expect(mocks.getAdminSummary).not.toHaveBeenCalled()
  })

  it('distinguishes a pending, failed or missing limit from a confirmed legacy 10000', async () => {
    const store = useSupportTicketStore()
    mocks.getMySummary.mockRejectedValueOnce(new Error('offline'))
    const first = store.refresh()
    expect(store).toMatchObject({ limitStatus: 'checking', maxMessageChars: undefined })
    await first
    expect(store).toMatchObject({ limitStatus: 'unavailable', maxMessageChars: undefined })
    mocks.getMySummary.mockResolvedValueOnce({ unread_count: 0 })
    await store.refresh(true)
    expect(store).toMatchObject({ limitStatus: 'unavailable', maxMessageChars: undefined })
    await store.refresh(true)
    expect(store).toMatchObject({ limitStatus: 'ready', maxMessageChars: 10000 })
  })

  it('reads the admin queue for admins', async () => {
    mocks.auth.isAdmin = true
    const store = useSupportTicketStore()
    await store.refresh()
    expect(store.adminPending).toBe(8)
    expect(mocks.getMySummary).not.toHaveBeenCalled()
  })

  it('uses limits from either summary and clears user restrictions and limits on reset', async () => {
    const store = useSupportTicketStore()
    mocks.getMySummary.mockResolvedValueOnce({
      unread_count: 3, max_message_chars: 120, banned: true, temp_banned_until: '2099-01-01T00:00:00Z',
      attachment_max_bytes: 100, attachment_max_per_message: 1,
    })
    await store.refresh()
    expect(store).toMatchObject({ banned: true, maxMessageChars: 120, attachmentMaxBytes: 100, attachmentMaxPerMessage: 1 })
    store.reset()
    expect(store).toMatchObject({ banned: false, maxMessageChars: undefined, attachmentMaxBytes: 5 * 1024 * 1024, attachmentMaxPerMessage: 4 })
    expect(store.tempBannedUntil).toBeUndefined()
    mocks.auth.isAdmin = true
    mocks.getAdminSummary.mockResolvedValueOnce({ pending_count: 4, max_message_chars: 240, attachment_max_bytes: 512, attachment_max_per_message: 2 })
    await store.refresh()
    expect(store).toMatchObject({ adminPending: 4, maxMessageChars: 240, attachmentMaxBytes: 512, attachmentMaxPerMessage: 2 })
  })

  it('ignores a summary that arrives after the feature was disabled', async () => {
    const store = useSupportTicketStore()
    let complete!: (value: unknown) => void
    mocks.getMySummary.mockReturnValueOnce(new Promise(resolve => { complete = resolve }))
    const pending = store.refresh()
    mocks.app.cachedPublicSettings = { support_ticket_enabled: false }
    await store.refresh()
    complete({ unread_count: 2, banned: true, attachment_max_per_message: 1 })
    await pending
    expect(store).toMatchObject({ userUnread: 0, banned: false, attachmentMaxPerMessage: 4 })
  })

  it('skips observers, who have no ticket menu', async () => {
    mocks.auth.isObserver = true
    const store = useSupportTicketStore()
    await store.refresh(true)
    expect(mocks.getMySummary).not.toHaveBeenCalled()
    expect(mocks.getAdminSummary).not.toHaveBeenCalled()
  })

  it('stays at zero without a session or while the feature is off', async () => {
    const store = useSupportTicketStore()
    store.setUserUnread(2)
    mocks.app.cachedPublicSettings = { support_ticket_enabled: false }
    await store.refresh(true)
    expect(store.userUnread).toBe(0)
    mocks.app.cachedPublicSettings = null
    await store.refresh(true)
    mocks.app.cachedPublicSettings = { support_ticket_enabled: true }
    mocks.auth.isAuthenticated = false
    await store.refresh(true)
    expect(mocks.getMySummary).not.toHaveBeenCalled()
  })

  it('retries on the next navigation after a failure and resets on logout', async () => {
    mocks.getMySummary.mockRejectedValueOnce(new Error('offline'))
    const store = useSupportTicketStore()
    await store.refresh()
    await store.refresh()
    expect(mocks.getMySummary).toHaveBeenCalledTimes(2)
    expect(store.userUnread).toBe(3)
    store.setAdminPending(-1)
    expect(store.adminPending).toBe(0)
    store.reset()
    expect(store.userUnread).toBe(0)
    await store.refresh()
    expect(mocks.getMySummary).toHaveBeenCalledTimes(3)
  })
})
