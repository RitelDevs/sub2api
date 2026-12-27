import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import ProxiesView from '../ProxiesView.vue'
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/api/admin/autoConfig', () => ({ getAutoConfig: vi.fn().mockResolvedValue({ static_proxy_ids: [], revision: 'test' }), saveOAuthProxyPool: vi.fn() }))

const { list, create, update, batchCreate, getAllWithCount, showError } = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), update: vi.fn(), batchCreate: vi.fn(), getAllWithCount: vi.fn(), showError: vi.fn(),
}))
vi.mock('@/api/admin', () => ({ adminAPI: { proxies: { list, create, update, batchCreate, getAllWithCount } } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError, showInfo: vi.fn(), showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key }),
}))
const mountView = () => shallowMount(ProxiesView, {
  global: { plugins: [createPinia()], stubs: {
    ProxyForm: false, ProxyBackupSelect: false, ProxyBatchInput: false, SegmentedControl: false,
    AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
    TablePageLayout: { template: '<div><slot name="table" /></div>' },
    DataTable: { props: ['data'], template: '<div><div v-for="row in data" :key="row.id"><slot name="cell-actions" :row="row" /></div></div>' },
    BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
  } },
})
let wrapper: ReturnType<typeof mountView>
beforeEach(() => {
  vi.clearAllMocks()
  list.mockResolvedValue({ items: [{ id: 9, name: 'proxy', protocol: 'http', host: 'proxy.example', port: 8080, username: 'old-user', status: 'active' }], total: 1, pages: 1 })
  getAllWithCount.mockResolvedValue([])
  update.mockResolvedValue({})
})
afterEach(() => wrapper?.unmount())
async function edit() {
  wrapper = mountView(); await flushPromises()
  await wrapper.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click')
}
async function submit() {
  await wrapper.get('#edit-proxy-form').trigger('submit'); await flushPromises()
  expect(update).toHaveBeenCalledTimes(1)
  return update.mock.calls[0][1]
}

describe('proxy credential updates', () => {
  it('preserves the managed endpoint when renaming a Mihomo static proxy', async () => {
    list.mockResolvedValue({ items: [{ id: 9, name: 'Mihomo fixture', protocol: 'http', host: '127.0.0.1', port: 32000, mihomo_node_id: 'node-one', status: 'active' }], total: 1, pages: 1 })
    await edit()
    const inputs = wrapper.findAll<HTMLInputElement>('#edit-proxy-form input')
    expect(wrapper.get('#edit-proxy-form select').attributes('disabled')).toBeDefined()
    expect(inputs.find(input => input.element.value === '127.0.0.1')?.attributes('disabled')).toBeDefined()
    expect(wrapper.get('#edit-proxy-form input[type="password"]').attributes('disabled')).toBeDefined()
    const payload = await submit()
    expect(payload).not.toHaveProperty('host')
    expect(payload).not.toHaveProperty('port')
    expect(payload).not.toHaveProperty('protocol')
    expect(payload).not.toHaveProperty('username')
    expect(payload).not.toHaveProperty('password')
  })
  it('sends an explicit empty username when cleared', async () => {
    await edit()
    const username = wrapper.findAll<HTMLInputElement>('#edit-proxy-form input').find(input => input.element.value === 'old-user')!
    await username.setValue('')
    const payload = await submit()
    expect(payload.username).toBe('')
    expect(payload).not.toHaveProperty('password')
  })

  it('sends an explicit empty password when the user clears the field', async () => {
    await edit()
    await wrapper.get('#edit-proxy-form input[type="password"]').setValue('')
    expect((await submit()).password).toBe('')
  })

  it('omits an untouched password when saving other settings', async () => {
    await edit()
    const payload = await submit()
    expect(payload.username).toBe('old-user')
    expect(payload).not.toHaveProperty('password')
  })

  it('keeps trimming a replacement password', async () => {
    await edit()
    await wrapper.get('#edit-proxy-form input[type="password"]').setValue(' new-password ')
    expect((await submit()).password).toBe('new-password')
  })
})

describe('proxy editor sessions', () => {
  it('links the footer to the native form, rejects an empty name and keeps the draft during a failed request', async () => {
    let rejectCreate!: (error: unknown) => void
    create.mockReturnValueOnce(new Promise((_, reject) => { rejectCreate = reject }))
    wrapper = mountView()
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)
    await wrapper.get('[data-testid="proxy-create"]').trigger('click')
    const form = wrapper.get('#create-proxy-form')
    const button = wrapper.get('button[form="create-proxy-form"]')
    expect(button.attributes('type')).toBe('submit')
    await form.get('[id$="-name"]').setValue('   ')
    await form.get('[id$="-host"]').setValue(' example.test ')
    await form.trigger('submit')
    expect(showError).toHaveBeenCalledWith('admin.proxies.nameRequired')
    expect(create).not.toHaveBeenCalled()
    await form.get('[id$="-name"]').setValue(' example ')
    await Promise.all([form.trigger('submit'), form.trigger('submit')])
    expect(button.attributes('disabled')).toBeDefined()
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith({ name: 'example', protocol: 'http', host: 'example.test', port: 8080,
      username: null, password: null, expires_at: null, fallback_mode: 'none', backup_proxy_id: null, expiry_warn_days: 7 })
    rejectCreate({ response: { data: { detail: 'try again' } } })
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('try again')
    expect(form.get<HTMLInputElement>('[id$="-name"]').element.value).toBe(' example ')
    expect(button.attributes('disabled')).toBeUndefined()
    create.mockResolvedValueOnce({})
    await form.trigger('submit')
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(getAllWithCount).not.toHaveBeenCalled()
  })

  it('loads backups on demand, retries a failed catalog and excludes the edited proxy', async () => {
    getAllWithCount.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([
      { id: 9, name: 'self', host: 'localhost', port: 3000 }, { id: 4, name: 'backup', host: '::1', port: 8080 },
    ])
    await edit()
    expect(getAllWithCount).not.toHaveBeenCalled()
    const fallback = wrapper.get('select[aria-describedby]')
    await fallback.setValue('proxy')
    await flushPromises()
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    const selector = wrapper.getComponent({ name: 'Select' })
    expect(selector.props('options')).toEqual([{ value: 4, label: 'backup ([::1]:8080)' }])
    await wrapper.get('form').trigger('submit')
    expect(update).not.toHaveBeenCalled()
    selector.vm.$emit('update:modelValue', 4)
    await fallback.setValue('direct')
    expect(await submit()).toMatchObject({ fallback_mode: 'direct', backup_proxy_id: null })
  })

  it('uses the creation date for preset days, syncs a manual date and submits the original warning threshold', async () => {
    list.mockResolvedValue({ items: [{ id: 1, name: 'Expired', host: 'test', port: 80, status: 'expired',
      protocol: 'https', expiry_warn_days: 11, created_at: '2024-02-22T12:00:00' }], total: 1, pages: 1 })
    await edit()
    const date = wrapper.get<HTMLInputElement>('input[type="date"]')
    const days = wrapper.get<HTMLInputElement>('input[min="0"]')
    expect(Number(days.attributes('max'))).toBeGreaterThan(180)
    await wrapper.get('button[aria-pressed]').trigger('click')
    expect(date.element.value).toBe('2024-02-29')
    expect(days.element.value).toBe('7')
    await days.setValue('0')
    expect(date.element.value).toBe('')
    await date.setValue('2024-03-01')
    expect(days.element.value).toBe('8')
    expect(await submit()).toMatchObject({ status: 'inactive', expiry_warn_days: 11, expires_at: Date.UTC(2024, 2, 1) / 1000 })
  })

  it('switches to batch by keyboard, preserves drafts across modes and clears them after submission', async () => {
    batchCreate.mockResolvedValueOnce({ created: 1, skipped: 0 })
    wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid="proxy-create"]').trigger('click')
    await wrapper.get('[id$="-name"]').setValue('draft')
    const switchMode = (key: string) => wrapper.get('button[aria-checked="true"]').trigger('keydown', { key })
    await switchMode('ArrowRight')
    const submitButton = wrapper.get('button[type="submit"]')
    expect(submitButton.attributes('disabled')).toBeDefined()
    await wrapper.get('textarea').setValue('http://[::1]:80\nhttp://[::1]:80\ninvalid')
    expect(wrapper.get('[aria-live="polite"]').text()).toContain('admin.proxies.duplicateCount')
    expect(wrapper.get('[aria-live="polite"]').text()).toContain('admin.proxies.invalidCount')
    await switchMode('ArrowLeft')
    expect(wrapper.get<HTMLInputElement>('[id$="-name"]').element.value).toBe('draft')
    await switchMode('ArrowRight')
    expect(submitButton.attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(batchCreate).toHaveBeenCalledWith([{ protocol: 'http', host: '::1', port: 80, username: '', password: '' }])
    expect(create).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="proxy-create"]').trigger('click')
    expect(wrapper.get<HTMLInputElement>('[id$="-name"]').element.value).toBe('')
    await switchMode('ArrowRight')
    expect(wrapper.get<HTMLTextAreaElement>('textarea').element.value).toBe('')
  })
})
