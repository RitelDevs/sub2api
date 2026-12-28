import { reactive } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SupportTicketsView from '../SupportTicketsView.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import SupportTicketDetailView from '../SupportTicketDetailView.vue'
import type { SupportTicket, SupportTicketAIReview, SupportTicketDetail } from '@/api/supportTickets'

const mocks = vi.hoisted(() => ({
  listTickets: vi.fn(), getAdminSummary: vi.fn(), getTicket: vi.fn(), replyTicket: vi.fn(), setTicketStatus: vi.fn(), deleteTicket: vi.fn(),
  reReviewTicket: vi.fn(), upload: vi.fn(), fetchBlob: vi.fn(), removeAttachment: vi.fn(),
  setUserTicketBan: vi.fn(), getUserTicketBan: vi.fn(), clearUserTempBan: vi.fn(),
  limits: { maxMessageChars: 120 },
  auth: { isAdmin: true, user: { id: 1 } },
  push: vi.fn(), route: { params: { id: '7' } }, success: vi.fn(), error: vi.fn(), setAdminPending: vi.fn(), refresh: vi.fn(),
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
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.success, showError: mocks.error }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/stores/supportTickets', () => ({ useSupportTicketStore: () => ({ setAdminPending: mocks.setAdminPending, refresh: mocks.refresh, get maxMessageChars() { return mocks.limits.maxMessageChars } }) }))
vi.mock('@/api/supportTickets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/supportTickets')>()),
  listTickets: mocks.listTickets, getAdminSummary: mocks.getAdminSummary, getTicket: mocks.getTicket,
  replyTicket: mocks.replyTicket, setTicketStatus: mocks.setTicketStatus, deleteTicket: mocks.deleteTicket,
  reReviewTicket: mocks.reReviewTicket, uploadTicketAttachment: mocks.upload, fetchTicketAttachmentBlob: mocks.fetchBlob,
  deleteTicketAttachment: mocks.removeAttachment, setUserTicketBan: mocks.setUserTicketBan, getUserTicketBan: mocks.getUserTicketBan, clearUserTempBan: mocks.clearUserTempBan,
}))

const DataTableStub = {
  props: ['columns', 'data', 'loading'],
  emits: ['rowClick'],
  template: `<table><tr v-for="row in data" :key="row.id" data-testid="row" @click="$emit('rowClick', row)">
    <td v-for="column in columns" :key="column.key"><slot :name="'cell-' + column.key" :row="row" :value="row[column.key]">{{ row[column.key] }}</slot></td>
  </tr><tr v-if="!data.length"><td><slot name="empty" /></td></tr></table>`,
}
const stubs = {
  AppLayout: { props: ['title'], template: '<div><h1 data-testid="ticket-title">{{ title }}</h1><slot name="actions" /><slot /></div>' },
  TablePageLayout: { template: '<div><slot name="filters" /><slot name="table" /><slot name="pagination" /></div>' },
  DataTable: DataTableStub,
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  ConfirmDialog: {
    props: ['show', 'message'],
    emits: ['confirm', 'cancel'],
    template: '<div v-if="show" data-testid="confirm"><span>{{ message }}</span><button type="button" data-testid="confirm-yes" @click="$emit(\'confirm\')">ok</button></div>',
  },
  Pagination: true,
  EmptyState: { props: ['title'], template: '<p>{{ title }}</p>' },
  Icon: true,
  // The AI review card in the detail view renders the badge, which needs an
  // active pinia in the real app; stub it like the other chrome components.
  NewFeatureBadge: { template: '<span />' },
}

const ticket = (id: number, extra: Partial<SupportTicket> = {}): SupportTicket => ({
  id, user_id: 42, category: '其他', title: `ticket ${id}`, status: 'pending', message_count: 2, last_message_at: '2026-10-07T06:00:00Z',
  last_message_role: 'user', user_unread: false, admin_unread: false, created_at: '2026-10-07T05:00:00Z', updated_at: '2026-10-07T06:00:00Z',
  user: { id: 42, email: 'alice@example.com', username: 'alice', status: 'active', balance: 12.5, deleted: false, created_at: '2026-09-01T00:00:00Z', support_ticket_banned: false, penalty_stage: 0 },
  ...extra,
})
const detail = (extra: Partial<SupportTicket> = {}): SupportTicketDetail => ({
  ticket: ticket(7, extra),
  messages: [
    { id: 1, author_role: 'user', body: 'help', created_at: '2026-10-07T05:00:00Z' },
    { id: 2, author_role: 'admin', author_name: 'root', body: 'on it', created_at: '2026-10-07T05:30:00Z' },
  ],
})

const review = (status: SupportTicketAIReview['status'], extra: Partial<SupportTicketAIReview> = {}): SupportTicketAIReview => ({
  ticket_id: 7, status, created_at: '2026-12-22T10:00:00Z', updated_at: '2026-12-22T10:00:30Z', ...extra,
})

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.limits = reactive({ maxMessageChars: 120 })
  mocks.auth = reactive({ isAdmin: true, user: { id: 1 } })
  mocks.route = reactive({ params: { id: '7' } })
  mocks.removeAttachment.mockResolvedValue(undefined)
  mocks.listTickets.mockReset()
  mocks.setTicketStatus.mockReset()
  mocks.replyTicket.mockReset()
  mocks.getAdminSummary.mockResolvedValue({ pending_count: 4, categories: ['账户与充值', '其他'] })
  mocks.listTickets.mockResolvedValue({ items: [ticket(3, { admin_unread: true }), ticket(2, { status: 'replied', last_message_role: 'admin' })], total: 2, page: 1, page_size: 20, pages: 1 })
  mocks.getTicket.mockResolvedValue(detail())
  mocks.getUserTicketBan.mockResolvedValue({ user_id: 42, support_ticket_banned: false, penalty_stage: 0, events: [] })
  mocks.clearUserTempBan.mockResolvedValue({ user_id: 42, support_ticket_banned: false, penalty_stage: 1, events: [] })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('admin ticket list', () => {
  it('shows pending and zero urgency scores and keeps urgency sorting on the next page', async () => {
    mocks.listTickets.mockResolvedValue({ items: [
      ticket(3, { user: { ...ticket(3).user!, support_ticket_banned: true }, ai_review: review('success', { urgency_score: 0, summary: 'Low urgency' }) }),
      ticket(2, { ai_review: review('pending') }),
    ], total: 3 })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-urgency"]').text()).toBe('0')
    expect(wrapper.get('[data-testid="ticket-urgency"]').attributes('title')).toBe('Low urgency')
    expect(wrapper.get('[data-testid="ticket-urgency-pending"]').text()).toContain('supportTickets.aiReview.shortPending')
    expect(wrapper.text()).toContain('supportTickets.admin.ticketAccessBanned')
    const sort = wrapper.get('[data-testid="ticket-sort"]')
    await sort.setValue('urgency')
    await flushPromises()
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, sort: 'urgency' }))
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('load-more')
    await flushPromises()
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, sort: 'urgency' }))
    await sort.setValue('')
    await flushPromises()
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, sort: undefined }))
  })

  it('appends tickets and discards an obsolete next page after filtering', async () => {
    mocks.listTickets.mockResolvedValueOnce({ items: [ticket(1)], total: 3 })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    mocks.listTickets.mockResolvedValueOnce({ items: [ticket(2)], total: 3 })
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('load-more')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="row"]')).toHaveLength(2)
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, page_size: 50 }))
    let complete!: (value: unknown) => void
    mocks.listTickets.mockReturnValueOnce(new Promise(resolve => { complete = resolve }))
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('load-more')
    await flushPromises()
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }))
    mocks.listTickets.mockResolvedValueOnce({ items: [ticket(9)], total: 1 })
    await wrapper.get('[data-testid="ticket-status-filter"]').setValue('closed')
    await flushPromises()
    complete({ items: [ticket(3)], total: 3 })
    await flushPromises()
    expect(wrapper.findAll('[data-testid="row"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="row"]').text()).toContain('ticket 9')
    wrapper.unmount()
  })

  it('keeps the queue usable when categories fail and hides loaded pages if a later page is forbidden', async () => {
    mocks.getAdminSummary.mockRejectedValueOnce({ status: 500 })
    mocks.listTickets.mockResolvedValueOnce({ items: [ticket(1)], total: 3 }).mockRejectedValueOnce({ status: 403 })
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('supportTickets.desk.categoryError')
    expect(wrapper.get('[data-testid="row"]').text()).toContain('ticket 1')
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('load-more')
    await flushPromises()
    expect(wrapper.text()).toContain('supportTickets.desk.denied')
    expect(wrapper.find('[data-testid="row"]').exists()).toBe(false)
  })

  it('drops a pending keyword and earlier results when the administrator changes', async () => {
    vi.useFakeTimers()
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-keyword"]').setValue('private search')
    mocks.auth.user.id = 9
    await vi.advanceTimersByTimeAsync(350)
    expect(mocks.listTickets).toHaveBeenCalledTimes(2)
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'open', keyword: undefined }))
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('')
  })

  it('starts with unclosed tickets and filters by status, category and keyword', async () => {
    vi.useFakeTimers()
    const wrapper = mount(SupportTicketsView, { global: { stubs } })
    await flushPromises()
    expect(mocks.listTickets).toHaveBeenCalledWith({ status: 'open', category: undefined, keyword: undefined, sort: undefined, page: 1, page_size: 50 })
    expect(mocks.setAdminPending).toHaveBeenCalledWith(4)
    const rows = wrapper.findAll('[data-testid="row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].find('[data-testid="ticket-unread"]').exists()).toBe(true)
    expect(rows[0].text()).toContain('alice@example.com')
    expect(rows[1].text()).toContain('supportTickets.admin.lastFromAdmin')

    await wrapper.get('[data-testid="ticket-status-filter"]').setValue('closed')
    await flushPromises()
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'closed', page: 1 }))
    await wrapper.get('[data-testid="ticket-category-filter"]').setValue('其他')
    await flushPromises()
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ category: '其他' }))

    const calls = mocks.listTickets.mock.calls.length
    await wrapper.get('[data-testid="ticket-keyword"]').setValue(' alice ')
    expect(mocks.listTickets).toHaveBeenCalledTimes(calls)
    await vi.advanceTimersByTimeAsync(300)
    expect(mocks.listTickets).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'alice' }))

    await rows[1].trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/admin/support-tickets/2')
  })
})

describe('admin ticket detail', () => {
  it('retains confirmation across an identical poll and withdraws it when new content arrives', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-delete"]').trigger('click')
    mocks.getTicket.mockResolvedValueOnce(detail())
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.find('[data-testid="confirm"]').exists()).toBe(true)
    mocks.getTicket.mockResolvedValueOnce(detail({ message_count: 3 }))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.find('[data-testid="confirm"]').exists()).toBe(false)
    expect(mocks.deleteTicket).not.toHaveBeenCalled()
  })

  it('hides an unavailable thread and keeps only its own draft until a verified read', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('textarea').setValue('keep private')
    mocks.getTicket.mockRejectedValueOnce({ status: 404, reason: 'NOT_FOUND' })
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.get('[data-testid="ticket-load-error"]').text()).toContain('supportTickets.desk.missing')
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('alice@example.com')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(mocks.getTicket).toHaveBeenCalledTimes(2)
    mocks.getTicket.mockResolvedValueOnce(detail({ user_id: 43, user: undefined }))
    await wrapper.get('[data-testid="ticket-load-error"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ticket-load-error"]').text()).toContain('supportTickets.desk.denied')
    await wrapper.get('[data-testid="ticket-load-error"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe('keep private')
    expect(mocks.replyTicket).not.toHaveBeenCalled()
  })

  it('invalidates a queued send-and-close when a lower summary limit arrives', async () => {
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('textarea').setValue('日'.repeat(11))
    await wrapper.get('[data-testid="ticket-reply-status"]').setValue('closed')
    await wrapper.get('form').trigger('submit')
    const pending = wrapper.get('[data-testid="confirm-yes"]')
    mocks.limits.maxMessageChars = 10
    await pending.trigger('click')
    await flushPromises()
    expect(mocks.replyTicket).not.toHaveBeenCalled()
    expect(wrapper.get('textarea').element.value).toBe('日'.repeat(11))
    expect(wrapper.get('[data-testid="ticket-reply-send"]').attributes('disabled')).toBeDefined()
  })

  it('shows a structured length rejection next to the draft and re-reads the authoritative summary', async () => {
    mocks.replyTicket.mockRejectedValueOnce({ status: 400, reason: 'SUPPORT_TICKET_BODY_TOO_LONG', metadata: { max: '11' } })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const draft = ' 😀'.repeat(9)
    await wrapper.get('textarea').setValue(draft)
    const reads = mocks.refresh.mock.calls.length
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-send-failed"]').text()).toContain('SUPPORT_TICKET_BODY_TOO_LONG:{"max":11}')
    expect(wrapper.get('textarea').element.value).toBe(draft)
    expect(mocks.refresh).toHaveBeenCalledTimes(reads + 1)
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
  })

  it('requires a successful manual read and explicit consent after a lost receipt, even with matching text', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    mocks.replyTicket.mockRejectedValueOnce({ status: 0 }).mockResolvedValueOnce(detail())
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const body = wrapper.get('textarea')
    const submit = () => body.trigger('keydown.enter', { ctrlKey: true })
    await body.setValue('on it')
    await submit()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(30_000)
    await submit()
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
    expect(wrapper.get('fieldset').element.disabled).toBe(true)
    mocks.getTicket.mockRejectedValueOnce({ status: 503 })
    await wrapper.get('[data-testid="ticket-receipt-check"]').trigger('click')
    await flushPromises()
    await submit()
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
    await wrapper.get('[data-testid="ticket-load-error"] button').trigger('click')
    await flushPromises()
    expect(body.element.value).toBe('on it')
    await submit()
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
    const stale = wrapper.get('[data-testid="confirm-yes"]')
    await body.setValue('updated')
    await stale.trigger('click')
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
    await submit()
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenLastCalledWith(7, 'updated', 'replied', [])
    expect(body.element.value).toBe('')
  })

  it('keeps a clear rejection editable and guards the next uncertain attempt across an account switch', async () => {
    mocks.replyTicket.mockRejectedValueOnce({ status: 400 }).mockRejectedValueOnce({ status: 502 })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const body = wrapper.get('textarea')
    await body.setValue('draft')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('fieldset').element.disabled).toBe(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenCalledTimes(2)
    expect(wrapper.get('fieldset').element.disabled).toBe(true)
    await wrapper.get('[data-testid="ticket-receipt-check"]').trigger('click')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    const confirm = wrapper.get('[data-testid="confirm-yes"]')
    mocks.auth.user.id = 5
    await confirm.trigger('click')
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenCalledTimes(2)
    expect(wrapper.get('textarea').element.value).toBe('')
    expect(wrapper.find('[data-testid="ticket-send-failed"]').exists()).toBe(false)
  })

  it('preserves the draft and chosen outcome after a failed reply, and a read never retries the write', async () => {
    mocks.replyTicket.mockRejectedValueOnce({ status: 403 })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('textarea').setValue('check delivery')
    await wrapper.get('[data-testid="ticket-reply-status"]').setValue('processing')
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    await flushPromises()
    const warning = wrapper.get('[data-testid="ticket-send-failed"]')
    expect(warning.text()).toContain('supportTickets.desk.replyDenied')
    await warning.get('button').trigger('click')
    await flushPromises()
    expect(mocks.getTicket).toHaveBeenCalledTimes(2)
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
    expect(wrapper.get('textarea').element.value).toBe('check delivery')
    expect((wrapper.get('[data-testid="ticket-reply-status"]').element as HTMLSelectElement).value).toBe('processing')
  })

  it('invalidates a pending send-and-close when the acting admin changes, even on the same ticket', async () => {
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('textarea').setValue('private reply')
    await wrapper.get('[data-testid="ticket-reply-status"]').setValue('closed')
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    const confirm = wrapper.get('[data-testid="confirm-yes"]')
    expect(wrapper.get('[data-testid="confirm"]').text()).toContain('supportTickets.desk.confirmReply')
    mocks.auth.user.id = 5
    await confirm.trigger('click')
    await flushPromises()
    expect(mocks.replyTicket).not.toHaveBeenCalled()
    expect(wrapper.get('textarea').element.value).toBe('')
    expect(wrapper.find('[data-testid="confirm"]').exists()).toBe(false)
  })

  it('refuses a detail response for another ticket and never opens the wrong author history', async () => {
    mocks.getTicket.mockResolvedValueOnce(detail({ id: 42 }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('[data-testid="ticket-load-error"]').exists()).toBe(true)
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(mocks.getUserTicketBan).not.toHaveBeenCalled()
  })

  it('protects attempted uploads until readback and keeps the verified IDs with the retiring editor', async () => {
    const retired: number[][] = []
    const editor = {
      name: 'TicketReplyBox', props: ['protectedIds'], emits: ['submit'], methods: { focus() {} },
      template: `<button data-testid="attempt" @click="$emit('submit', 'review', [21, 22])">{{ protectedIds.join(',') }}</button>`,
      beforeUnmount(this: { protectedIds: number[] }) { retired.push([...this.protectedIds]) },
    }
    mocks.replyTicket.mockRejectedValueOnce({ status: 0 })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs: { ...stubs, TicketReplyBox: editor, TicketAttachmentGallery: true } } })
    await flushPromises()
    await wrapper.get('[data-testid="attempt"]').trigger('click')
    await flushPromises()
    const editorIds = () => wrapper.getComponent({ name: 'TicketReplyBox' }).props('protectedIds')
    expect(editorIds()).toEqual([21, 22])
    const reread = detail()
    reread.messages[1].attachments = [{ id: 21, file_name: 'bound.png', size_bytes: 20, content_type: 'image/png', url: '/image', created_at: reread.ticket.created_at }]
    mocks.getTicket.mockResolvedValueOnce(reread)
    await wrapper.get('[data-testid="ticket-receipt-check"]').trigger('click')
    await flushPromises()
    expect(editorIds()).toEqual([21])
    await wrapper.get('[data-testid="ticket-receipt-clear"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(retired).toEqual([[21]])
    expect(editorIds()).toEqual([])
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
  })

  it('locks a closed-ticket conflict through a failed read and restores the unbound upload on reopen', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:ticket')
    URL.revokeObjectURL = vi.fn()
    mocks.upload.mockResolvedValueOnce({ id: 21 })
    mocks.replyTicket.mockRejectedValueOnce({ status: 409, reason: 'SUPPORT_TICKET_CLOSED' }).mockResolvedValueOnce(detail())
    mocks.getTicket.mockResolvedValueOnce(detail({ status: 'processing' })).mockRejectedValueOnce({ status: 503 })
      .mockResolvedValueOnce(detail({ status: 'closed', closed_by_role: 'user' }))
    mocks.setTicketStatus.mockResolvedValueOnce(detail())
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const form = wrapper.get('form')
    const choice = wrapper.get<HTMLSelectElement>('[data-testid="ticket-reply-status"]')
    await choice.setValue('processing')
    await wrapper.get('textarea').setValue('unsent')
    await form.trigger('drop', { dataTransfer: { files: [new File(['png'], 'proof.png', { type: 'image/png' })] } })
    await flushPromises()
    await form.trigger('submit')
    await flushPromises()
    expect(mocks.getTicket).toHaveBeenCalledTimes(2)
    expect(mocks.getTicket).toHaveBeenLastCalledWith(7)
    expect(wrapper.get('fieldset').element.disabled).toBe(true)
    expect(wrapper.get('[data-testid="ticket-status"]').attributes('data-status')).toBe('closed')
    await wrapper.get('textarea').trigger('keydown.enter', { ctrlKey: true })
    await wrapper.get('[data-testid="ticket-load-error"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ticket-closed"]').text()).toContain('supportTickets.admin.closedByUser')
    await wrapper.get('[data-testid="ticket-reopen"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe('unsent')
    expect(choice.element.value).toBe('processing')
    expect(wrapper.find('[data-testid="ticket-send-failed"]').exists()).toBe(false)
    expect(mocks.replyTicket).toHaveBeenCalledTimes(1)
    expect(mocks.removeAttachment).not.toHaveBeenCalled()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenLastCalledWith(7, 'unsent', 'processing', [21])
  })

  it('does not interpret an attachment conflict as a ticket closure', async () => {
    mocks.replyTicket.mockRejectedValueOnce({ status: 409, reason: 'SUPPORT_TICKET_ATTACHMENT_BOUND' })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('textarea').setValue('editable')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.getTicket).toHaveBeenCalledTimes(1)
    expect(wrapper.get('fieldset').element.disabled).toBe(false)
    expect(wrapper.get('[data-testid="ticket-status"]').attributes('data-status')).toBe('pending')
  })

  it('holds the same draft over a remote close, then clears it on loss of the admin role', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('textarea').setValue('unsent')
    mocks.getTicket.mockResolvedValueOnce(detail({ status: 'closed', closed_by_role: 'user' }))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.find('textarea').exists()).toBe(false)
    mocks.setTicketStatus.mockResolvedValueOnce(detail())
    await wrapper.get('[data-testid="ticket-reopen"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe('unsent')
    mocks.auth.isAdmin = false
    await flushPromises()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(mocks.getTicket).toHaveBeenCalledTimes(2)
    mocks.auth.isAdmin = true
    await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe('')
  })

  it('queues a pre-review and receives its result on the next visible poll', async () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    mocks.reReviewTicket.mockResolvedValue(review('pending'))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const button = wrapper.get('[data-testid="ticket-ai-rereview"]')
    await button.trigger('click')
    await flushPromises()
    expect(mocks.reReviewTicket).toHaveBeenCalledWith(7)
    expect(mocks.success).toHaveBeenCalledWith('supportTickets.aiReview.queued')
    expect(button.attributes('disabled')).toBeDefined()
    mocks.getTicket.mockResolvedValueOnce(detail({ ai_review: review('success', { summary: 'Check the invoice' }) }))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.get('[data-testid="ticket-ai-summary"]').text()).toBe('Check the invoice')
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('drops a late review and resets draft, status and confirmation on route changes', async () => {
    let finish!: (result: SupportTicketAIReview) => void
    mocks.reReviewTicket.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-reply-status"]').setValue('closed')
    await wrapper.get('[data-testid="ticket-reply-body"]').setValue('old draft')
    await wrapper.get('[data-testid="ticket-ban-toggle"]').trigger('click')
    expect(wrapper.find('[data-testid="confirm"]').exists()).toBe(true)
    await wrapper.get('[data-testid="ticket-ai-rereview"]').trigger('click')
    mocks.getTicket.mockResolvedValueOnce(detail({ id: 8, title: 'Next ticket' }))
    mocks.route.params.id = '8'
    await flushPromises()
    finish(review('success', { summary: 'Old review' }))
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-title"]').text()).toBe('Next ticket')
    expect(wrapper.find('[data-testid="ticket-ai-summary"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="confirm"]').exists()).toBe(false)
    expect((wrapper.get('[data-testid="ticket-reply-body"]').element as HTMLTextAreaElement).value).toBe('')
    expect((wrapper.get('[data-testid="ticket-reply-status"]').element as HTMLSelectElement).value).toBe('replied')
    expect(mocks.success).not.toHaveBeenCalled()
  })

  it('keeps a restricted conversation with staff unless this reply has an explicit outcome', async () => {
    const blocked = detail({ user: { ...ticket(7).user!, support_ticket_banned: true } })
    mocks.getTicket.mockResolvedValue(blocked)
    mocks.getUserTicketBan.mockResolvedValue({ user_id: 42, support_ticket_banned: true, penalty_stage: 0 })
    mocks.replyTicket.mockResolvedValue(blocked)
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const outcome = wrapper.get<HTMLSelectElement>('[data-testid="ticket-reply-status"]')
    const body = wrapper.get('textarea')
    await body.setValue('following up')
    await body.trigger('keydown.enter', { ctrlKey: true })
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenLastCalledWith(7, 'following up', 'processing', [])
    await outcome.setValue('replied')
    await body.setValue('answered')
    await body.trigger('keydown.enter', { metaKey: true })
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenLastCalledWith(7, 'answered', 'replied', [])
    expect(outcome.element.value).toBe('processing')
  })

  it('follows a temporary restriction until it expires without replacing an explicit selection', async () => {
    vi.useFakeTimers()
    const expiry = new Date(Date.now() + 2_000).toISOString()
    mocks.getUserTicketBan.mockResolvedValue({ user_id: 42, support_ticket_banned: false, temp_banned_until: expiry })
    const automatic = mount(SupportTicketDetailView, { global: { stubs } })
    const manual = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const selector = '[data-testid="ticket-reply-status"]'
    const auto = automatic.get<HTMLSelectElement>(selector)
    const chosen = manual.get<HTMLSelectElement>(selector)
    expect(auto.element.value).toBe('processing')
    await chosen.setValue('replied')
    await chosen.setValue('processing')
    await vi.advanceTimersByTimeAsync(2_010)
    expect(auto.element.value).toBe('replied')
    expect(chosen.element.value).toBe('processing')
    expect(mocks.replyTicket).not.toHaveBeenCalled()
  })

  it('shows the penalty history and clears only the temporary restriction', async () => {
    const expiry = new Date(Date.now() + 60_000).toISOString()
    mocks.getUserTicketBan.mockResolvedValueOnce({
      user_id: 42, support_ticket_banned: false, temp_banned_until: expiry, penalty_stage: 1,
      events: [{ id: 1, kind: 'stage1_temp_ban', created_at: '2026-12-22T10:00:00Z', expires_at: expiry, reason: 'too_many_pending' }],
    })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(mocks.getUserTicketBan).toHaveBeenCalledWith(42)
    const events = wrapper.get('[data-testid="ticket-penalty-events"]').text()
    expect(events).toContain('supportTickets.admin.penaltyEventKinds.stage1_temp_ban')
    expect(events).toContain('supportTickets.admin.penaltyReasons.too_many_pending')
    await wrapper.get('[data-testid="ticket-temp-ban-clear"]').trigger('click')
    expect(mocks.clearUserTempBan).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.clearUserTempBan).toHaveBeenCalledWith(42)
    expect(mocks.setUserTicketBan).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="ticket-temp-ban-clear"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ticket-user"]').text()).toContain('supportTickets.admin.penaltyStageValue')
  })

  it('uses admin endpoints for both sides of the conversation and sends the selected upload once', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:ticket')
    URL.revokeObjectURL = vi.fn()
    const response = detail()
    response.messages[0].attachments = [{ id: 9, file_name: 'shot.png', size_bytes: 4, content_type: 'image/png', url: '/private', created_at: response.ticket.created_at }]
    mocks.getTicket.mockResolvedValueOnce(response)
    mocks.fetchBlob.mockResolvedValue(new Blob(['png']))
    mocks.upload.mockResolvedValue({ id: 21 })
    mocks.replyTicket.mockResolvedValue(detail())
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(mocks.fetchBlob).toHaveBeenCalledWith(9, true)
    const file = new File(['file'], 'reply.png', { type: 'image/png' })
    const form = wrapper.get('[data-testid="ticket-reply"]')
    await form.trigger('drop', { dataTransfer: { files: [file] } })
    await flushPromises()
    expect(mocks.upload).toHaveBeenCalledWith(file, true)
    await wrapper.get('[data-testid="ticket-reply-body"]').setValue('sent')
    await form.trigger('submit')
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenCalledWith(7, 'sent', 'replied', [21])
    expect(wrapper.find('[data-testid="ticket-attachment-item"]').exists()).toBe(false)
    expect(mocks.removeAttachment).not.toHaveBeenCalled()
  })

  it.each([true, false])('only deletes unbound uploads when closing a ticket (reply = %s)', async withReply => {
    URL.createObjectURL = vi.fn(() => 'blob:closing')
    URL.revokeObjectURL = vi.fn()
    mocks.upload.mockResolvedValueOnce({ id: 88 })
    mocks.setTicketStatus.mockResolvedValueOnce(detail({ status: 'closed' }))
    mocks.replyTicket.mockResolvedValueOnce(detail({ status: 'closed' }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    const form = wrapper.get('[data-testid="ticket-reply"]')
    await form.trigger('drop', { dataTransfer: { files: [new File(['png'], 'shot.png', { type: 'image/png' })] } })
    await flushPromises()
    if (withReply) {
      await wrapper.get('[data-testid="ticket-reply-status"]').setValue('closed')
      await wrapper.get('textarea').setValue('fixed')
      await form.trigger('submit')
    } else {
      await wrapper.get('[data-testid="ticket-close"]').trigger('click')
    }
    expect(mocks.setTicketStatus).not.toHaveBeenCalled()
    expect(mocks.replyTicket).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="ticket-closed"]').exists()).toBe(true)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:closing')
    if (withReply) {
      expect(mocks.replyTicket).toHaveBeenCalledWith(7, 'fixed', 'closed', [88])
      expect(mocks.removeAttachment).not.toHaveBeenCalled()
    } else {
      expect(mocks.removeAttachment).toHaveBeenCalledWith(88, true)
    }
  })

  it('does not undo a ban when an earlier history request returns late', async () => {
    let finish!: (result: unknown) => void
    mocks.getUserTicketBan.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    mocks.setUserTicketBan.mockResolvedValueOnce({ user_id: 42, support_ticket_banned: true, penalty_stage: 0 })
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-ban-toggle"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    finish({ user_id: 42, support_ticket_banned: false, penalty_stage: 0 })
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-ban-toggle"]').text()).toContain('supportTickets.admin.unbanUser')
  })

  it('shows the author and answers with the chosen status', async () => {
    mocks.replyTicket.mockResolvedValue(detail({ status: 'processing' }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(mocks.getTicket).toHaveBeenCalledWith(7)
    const user = wrapper.get('[data-testid="ticket-user"]')
    expect(user.text()).toContain('alice@example.com')
    expect(user.text()).toContain('alice')
    expect(user.text()).toContain('$12.50')
    expect(wrapper.findAll('[data-testid="ticket-message-author"]').map((item) => item.text())).toEqual(['supportTickets.detail.user', 'root'])

    await wrapper.get('[data-testid="ticket-reply-status"]').setValue('processing')
    const body = wrapper.get('[data-testid="ticket-reply-body"]')
    await body.setValue('字'.repeat(121))
    expect(wrapper.get('[data-testid="ticket-reply-send"]').attributes('disabled')).toBeDefined()
    await body.setValue('checking')
    await wrapper.get('[data-testid="ticket-reply"]').trigger('submit')
    await flushPromises()
    expect(mocks.replyTicket).toHaveBeenCalledWith(7, 'checking', 'processing', [])
    expect(mocks.refresh).toHaveBeenLastCalledWith(true)
    expect(wrapper.find('[data-testid="ticket-mark-processing"]').exists()).toBe(false)
  })

  it('marks processing, closes, reopens and deletes', async () => {
    mocks.setTicketStatus.mockImplementation(async (_id: number, status: string) => detail({ status: status as SupportTicket['status'], closed_by_role: 'admin' }))
    mocks.deleteTicket.mockResolvedValue(undefined)
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()

    await wrapper.get('[data-testid="ticket-mark-processing"]').trigger('click')
    await flushPromises()
    expect(mocks.setTicketStatus).toHaveBeenLastCalledWith(7, 'processing')
    await wrapper.get('[data-testid="ticket-close"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.setTicketStatus).toHaveBeenLastCalledWith(7, 'closed')
    expect(wrapper.find('[data-testid="ticket-reply"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ticket-closed"]').text()).toContain('supportTickets.admin.closedByAdmin')
    await wrapper.get('[data-testid="ticket-reopen"]').trigger('click')
    await flushPromises()
    expect(mocks.setTicketStatus).toHaveBeenLastCalledWith(7, 'pending')

    await wrapper.get('[data-testid="ticket-delete"]').trigger('click')
    expect(wrapper.get('[data-testid="confirm"]').text()).toContain('"id":7')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.deleteTicket).toHaveBeenCalledWith(7)
    expect(mocks.push).toHaveBeenCalledWith('/admin/support-tickets')
  })

  it('flags a deleted author', async () => {
    mocks.getTicket.mockResolvedValue(detail({ user: { ...ticket(7).user!, deleted: true } }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-user"]').text()).toContain('supportTickets.admin.deletedUser')
    expect(wrapper.find('[data-testid="ticket-ban-toggle"]').exists()).toBe(false)
  })

  it('bans and unbans the author from submitting tickets', async () => {
    mocks.setUserTicketBan.mockImplementation(async (userId: number, banned: boolean) => ({ user_id: userId, support_ticket_banned: banned, penalty_stage: 0 }))
    const wrapper = mount(SupportTicketDetailView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-user"]').text()).toContain('supportTickets.admin.ticketAccessNormal')

    await wrapper.get('[data-testid="ticket-ban-toggle"]').trigger('click')
    expect(wrapper.get('[data-testid="confirm"]').text()).toContain('supportTickets.admin.banConfirm')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.setUserTicketBan).toHaveBeenCalledWith(42, true)
    expect(wrapper.get('[data-testid="ticket-user"]').text()).toContain('supportTickets.admin.ticketAccessBanned')

    await wrapper.get('[data-testid="ticket-ban-toggle"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()
    expect(mocks.setUserTicketBan).toHaveBeenCalledWith(42, false)
    expect(wrapper.get('[data-testid="ticket-user"]').text()).toContain('supportTickets.admin.ticketAccessNormal')
  })
})
