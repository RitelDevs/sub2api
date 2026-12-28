import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TicketMessageBody from '../TicketMessageBody.vue'
import TicketConversation from '../TicketConversation.vue'
import TicketReplyBox from '../TicketReplyBox.vue'
import CreateTicketDialog from '../CreateTicketDialog.vue'
import type { SupportTicketMessage, SupportTicketUserSummary } from '@/api/supportTickets'

const mocks = vi.hoisted(() => ({ createTicket: vi.fn(), list: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('vue-i18n', async () => ({
  ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 42 } }) }))
vi.mock('@/stores/supportTickets', () => ({ useSupportTicketStore: () => ({ limitStatus: 'ready' }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.success, showError: mocks.error }) }))
vi.mock('@/api/supportTickets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/supportTickets')>()),
  createTicket: mocks.createTicket,
  listMyTickets: mocks.list,
}))

const DialogStub = { props: ['show', 'title'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' }
const stubs = { BaseDialog: DialogStub }

const message = (id: number, role: 'user' | 'admin', extra: Partial<SupportTicketMessage> = {}): SupportTicketMessage => ({
  id, author_role: role, body: `message ${id}`, created_at: '2026-10-07T06:00:00Z', ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ticket message body', () => {
  it('shows HTML in a message as text and only links http(s)', () => {
    const wrapper = mount(TicketMessageBody, { props: { text: '<img src=x onerror=alert(1)> see https://img.test/a.png\nnext line javascript:alert(1)' } })
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toContain('<img src=x onerror=alert(1)>')
    const links = wrapper.findAll('[data-testid="ticket-link"]')
    expect(links).toHaveLength(1)
    expect(links[0].attributes()).toMatchObject({ href: 'https://img.test/a.png', target: '_blank', rel: 'noopener noreferrer nofollow' })
    expect(wrapper.get('p').classes()).toContain('whitespace-pre-wrap')
  })
})

describe('ticket conversation', () => {
  const messages = [message(1, 'user'), message(2, 'admin', { author_name: 'root' })]

  it('names the sides from the user point of view', () => {
    const wrapper = mount(TicketConversation, { props: { messages, viewer: 'user' } })
    const rows = wrapper.findAll('[data-testid="ticket-message"]')
    expect(rows.map((row) => row.get('[data-testid="ticket-message-author"]').text())).toEqual(['supportTickets.detail.you', 'supportTickets.detail.staff'])
  })

  it('shows admins which admin answered', () => {
    const wrapper = mount(TicketConversation, { props: { messages: [...messages, message(3, 'admin')], viewer: 'admin' } })
    const rows = wrapper.findAll('[data-testid="ticket-message"]')
    expect(rows.map((row) => row.get('[data-testid="ticket-message-author"]').text())).toEqual(['supportTickets.detail.user', 'root', 'supportTickets.detail.staff'])
  })
})

describe('ticket reply box', () => {
  it('keeps a draft while waiting for the limit and rechecks shortcuts after it arrives', async () => {
    const wrapper = mount(TicketReplyBox, { props: { modelValue: '  👩‍💻\t字  ', placeholder: 'p', maxChars: undefined } })
    const field = wrapper.get('textarea')
    const enter = (keys: Record<string, boolean>) => field.trigger('keydown', { key: 'Enter', ...keys })
    await enter({ ctrlKey: true })
    await wrapper.setProps({ maxChars: 4 })
    await enter({ metaKey: true })
    expect(wrapper.get('[data-testid="ticket-reply-counter"]').text()).toContain('"count":5,"max":4')
    expect(wrapper.emitted('submit')).toBeUndefined()
    await wrapper.setProps({ maxChars: 5 })
    await enter({ ctrlKey: true, isComposing: true })
    await enter({ metaKey: true })
    expect(wrapper.emitted('submit')).toEqual([['👩‍💻\t字', []]])
  })

  it('sends the trimmed draft and refuses empty or too long text', async () => {
    const wrapper = mount(TicketReplyBox, { props: { modelValue: '', placeholder: 'p', maxChars: 10000, 'onUpdate:modelValue': (value: string) => wrapper.setProps({ modelValue: value }) } })
    const send = wrapper.get('[data-testid="ticket-reply-send"]')
    expect(send.attributes('disabled')).toBeDefined()
    await wrapper.get('textarea').setValue('  fixed?  ')
    expect(send.attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toEqual([['fixed?', []]])

    await wrapper.get('textarea').trigger('keydown', { key: 'Enter', ctrlKey: true })
    expect(wrapper.emitted('submit')).toHaveLength(2)

    await wrapper.get('textarea').setValue('字'.repeat(5001))
    expect(wrapper.get('[data-testid="ticket-reply-counter"]').text()).toContain('"count":5001,"max":5000')
    expect(wrapper.get('[data-testid="ticket-reply-body"]').attributes('aria-invalid')).toBe('true')
    expect(send.attributes('disabled')).toBeDefined()

    await wrapper.setProps({ modelValue: 'ok', sending: true })
    expect(send.text()).toBe('supportTickets.detail.sending')
    expect(send.attributes('disabled')).toBeDefined()
  })
})

describe('create ticket dialog', () => {
  const summary = (extra: Partial<SupportTicketUserSummary> = {}): SupportTicketUserSummary => ({
    unread_count: 0, open_count: 1, max_open: 5, categories: ['账户与充值', '其他'], notice: '工作时间 9–21 点', banned: false, max_message_chars: 10000, ...extra,
  })

  it('prefills editable references and sends only after explicit submission', async () => {
    mocks.createTicket.mockResolvedValue({ ticket: { id: 9, user_id: 42 }, messages: [message(1, 'user')] })
    const wrapper = mount(CreateTicketDialog, { props: { show: true, summary: summary({ categories: [] }), initialDraft: { body: 'request_id: req_123\norder_id: 42\n\n' } }, global: { stubs } })
    expect((wrapper.get('[data-testid="ticket-body"]').element as HTMLTextAreaElement).value).toContain('request_id: req_123')
    expect(mocks.createTicket).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('supportTickets.form.secretWarning')
    expect(wrapper.find('[data-testid="ticket-body-counter"]').exists()).toBe(true)
    await wrapper.get('[data-testid="ticket-title"]').setValue('Please check')
    await wrapper.get('[data-testid="ticket-body"]').setValue('request_id: req_123\norder_id: 42\nI was charged twice.')
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(mocks.createTicket).toHaveBeenCalledWith({ category: '', title: 'Please check', body: 'request_id: req_123\norder_id: 42\nI was charged twice.', attachment_ids: [] })
  })

  it('waits for the real summary before permitting submission', async () => {
    const wrapper = mount(CreateTicketDialog, { props: { show: true, summary: null, initialDraft: { title: 'help', body: 'order_id: 42' } }, global: { stubs } })
    expect(wrapper.get('[data-testid="ticket-submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(mocks.createTicket).not.toHaveBeenCalled()
  })

  it('checks each cleaned field against its own storage limit without rewriting the request', async () => {
    const title = '😀'.repeat(98) + '  \t中'
    const body = ' ' + '字'.repeat(4998) + '\r\n\u0000😀 '
    const wrapper = mount(CreateTicketDialog, {
      props: { show: true, summary: summary({ categories: [] }), initialDraft: { title: title + '!', body } },
      global: { stubs },
    })
    await wrapper.get('form').trigger('submit')
    expect(mocks.createTicket).not.toHaveBeenCalled()
    expect(wrapper.get('#ticket-title-error').text()).toContain('"max":100')
    expect(wrapper.get('#ticket-body-counter').text()).toContain('"count":5000,"max":5000')
    await wrapper.get('#support-ticket-title').setValue(title)
    await wrapper.get('form').trigger('submit')
    expect(mocks.createTicket).toHaveBeenCalledWith({ category: '', title, body: body.trim(), attachment_ids: [] })
    await wrapper.get('textarea').setValue(' \u0000\u0085 ')
    await wrapper.get('form').trigger('submit')
    expect(mocks.createTicket).toHaveBeenCalledTimes(1)
  })

  it('applies the configured code point limit to prefilled titles and edited messages', async () => {
    const wrapper = mount(CreateTicketDialog, {
      props: { show: true, summary: summary({ categories: [], max_message_chars: 2 }), initialDraft: { title: 'abc', body: '👍👍' } },
      global: { stubs },
    })
    const submit = wrapper.get('[data-testid="ticket-submit"]')
    expect(submit.attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="ticket-title"]').attributes('aria-invalid')).toBe('true')
    await wrapper.get('[data-testid="ticket-title"]').setValue('👍好')
    expect(submit.attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="ticket-body"]').setValue('👍👍!')
    expect(wrapper.get('[data-testid="ticket-body-counter"]').text()).toContain('"count":3,"max":2')
    expect(submit.attributes('disabled')).toBeDefined()
  })

  it.each([{ banned: true }, { temp_banned_until: '2099-01-01T00:00:00Z' }])('blocks restricted creation from other entry points (%o)', async restriction => {
    const wrapper = mount(CreateTicketDialog, {
      props: { show: true, summary: summary({ categories: [], ...restriction }), initialDraft: { title: 'Help', body: 'Please check' } },
      global: { stubs },
    })
    expect(wrapper.get('[data-testid="ticket-submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="ticket-attachment-add"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(mocks.createTicket).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('needs a category, title and body, then submits trimmed values', async () => {
    const detail = { ticket: { id: 9, user_id: 42 }, messages: [message(1, 'user')] }
    mocks.createTicket.mockResolvedValue(detail)
    const wrapper = mount(CreateTicketDialog, { props: { show: false, summary: summary() }, global: { stubs } })
    await wrapper.setProps({ show: true })
    expect(wrapper.get('[data-testid="ticket-notice"]').text()).toBe('工作时间 9–21 点')
    const submit = wrapper.get('[data-testid="ticket-submit"]')
    await wrapper.get('[data-testid="ticket-title"]').setValue('  401 报错 ')
    await wrapper.get('[data-testid="ticket-body"]').setValue(' key 用不了 ')
    expect(submit.attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="ticket-category"]').setValue('其他')
    expect(submit.attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.createTicket).toHaveBeenCalledWith({ category: '其他', title: '401 报错', body: 'key 用不了', attachment_ids: [] })
    expect(mocks.success).toHaveBeenCalledWith('supportTickets.form.created')
    expect(wrapper.emitted('created')).toEqual([[detail]])
  })

  it('skips the category without categories and blocks at the open limit', async () => {
    mocks.createTicket.mockResolvedValue({ ticket: { id: 1, user_id: 42 }, messages: [message(1, 'user')] })
    const wrapper = mount(CreateTicketDialog, { props: { show: true, summary: summary({ categories: [], notice: '' }) }, global: { stubs } })
    expect(wrapper.find('[data-testid="ticket-category"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ticket-notice"]').exists()).toBe(false)
    await wrapper.get('[data-testid="ticket-title"]').setValue('t')
    await wrapper.get('[data-testid="ticket-body"]').setValue('b')
    expect(wrapper.get('[data-testid="ticket-submit"]').attributes('disabled')).toBeUndefined()

    await wrapper.setProps({ summary: summary({ categories: [], open_count: 5 }) })
    expect(wrapper.get('[data-testid="ticket-open-limit"]').text()).toContain('"max":5')
    expect(wrapper.get('[data-testid="ticket-submit"]').attributes('disabled')).toBeDefined()
  })

  it('requires a successful list check and explicit confirmation after a lost creation receipt', async () => {
    mocks.createTicket.mockRejectedValueOnce({ status: 0, code: 'ERR_NETWORK' })
    mocks.list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ items: [], total: 0 })
    const wrapper = mount(CreateTicketDialog, {
      props: { show: true, summary: summary({ categories: [] }), initialDraft: { title: 'help', body: 'my question' } },
      global: { stubs: { ...stubs, ConfirmDialog: { props: ['show'], emits: ['confirm'], template: '<button v-if="show" id="agree" @click="$emit(\'confirm\')" />' } } },
    })
    const form = wrapper.get('form')
    await form.trigger('submit'); await flushPromises()
    const check = wrapper.get('[data-testid="ticket-delivery-check"]')
    await check.trigger('click'); await flushPromises()
    await form.trigger('submit')
    expect(wrapper.get('[data-testid="ticket-submit"]').attributes('disabled')).toBeDefined()
    await check.trigger('click'); await flushPromises()
    await form.trigger('submit'); await flushPromises()
    expect(mocks.createTicket).toHaveBeenCalledTimes(1)
    expect(wrapper.get('textarea').element.value).toBe('my question')
    await wrapper.get('#agree').trigger('click'); await flushPromises()
    expect(mocks.createTicket).toHaveBeenCalledTimes(2)
  })

  it('shows the server reason and keeps the question editable for retry', async () => {
    mocks.createTicket.mockRejectedValueOnce({ reason: 'SUPPORT_TICKET_TOO_FAST', metadata: { max: '5' }, message: 'fast' })
    const wrapper = mount(CreateTicketDialog, { props: { show: true, summary: summary({ categories: [] }) }, global: { stubs } })
    await wrapper.get('[data-testid="ticket-title"]').setValue('t')
    await wrapper.get('[data-testid="ticket-body"]').setValue('b')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.error).toHaveBeenCalledWith('supportTickets.errors.SUPPORT_TICKET_TOO_FAST:{"max":"5"}')
    expect(wrapper.emitted('created')).toBeUndefined()
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('b')
    const created = { ticket: { id: 7, user_id: 42 }, messages: [message(1, 'user')] }
    mocks.createTicket.mockResolvedValueOnce(created)
    await wrapper.get('textarea').setValue('updated')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.createTicket).toHaveBeenLastCalledWith({ title: 't', category: '', body: 'updated', attachment_ids: [] })
    expect(wrapper.emitted('created')).toEqual([[created]])
  })
})
