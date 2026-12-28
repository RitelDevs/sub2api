import { reactive } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SupportTicketsView from '../SupportTicketsView.vue'
import SupportTicketDetailView from '../SupportTicketDetailView.vue'
import CreateTicketDialog from '@/features/support-tickets/CreateTicketDialog.vue'
import type { SupportTicket, SupportTicketDetail } from '@/api/supportTickets'

const mocks = vi.hoisted(() => ({
  createTicket: vi.fn(), upload: vi.fn(), removeAttachment: vi.fn(), restrictions: {} as Record<string, unknown>,
  listMyTickets: vi.fn(), getMySummary: vi.fn(), getMyTicket: vi.fn(), replyMyTicket: vi.fn(), closeMyTicket: vi.fn(), reopenMyTicket: vi.fn(),
  push: vi.fn(), route: { params: { id: '7' }, query: {} as Record<string, string> }, success: vi.fn(), error: vi.fn(), setUserUnread: vi.fn(), refresh: vi.fn(),
}))
vi.mock('vue-i18n', async () => ({
  ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}))
vi.mock('vue-router', async () => ({
  ...(await vi.importActual<typeof import('vue-router')>('vue-router')),
  useRouter: () => ({ push: mocks.push }),
  useRoute: () => mocks.route,
}))
const auth = reactive({ user: { id: 42 } })
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.success, showError: mocks.error }) }))
vi.mock('@/stores/supportTickets', () => ({ useSupportTicketStore: () => ({ setUserUnread: mocks.setUserUnread, refresh: mocks.refresh, maxMessageChars: 120, ...mocks.restrictions }) }))
vi.mock('@/api/supportTickets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/supportTickets')>()),
  createTicket: mocks.createTicket, uploadTicketAttachment: mocks.upload, deleteTicketAttachment: mocks.removeAttachment,
  listMyTickets: mocks.listMyTickets, getMySummary: mocks.getMySummary, getMyTicket: mocks.getMyTicket,
  replyMyTicket: mocks.replyMyTicket, closeMyTicket: mocks.closeMyTicket, reopenMyTicket: mocks.reopenMyTicket,
}))

const stubs = {
  AppLayout: { props: ['title'], template: '<div><h1 data-testid="ticket-title">{{ title }}</h1><slot name="actions" /><slot /></div>' },
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  CreateTicketDialog: { props: ['show', 'summary', 'initialDraft'], emits: ['close', 'created'], template: '<div v-if="show" data-testid="create-dialog" />' },
  ConfirmDialog: {
    props: ['show', 'message'],
    emits: ['confirm', 'cancel'],
    template: '<div v-if="show" data-testid="confirm"><button type="button" data-testid="confirm-yes" @click="$emit(\'confirm\')">ok</button></div>',
  },
  ColumnDrag: { template: '<tr><slot /></tr>' },
  EmptyState: { props: ['title'], template: '<p>{{ title }}</p>' },
  Icon: true,
}

const ticket = (id: number, extra: Partial<SupportTicket> = {}): SupportTicket => ({
  id, user_id: 42, category: '其他', title: `ticket ${id}`, status: 'pending', message_count: 1, last_message_at: '2026-10-07T06:00:00Z',
  last_message_role: 'user', user_unread: false, admin_unread: true, created_at: '2026-10-07T05:00:00Z', updated_at: '2026-10-07T06:00:00Z', ...extra,
})
const detail = (extra: Partial<SupportTicket> = {}): SupportTicketDetail => ({
  ticket: ticket(7, extra),
  messages: [
    { id: 1, author_role: 'user', body: 'help', created_at: '2026-10-07T05:00:00Z' },
    { id: 2, author_role: 'admin', body: 'on it', created_at: '2026-10-07T05:30:00Z' },
  ],
})

const inboxSummary = { unread_count: 2, open_count: 1, max_open: 5, categories: ['其他'], notice: '', banned: false, max_message_chars: 10000 }

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.clearAllMocks()
  auth.user.id = 42
  mocks.restrictions = {}
  mocks.removeAttachment.mockResolvedValue(undefined)
  mocks.route.params = reactive({ id: '7' })
  mocks.route.query = {}
  mocks.getMySummary.mockResolvedValue(inboxSummary)
  mocks.listMyTickets.mockResolvedValue({ items: [ticket(3, { user_unread: true, status: 'replied' }), ticket(2)], total: 2, page: 1, page_size: 20, pages: 1 })
  mocks.getMyTicket.mockResolvedValue(detail())
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('my tickets', () => {
  it('opens an editable request or order draft without reading a thread or creating it', async () => {
    mocks.route.query = { request_id: 'req_123', order_id: '42' }
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    const dialog = wrapper.findComponent(stubs.CreateTicketDialog)
    expect(dialog.props('show')).toBe(true)
    expect(dialog.props('initialDraft')).toEqual({ body: 'request_id: req_123\norder_id: 42\n\n' })
    expect(mocks.getMyTicket).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('prevents a deep link from opening a blocked draft while keeping ticket history available', async () => {
    mocks.route.query = { request_id: 'req_123' }
    mocks.getMySummary.mockResolvedValueOnce({ banned: true, open_count: 2, max_open: 5, unread_count: 0 })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-banned"]').text()).toBe('supportTickets.bannedNotice')
    expect(wrapper.get('[data-testid="ticket-new"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="create-dialog"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="ticket-row"]')).toHaveLength(2)
  })

  it('allows creation when the temporary ban expires while viewing the list', async () => {
    vi.useFakeTimers()
    mocks.getMySummary.mockResolvedValueOnce({ temp_banned_until: new Date(Date.now() + 5000).toISOString(), open_count: 0, max_open: 5, unread_count: 0 })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('[data-testid="ticket-temp-banned"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="ticket-new"]').attributes('disabled')).toBeDefined()
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.find('[data-testid="ticket-temp-banned"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ticket-new"]').attributes('disabled')).toBeUndefined()
  })

  it('lists tickets with unread marks and keeps the badge in sync', async () => {
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(mocks.listMyTickets).toHaveBeenCalledWith({ status: '', page: 1, page_size: 50 })
    const rows = wrapper.findAll('[data-testid="ticket-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].attributes('href')).toBe('/support-tickets/3')
    expect(rows[0].find('[data-testid="ticket-unread"]').exists()).toBe(true)
    expect(rows[1].find('[data-testid="ticket-unread"]').exists()).toBe(false)
    const status = wrapper.get('tr[data-row-id="3"] [data-testid="ticket-status"]')
    expect(status.attributes('data-status')).toBe('replied')
    expect(status.text()).toBe('supportTickets.inbox.yourTurn')
    expect(wrapper.get('[data-testid="ticket-open-count"]').text()).toContain('"count":1')
    expect(mocks.setUserUnread).toHaveBeenCalledWith(2)

    await wrapper.get('[data-testid="ticket-filter-open"]').trigger('click')
    await flushPromises()
    expect(mocks.listMyTickets).toHaveBeenLastCalledWith({ status: 'open', page: 1, page_size: 50 })

    await wrapper.get('[data-testid="ticket-new"]').trigger('click')
    expect(wrapper.find('[data-testid="create-dialog"]').exists()).toBe(true)
    wrapper.findComponent(stubs.CreateTicketDialog).vm.$emit('created', detail())
    expect(mocks.push).toHaveBeenCalledWith('/support-tickets/7')
  })

  it('reloads the empty inbox after the user verifies a lost receipt and discards the draft', async () => {
    mocks.listMyTickets.mockResolvedValueOnce({ items: [], total: 0, pages: 0 })
      .mockResolvedValue({ items: [ticket(7)], total: 1, pages: 1 })
    mocks.getMySummary.mockResolvedValueOnce({ ...inboxSummary, open_count: 0, unread_count: 0, categories: [] })
      .mockResolvedValueOnce({ ...inboxSummary, unread_count: 0 })
    mocks.createTicket.mockRejectedValueOnce({ status: 0 })
    const wrapper = mount(SupportTicketsView, { global: { stubs: {
      ...stubs, CreateTicketDialog, BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
    } } })
    await flushPromises()
    expect(wrapper.find('[data-testid="ticket-empty"]').exists()).toBe(true)
    await wrapper.get('[data-testid="ticket-new"]').trigger('click'); await flushPromises()
    await wrapper.get('input[data-testid="ticket-title"]').setValue('ticket 7')
    await wrapper.get('[data-testid="ticket-body"]').setValue('help')
    await wrapper.get('[data-testid="ticket-create-form"]').trigger('submit'); await flushPromises()
    await wrapper.get('[data-testid="ticket-delivery-check"]').trigger('click'); await flushPromises()
    expect(mocks.getMyTicket).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="ticket-delivery-open"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="ticket-delivery-preview"]').text()).toContain('help')
    await wrapper.get('[data-testid="ticket-delivery-discard"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="ticket-open-count"]').text()).toContain('"count":1')
    expect(wrapper.get('[data-testid="ticket-row"]').attributes('href')).toBe('/support-tickets/7')
    expect(mocks.listMyTickets).toHaveBeenLastCalledWith({ status: '', page: 1, page_size: 50 })
    expect(mocks.getMyTicket).toHaveBeenCalledTimes(1)
    expect(mocks.createTicket).toHaveBeenCalledTimes(1)
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('retries the loaded filtered pages together and retains unread rows until they are ready', async () => {
    const first = { items: [ticket(5, { user_unread: true })], pages: 2 }
    const second = { items: [ticket(4)], pages: 2 }
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    mocks.listMyTickets.mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    await wrapper.get('[data-testid="ticket-filter-open"]').trigger('click'); await flushPromises()
    await wrapper.get('.infinite-list-action').trigger('click'); await flushPromises()
    const updated = { ...first, items: [ticket(6)] }
    mocks.listMyTickets.mockResolvedValueOnce(updated).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(updated).mockResolvedValueOnce(first)
    await wrapper.get('[data-testid="ticket-new"]').trigger('click')
    wrapper.findComponent(stubs.CreateTicketDialog).vm.$emit('close', 'uncertain')
    await flushPromises()
    const rows = () => wrapper.findAll('[data-testid="ticket-row"]').map(row => row.attributes('href'))
    expect(rows()).toEqual(['/support-tickets/5', '/support-tickets/4'])
    await wrapper.get('.infinite-list-action').trigger('click'); await flushPromises()
    expect(mocks.listMyTickets.mock.calls.slice(-4)).toEqual([1, 2, 1, 2].map(page => [{ status: 'open', page, page_size: 50 }]))
    expect(rows()).toEqual(['/support-tickets/5', '/support-tickets/6'])
    expect(wrapper.findAll('[data-testid="ticket-unread"]')).toHaveLength(1)
    expect(mocks.getMyTicket).not.toHaveBeenCalled()
  })

  it('surfaces older replies once, separately from unread progress and closed updates', async () => {
    const recent = ticket(8, { status: 'replied', user_unread: true })
    const earlier = ticket(1, { status: 'replied' })
    const closed = ticket(9, { status: 'closed', user_unread: true })
    const page = { total: 4, pages: 2, page_size: 3, page: 1 }
    mocks.listMyTickets
      .mockResolvedValueOnce({ ...page, items: [ticket(10), closed, recent] })
      .mockResolvedValueOnce({ ...page, pages: 1, items: [recent, earlier] })
      .mockResolvedValueOnce({ ...page, page: 2, items: [earlier] })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    const hrefs = () => wrapper.findAll('[data-testid="ticket-row"]').map(row => row.attributes('href'))
    expect(hrefs()).toEqual([8, 1, 9, 10].map(id => `/support-tickets/${id}`))
    expect(wrapper.findAll('[data-awaiting]')).toHaveLength(2)
    expect(wrapper.get('tr[data-row-id="9"] [data-testid="ticket-status"]').attributes('data-status')).toBe('closed')
    await wrapper.get('.infinite-list-action').trigger('click')
    await flushPromises()
    expect(hrefs()).toHaveLength(4)
    expect(mocks.listMyTickets.mock.calls.map(([{ status, page }]) => [status, page])).toEqual([['', 1], ['replied', 1], ['', 2]])
    expect(mocks.getMyTicket).not.toHaveBeenCalled()
  })

  it('uses the server reply filter and ignores a late page from a previous view', async () => {
    let finish!: (value: unknown) => void
    mocks.listMyTickets.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ items: [], total: 0, pages: 1 })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-filter-replied"]').trigger('click')
    await flushPromises()
    finish({ items: [ticket(2)], pages: 3 })
    await flushPromises()
    expect(mocks.listMyTickets).toHaveBeenLastCalledWith({ status: 'replied', page: 1, page_size: 50 })
    expect(wrapper.get('[data-testid="ticket-empty"]').text()).toContain('supportTickets.inbox.noReplies')
    expect(wrapper.find('[data-testid="ticket-row"]').exists()).toBe(false)
  })

  it('keeps history readable and retries just the missing posting limits', async () => {
    mocks.getMySummary.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ open_count: 5, max_open: 5, unread_count: 0, banned: false })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.findAll('[data-testid="ticket-row"]')).toHaveLength(2)
    expect(wrapper.get('[data-testid="ticket-new"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="ticket-summary-retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-limit"]').text()).toContain('"max":5')
    expect(wrapper.get('[data-testid="ticket-new"]').attributes('disabled')).toBeDefined()
    expect(mocks.listMyTickets).toHaveBeenCalledTimes(1)
  })

  it('discards an open question and resets the inbox when the user changes', async () => {
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-filter-closed"]').trigger('click')
    await wrapper.get('[data-testid="ticket-new"]').trigger('click')
    expect(wrapper.find('[data-testid="create-dialog"]').exists()).toBe(true)
    mocks.listMyTickets.mockResolvedValueOnce({ items: [ticket(18)], pages: 1 })
    auth.user.id = 45
    await flushPromises()
    expect(wrapper.find('[data-testid="create-dialog"]').exists()).toBe(false)
    expect(mocks.listMyTickets).toHaveBeenLastCalledWith({ status: '', page: 1, page_size: 50 })
    expect(wrapper.get('[data-testid="ticket-row"]').attributes('href')).toBe('/support-tickets/18')
  })

  it('shows the empty state and load errors', async () => {
    mocks.listMyTickets.mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 20, pages: 1 })
    let wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-empty"]').text()).toContain('supportTickets.empty')
    wrapper.unmount()

    mocks.listMyTickets.mockRejectedValueOnce({ reason: 'SUPPORT_TICKET_DISABLED', message: 'off' })
    wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('supportTickets.errors.SUPPORT_TICKET_DISABLED')
    await wrapper.get('[data-testid="ticket-list-retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="ticket-row"]')).toHaveLength(2)
  })
})

describe('my ticket', () => {
  it('keeps the conversation readable without exposing moderation or AI results to the author', async () => {
    mocks.restrictions = { banned: true }
    mocks.getMyTicket.mockResolvedValueOnce(detail({ ai_review: {
      ticket_id: 7, status: 'success', summary: 'Internal note', created_at: '2026-12-22T10:00:00Z', updated_at: '2026-12-22T10:00:00Z',
    } }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.findAll('[data-testid="ticket-message"]')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('Internal note')
    expect(wrapper.find('[data-testid="ticket-reply"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ticket-close"]').exists()).toBe(true)
  })

  it('enforces live limits and resends the same image after a failed reply', async () => {
    mocks.restrictions = { maxMessageChars: 3, attachmentMaxBytes: 8, attachmentMaxPerMessage: 1 }
    URL.createObjectURL = vi.fn(() => 'blob:ticket')
    URL.revokeObjectURL = vi.fn()
    mocks.upload.mockResolvedValue({ id: 15 })
    mocks.replyMyTicket.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(detail())
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const body = wrapper.get('[data-testid="ticket-reply-body"]')
    const form = wrapper.get('[data-testid="ticket-reply"]')
    const file = new File(['123'], 'reply.png', { type: 'image/png' })
    await body.trigger('paste', { clipboardData: { files: [file] } })
    await flushPromises()
    expect(mocks.upload).toHaveBeenCalledWith(file, false)
    expect(wrapper.get('[data-testid="ticket-attachment-add"]').attributes('disabled')).toBeDefined()
    await body.setValue('abcd')
    await form.trigger('submit')
    expect(mocks.replyMyTicket).not.toHaveBeenCalled()
    await body.setValue('abc')
    await form.trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-attachment-item"]').attributes('data-status')).toBe('ready')
    await form.trigger('submit')
    await body.trigger('keydown', { key: 'Enter', ctrlKey: true })
    expect(mocks.replyMyTicket).toHaveBeenCalledTimes(1)
    await wrapper.get('[data-testid="ticket-delivery-check"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    await flushPromises()
    expect(mocks.replyMyTicket).toHaveBeenCalledTimes(1)
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.replyMyTicket.mock.calls).toEqual([[7, 'abc', [15]], [7, 'abc', [15]]])
    expect(mocks.upload).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="ticket-attachment-item"]').exists()).toBe(false)
    expect(mocks.removeAttachment).not.toHaveBeenCalled()
  })

  it('shows the conversation and replies', async () => {
    mocks.replyMyTicket.mockResolvedValue(detail({ message_count: 3 }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(mocks.getMyTicket).toHaveBeenCalledWith(7)
    expect(mocks.refresh).toHaveBeenCalledWith(true)
    expect(wrapper.get('[data-testid="ticket-title"]').text()).toBe('ticket 7')
    expect(wrapper.findAll('[data-testid="ticket-message"]')).toHaveLength(2)

    await wrapper.get('[data-testid="ticket-reply-body"]').setValue(' more ')
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    await flushPromises()
    expect(mocks.replyMyTicket).toHaveBeenCalledWith(7, 'more', [])
    expect(mocks.success).toHaveBeenCalledWith('supportTickets.detail.sent')
    expect((wrapper.get('[data-testid="ticket-reply-body"]').element as HTMLTextAreaElement).value).toBe('')
  })

  it('closes after confirming and offers to reopen', async () => {
    mocks.closeMyTicket.mockResolvedValue(detail({ status: 'closed', closed_by_role: 'user' }))
    mocks.reopenMyTicket.mockResolvedValue(detail())
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-close"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.closeMyTicket).toHaveBeenCalledWith(7)
    expect(wrapper.find('[data-testid="ticket-reply"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ticket-closed"]').text()).toContain('supportTickets.detail.closedByYou')

    await wrapper.get('[data-testid="ticket-reopen"]').trigger('click')
    await flushPromises()
    expect(mocks.reopenMyTicket).toHaveBeenCalledWith(7)
    expect(wrapper.find('[data-testid="ticket-reply"]').exists()).toBe(true)
  })

  it('blocks repeated replies after a ban even if the summary fails, then restores only this draft', async () => {
    mocks.replyMyTicket.mockRejectedValueOnce({ status: 403, reason: 'SUPPORT_TICKET_BANNED' })
    mocks.getMySummary.mockRejectedValueOnce(new Error('offline'))
    mocks.getMyTicket.mockResolvedValueOnce(detail({ status: 'replied' }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const field = wrapper.get('textarea')
    await field.setValue('private reply')
    await field.trigger('keydown', { key: 'Enter', ctrlKey: true })
    await flushPromises()
    await field.trigger('keydown', { key: 'Enter', metaKey: true })
    expect(mocks.replyMyTicket).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="ticket-status"]').text()).toContain('supportTickets.status.replied')
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ticket-close"]').exists()).toBe(true)
    await wrapper.get('[data-testid="ticket-restriction-retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe('private reply')
  })

  it('ignores a late ban check after changing tickets, and rejects mismatched owners', async () => {
    let finish!: (result: unknown) => void
    mocks.getMySummary.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    mocks.replyMyTicket.mockRejectedValueOnce({ status: 403, reason: 'SUPPORT_TICKET_BANNED' })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('textarea').setValue('only #7')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    mocks.getMyTicket.mockResolvedValueOnce(detail({ id: 8, title: 'foreign', user_id: 123 }))
    mocks.route.params.id = '8'
    await flushPromises()
    expect(wrapper.text()).not.toContain('foreign')
    expect(wrapper.find('textarea').exists()).toBe(false)
    mocks.getMyTicket.mockResolvedValueOnce(detail({ id: 8, title: 'new ticket' }))
    await wrapper.get('[data-testid="ticket-load-error"] button').trigger('click')
    await flushPromises()
    finish({ banned: true })
    await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe('')
    expect(wrapper.text()).toContain('new ticket')
  })

  it('rechecks a stale reply after the service reports the ticket closed', async () => {
    mocks.replyMyTicket.mockRejectedValueOnce({ reason: 'SUPPORT_TICKET_CLOSED', status: 409 })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-reply-body"]').setValue('more')
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    await flushPromises()
    expect(mocks.getMyTicket).toHaveBeenCalledTimes(2)
    expect((wrapper.get('[data-testid="ticket-reply-body"]').element as HTMLTextAreaElement).value).toBe('more')
  })

  it('keeps the recent conversation stable when a new answer arrives and reveals older messages on demand', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const messages = Array.from({ length: 8 }, (_, id) => ({ ...detail().messages[1], id, body: `msg ${id}` }))
    mocks.getMyTicket.mockResolvedValueOnce({ ...detail(), messages: messages.slice(0, 7) })
      .mockResolvedValueOnce({ ...detail(), messages })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const bodies = () => wrapper.findAll('[data-testid="ticket-message-body"]').map(item => item.text())
    expect(bodies()).toEqual(['msg 4', 'msg 5', 'msg 6'])
    await vi.advanceTimersByTimeAsync(30_000)
    expect(bodies()).toEqual(['msg 4', 'msg 5', 'msg 6', 'msg 7'])
    const history = wrapper.get('details')
    history.element.open = true
    await history.trigger('toggle')
    expect(bodies()).toEqual(messages.map(item => item.body))
  })

  it('clears a previous account’s draft and ignores its late reply result', async () => {
    let finish!: (value: SupportTicketDetail) => void
    mocks.replyMyTicket.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-reply-body"]').setValue('private draft')
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    mocks.getMyTicket.mockRejectedValueOnce({ reason: 'SUPPORT_TICKET_NOT_FOUND' })
    auth.user.id = 45
    await flushPromises()
    finish(detail({ title: 'private thread' }))
    await flushPromises()
    expect(wrapper.find('[data-testid="ticket-load-error"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ticket-reply"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('private thread')
    expect(mocks.success).not.toHaveBeenCalled()
    mocks.getMyTicket.mockResolvedValueOnce(detail({ user_id: 45 }))
    await wrapper.get('[data-testid="ticket-load-error"] button').trigger('click')
    await flushPromises()
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('')
  })

  it('preserves an unsent image and text if support closes the thread mid-draft', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    URL.createObjectURL = vi.fn(() => 'blob:draft')
    URL.revokeObjectURL = vi.fn()
    mocks.upload.mockResolvedValue({ id: 23 })
    mocks.getMyTicket.mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail({ status: 'closed', closed_by_role: 'admin' }))
    mocks.reopenMyTicket.mockResolvedValueOnce(detail())
    mocks.replyMyTicket.mockResolvedValueOnce(detail())
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const body = wrapper.get('[data-testid="ticket-reply-body"]')
    await body.setValue('still broken')
    await body.trigger('paste', { clipboardData: { files: [new File(['abc'], 'a.png', { type: 'image/png' })] } })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.get('[data-testid="ticket-closed"]').text()).toContain('supportTickets.detail.closedBySupport')
    expect(wrapper.find('[data-testid="ticket-reply"]').exists()).toBe(false)
    await wrapper.get('[data-testid="ticket-reopen"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    await flushPromises()
    expect(mocks.replyMyTicket).toHaveBeenCalledWith(7, 'still broken', [23])
    expect(mocks.upload).toHaveBeenCalledTimes(1)
    expect(mocks.removeAttachment).not.toHaveBeenCalled()
  })

  it('refreshes quietly every 30 seconds while the page is visible', async () => {
    vi.useFakeTimers()
    let visibility: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(mocks.getMyTicket).toHaveBeenCalledTimes(1)

    mocks.getMyTicket.mockResolvedValueOnce({ ...detail(), messages: [...detail().messages, { id: 3, author_role: 'admin', body: 'fixed', created_at: '2026-10-07T06:10:00Z' }] })
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mocks.getMyTicket).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('[data-testid="ticket-message"]')).toHaveLength(3)
    expect(mocks.refresh).toHaveBeenCalledTimes(1) // quiet reloads do not hit the badge

    visibility = 'hidden'
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mocks.getMyTicket).toHaveBeenCalledTimes(2)

    mocks.getMyTicket.mockRejectedValueOnce(new Error('offline'))
    visibility = 'visible'
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.find('[data-testid="ticket-load-error"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="ticket-message"]')).toHaveLength(3)

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(mocks.getMyTicket).toHaveBeenCalledTimes(3)
  })
})
