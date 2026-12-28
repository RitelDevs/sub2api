import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CreateTicketDialog from '../CreateTicketDialog.vue'
import TicketAttachmentPicker from '../TicketAttachmentPicker.vue'
import TicketAttachmentGallery from '../TicketAttachmentGallery.vue'
import TicketReplyBox from '../TicketReplyBox.vue'
import type { SupportTicketAttachment } from '@/api/supportTickets'

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  fetchBlob: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('vue-i18n', async () => ({
  ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 42 } }) }))
vi.mock('@/stores/supportTickets', () => ({ useSupportTicketStore: () => ({ limitStatus: 'ready' }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.success, showError: mocks.error }) }))
vi.mock('@/api/supportTickets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/supportTickets')>()),
  createTicket: mocks.create,
  uploadTicketAttachment: mocks.upload,
  deleteTicketAttachment: mocks.remove,
  fetchTicketAttachmentBlob: mocks.fetchBlob,
}))

const pngFile = (name = 'shot.png', size = 4) => new File([new Uint8Array(size)], name, { type: 'image/png' })
const uploaded = (id: number): SupportTicketAttachment => ({
  id, file_name: 'shot.png', content_type: 'image/png', size_bytes: 4,
  url: `/api/v1/support-tickets/attachments/${id}`, created_at: '2026-10-07T06:00:00Z',
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.remove.mockResolvedValue(undefined)
  let counter = 0
  URL.createObjectURL = vi.fn(() => `blob:mock-${++counter}`)
  URL.revokeObjectURL = vi.fn()
})

describe('ticket attachment picker', () => {
  it('uploads a picked file and reports the bound id once ready', async () => {
    mocks.upload.mockResolvedValue(uploaded(101))
    const wrapper = mount(TicketAttachmentPicker)
    await (wrapper.vm as unknown as { addFiles: (files: File[]) => void }).addFiles([pngFile()])
    await flushPromises()
    expect(mocks.upload).toHaveBeenCalledWith(expect.any(File), false)
    const item = wrapper.get('[data-testid="ticket-attachment-item"]')
    expect(item.attributes('data-status')).toBe('ready')
    expect(wrapper.emitted('change')?.at(-1)).toEqual([{ ids: [101], pending: false, failed: false }])
  })

  it('accepts files from a paste event and prevents the default text paste', async () => {
    mocks.upload.mockResolvedValue(uploaded(7))
    const wrapper = mount(TicketAttachmentPicker)
    const preventDefault = vi.fn()
    ;(wrapper.vm as unknown as { handlePaste: (event: unknown) => void }).handlePaste({
      clipboardData: { files: [pngFile('pasted.png')] },
      preventDefault,
    })
    expect(preventDefault).toHaveBeenCalled()
    await flushPromises()
    expect(mocks.upload).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('[data-testid="ticket-attachment-item"]')).toHaveLength(1)
  })

  it('rejects non-images and oversize files before uploading', async () => {
    const wrapper = mount(TicketAttachmentPicker, { props: { maxBytes: 10, maxPerMessage: 2 } })
    const vm = wrapper.vm as unknown as { addFiles: (files: File[]) => void }
    vm.addFiles([new File(['hello'], 'notes.txt', { type: 'text/plain' })])
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-attachment-error"]').text()).toBe('supportTickets.attachments.typeOnly')
    vm.addFiles([pngFile('big.png', 64)])
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-attachment-error"]').text()).toContain('supportTickets.attachments.tooLarge')
    expect(mocks.upload).not.toHaveBeenCalled()
    expect(wrapper.findAll('[data-testid="ticket-attachment-item"]')).toHaveLength(0)
  })

  it('caps the strip at the per-message limit', async () => {
    mocks.upload.mockResolvedValue(uploaded(1))
    const wrapper = mount(TicketAttachmentPicker, { props: { maxPerMessage: 1 } })
    const vm = wrapper.vm as unknown as { addFiles: (files: File[]) => void }
    vm.addFiles([pngFile('a.png'), pngFile('b.png')])
    await flushPromises()
    expect(wrapper.findAll('[data-testid="ticket-attachment-item"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="ticket-attachment-error"]').text()).toContain('supportTickets.attachments.tooMany')
  })

  it('deletes the server upload when a ready image is removed', async () => {
    mocks.upload.mockResolvedValue(uploaded(55))
    const wrapper = mount(TicketAttachmentPicker)
    await (wrapper.vm as unknown as { addFiles: (files: File[]) => void }).addFiles([pngFile()])
    await flushPromises()
    await wrapper.get('[data-testid="ticket-attachment-remove"]').trigger('click')
    await flushPromises()
    expect(mocks.remove).toHaveBeenCalledWith(55, false)
    expect(wrapper.findAll('[data-testid="ticket-attachment-item"]')).toHaveLength(0)
    expect(wrapper.emitted('change')?.at(-1)).toEqual([{ ids: [], pending: false, failed: false }])
  })

  it('skips protected IDs on removal and teardown but releases a new upload', async () => {
    for (const id of [40, 41, 42]) mocks.upload.mockResolvedValueOnce(uploaded(id))
    const wrapper = mount(TicketReplyBox, {
      props: { admin: true, modelValue: 'draft', placeholder: 'p', maxChars: 100, protectedIds: [40, 41] },
    })
    await wrapper.trigger('drop', { dataTransfer: { files: [pngFile('a'), pngFile('b'), pngFile('c')] } })
    await flushPromises()
    await wrapper.get('[data-testid="ticket-attachment-remove"]').trigger('click')
    wrapper.unmount()
    expect(mocks.remove.mock.calls).toEqual([[42, true]])
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3)
  })

  it('releases an image removed before its upload completes', async () => {
    let finish!: (result: SupportTicketAttachment) => void
    mocks.upload.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = mount(TicketAttachmentPicker, { props: { admin: true } })
    await wrapper.trigger('drop', { dataTransfer: { files: [pngFile()] } })
    await wrapper.get('[data-testid="ticket-attachment-remove"]').trigger('click')
    finish(uploaded(42))
    await flushPromises()
    expect(mocks.remove).toHaveBeenCalledWith(42, true)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-1')
    expect(wrapper.emitted('change')?.at(-1)).toEqual([{ ids: [], pending: false, failed: false }])
  })

  it('retries a failed paste, keeps the draft on a failed submit and discards it on close', async () => {
    mocks.upload.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(uploaded(11))
    mocks.create.mockRejectedValueOnce({ status: 400, reason: 'SUPPORT_TICKET_TOO_FAST' })
    const wrapper = mount(CreateTicketDialog, {
      props: {
        show: true, initialDraft: { title: 'help', body: 'see image' },
        summary: { categories: [], open_count: 0, max_open: 5, unread_count: 0, banned: false, notice: '', max_message_chars: 50, attachment_max_per_message: 1 },
      },
      global: { stubs: { BaseDialog: { props: ['show'], template: '<div v-if="show"><slot/><slot name="footer"/></div>' } } },
    })
    await wrapper.get('textarea').trigger('paste', { clipboardData: { files: [pngFile()] } })
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    expect(mocks.create).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="ticket-attachment-retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-attachment-add"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.create).toHaveBeenCalledWith({ category: '', title: 'help', body: 'see image', attachment_ids: [11] })
    expect(wrapper.get('[data-testid="ticket-attachment-item"]').attributes('data-status')).toBe('ready')
    expect(mocks.remove).not.toHaveBeenCalled()
    await wrapper.setProps({ show: false })
    expect(mocks.remove).toHaveBeenCalledTimes(1)
    expect(mocks.remove).toHaveBeenCalledWith(11, false)
    await wrapper.setProps({ show: true })
    expect(wrapper.find('[data-testid="ticket-attachment-item"]').exists()).toBe(false)
  })

  it('keeps uploads while editing and ignores new drops and removal while sending', async () => {
    mocks.upload.mockResolvedValueOnce(uploaded(13))
    const wrapper = mount(TicketReplyBox, { props: { modelValue: 'draft', placeholder: 'p', maxChars: 120 } })
    await wrapper.trigger('drop', { dataTransfer: { files: [pngFile()] } })
    await flushPromises()
    await wrapper.setProps({ modelValue: '' })
    await wrapper.setProps({ modelValue: 'changed', sending: true })
    await wrapper.trigger('drop', { dataTransfer: { files: [pngFile()] } })
    expect(mocks.upload).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="ticket-attachment-remove"]').attributes('disabled')).toBeDefined()
    await wrapper.setProps({ sending: false })
    await wrapper.trigger('submit')
    expect(wrapper.emitted('submit')).toEqual([['changed', [13]]])
  })

  it('blocks sending while an upload is in flight or failed', async () => {
    let resolveUpload: (value: SupportTicketAttachment) => void = () => {}
    mocks.upload.mockImplementation(() => new Promise<SupportTicketAttachment>((resolve) => { resolveUpload = resolve }))
    const wrapper = mount(TicketReplyBox, {
      props: { modelValue: 'hello', placeholder: 'p', maxChars: 120, 'onUpdate:modelValue': () => {} },
    })
    const picker = wrapper.findComponent(TicketAttachmentPicker)
    await (picker.vm as unknown as { addFiles: (files: File[]) => void }).addFiles([pngFile()])
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-reply-send"]').attributes('disabled')).toBeDefined()
    resolveUpload(uploaded(9))
    await flushPromises()
    expect(wrapper.get('[data-testid="ticket-reply-send"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toEqual([['hello', [9]]])
  })
})

describe('ticket attachment gallery', () => {
  const BaseDialogStub = {
    props: ['show', 'title'],
    template: '<div v-if="show" data-testid="lightbox"><slot /></div>',
  }

  it('retries a failed thumbnail and revokes it when polling removes the image', async () => {
    mocks.fetchBlob.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(new Blob(['png']))
    const wrapper = mount(TicketAttachmentGallery, {
      props: { attachments: [uploaded(5)], admin: true }, global: { stubs: { BaseDialog: BaseDialogStub } },
    })
    await flushPromises()
    const thumb = wrapper.get('[data-testid="ticket-attachment-thumb"]')
    expect(thumb.text()).toBe('common.retry')
    await thumb.trigger('click')
    await flushPromises()
    expect(thumb.get('img').attributes('src')).toBe('blob:mock-1')
    await wrapper.setProps({ attachments: [uploaded(5)] })
    expect(mocks.fetchBlob).toHaveBeenCalledTimes(2)
    await wrapper.setProps({ attachments: [] })
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-1')
  })

  it('loads thumbnails through the authenticated API and opens the full image', async () => {
    mocks.fetchBlob.mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
    const wrapper = mount(TicketAttachmentGallery, {
      props: { attachments: [uploaded(3)] },
      global: { stubs: { BaseDialog: BaseDialogStub } },
    })
    await flushPromises()
    expect(mocks.fetchBlob).toHaveBeenCalledWith(3, false)
    const thumb = wrapper.get('[data-testid="ticket-attachment-thumb"] img')
    expect(thumb.attributes('src')).toContain('blob:mock')
    await wrapper.get('[data-testid="ticket-attachment-thumb"]').trigger('click')
    expect(wrapper.get('[data-testid="ticket-attachment-full"]').attributes('src')).toContain('blob:mock')
  })
})
