import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import BatchImageGuideView from '../BatchImageGuideView.vue'
import DataTable from '@/components/common/DataTable.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'

const mocks = vi.hoisted(() => ({
  submit: vi.fn(), cancel: vi.fn(), remove: vi.fn(), download: vi.fn(), save: vi.fn(),
  keys: vi.fn(), models: vi.fn(), jobs: vi.fn(), job: vi.fn(), items: vi.fn(), content: vi.fn(), copy: vi.fn(), error: vi.fn(),
}))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => key.endsWith('estimatedOutputValue') ? `${values?.images}/${values?.prompts}` : key, locale: ref('en') }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ apiBaseUrl: '', fetchPublicSettings: vi.fn().mockResolvedValue(undefined), showError: mocks.error, showSuccess: vi.fn() }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: mocks.copy }) }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: mocks.keys } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true, isSimpleMode: false, user: { id: 1 } }) }))
vi.mock('@/api/batchImage', () => ({
  listBatchImageJobs: mocks.jobs, getBatchImageJob: mocks.job, listBatchImageItems: mocks.items,
  getBatchImageItemContent: mocks.content, listBatchImageModels: mocks.models,
  cancelBatchImageJob: mocks.cancel, deleteBatchImageJobRecord: mocks.remove, downloadBatchImageZip: mocks.download, saveBlob: mocks.save, submitBatchImageJob: mocks.submit,
}))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
enableAutoUnmount(afterEach)
function viewport(desktop: boolean) {
  vi.stubGlobal('innerWidth', desktop ? 1440 : 390)
}
function job(id: string, parent: string | null = null) {
  return { id, object: 'batch_image_job', task_name: id, parent_batch_id: parent, status: 'completed', model: 'gemini', provider: 'gemini_api', item_count: 200, success_count: 200, fail_count: 0, estimated_cost: 0, hold_amount: 0, actual_cost: 0, created_at: 1, submitted_at: 1, settled_at: 1, downloaded_at: null }
}
function item(index = 0) {
  return { custom_id: `img_${index}`, status: 'succeeded', prompt_preview: `Complete original prompt ${index}`, mime_type: 'image/png', file_extension: 'png', image_count: 1, error: null }
}
beforeEach(() => {
  vi.resetAllMocks(); localStorage.clear(); viewport(true)
  mocks.keys.mockResolvedValue({ items: [{ id: 42, key: 'sk-synthetic', name: 'Synthetic key', status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true } }] })
  mocks.models.mockResolvedValue({ data: [{ id: 'fixture-model' }] })
  mocks.jobs.mockResolvedValue({ data: [job('parent'), job('child', 'parent')], has_more: false })
  mocks.job.mockResolvedValue(job('parent'))
  mocks.items.mockResolvedValue({ data: [item()] })
  mocks.content.mockResolvedValue(new Blob(['image'], { type: 'image/png' }))
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('Use original blob')))
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn().mockReturnValue('blob:synthetic'); static revokeObjectURL = vi.fn() })
})
async function mountBatch() {
  const wrapper = mount(BatchImageGuideView, { attachTo: document.body, global: { stubs: {
    AppLayout: { template: '<main><slot name="actions"/><slot/></main>' },
    TablePageLayout: { template: '<div><slot name="header"/><slot name="filters"/><slot name="table"/><slot name="pagination"/><slot/></div>' },
    BaseDialog: { props: {show: Boolean, title: String}, template: '<section v-if="show" :data-dialog="title"><button class="dialog-close" @click="$emit(\'close\')"/><div class="test-dialog-body" style="max-height:260px;overflow-y:auto"><slot/></div><slot name="footer"/></section>' },
    Icon: true, RouterLink: true, 'i18n-t': true,
  } } })
  await flushPromises()
  return wrapper
}
async function openBatch() {
  const wrapper = await mountBatch()
  await wrapper.get('button[aria-label="batchImage.actions.viewDetail"]').trigger('click')
  await flushPromises()
  return wrapper
}
function detailTable(wrapper: Awaited<ReturnType<typeof openBatch>>) {
  return wrapper.findAllComponents(DataTable).find(table => table.props('columnOrderKey') === 'user-batch-image-items')!
}

describe('Batch image detail shared records', () => {
  it('stops directory pagination on exit, including when the transport resolves late', async () => {
    let finish!: (result: unknown) => void
    mocks.keys.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = await mountBatch()
    const signal = mocks.keys.mock.calls[0][3].signal
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    finish({ items: [{ status: 'inactive' }], pages: 2 })
    await flushPromises()
    expect(mocks.keys).toHaveBeenCalledOnce()
    expect(mocks.jobs).not.toHaveBeenCalled()
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('loads models only when creating, cancels on close and retries without refreshing jobs', async () => {
    let finish!: (result: unknown) => void
    mocks.models.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockRejectedValueOnce(new Error('offline'))
    const wrapper = await mountBatch()
    expect(mocks.models).not.toHaveBeenCalled()
    const create = wrapper.get('main button.btn-primary')
    await create.trigger('click')
    const signal = mocks.models.mock.calls[0][1]
    await wrapper.get('.dialog-close').trigger('click')
    await flushPromises()
    expect(signal.aborted).toBe(true)
    await create.trigger('click')
    await flushPromises()
    await wrapper.get('[data-dialog="batchImage.create.title"] [role="alert"] button').trigger('click')
    await flushPromises()
    finish({ data: [{ id: 'late-model' }] })
    await flushPromises()
    expect(wrapper.find('option[value="fixture-model"]').exists()).toBe(true)
    expect(wrapper.find('option[value="late-model"]').exists()).toBe(false)
    expect(mocks.models).toHaveBeenCalledTimes(3)
    expect(mocks.jobs).toHaveBeenCalledOnce()
  })

  it('loads eligible keys from later pages and requests jobs once per distinct key', async () => {
    const eligible = { status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true } }
    const first = { ...eligible, id: 101, key: 'fixture-101' }
    mocks.keys.mockResolvedValueOnce({ items: [{ id: 1, status: 'inactive' }], pages: 3 })
      .mockResolvedValueOnce({ items: [first], pages: 3 })
      .mockResolvedValueOnce({ items: [first, { ...eligible, id: 202, key: 'fixture-202' }], pages: 3 })
    await mountBatch()
    expect(mocks.keys.mock.calls.map(([page]) => page)).toEqual([1, 2, 3])
    expect(mocks.jobs.mock.calls.map(([key]) => key)).toEqual(['fixture-101', 'fixture-202'])
  })

  it('windows a 200-output parent and child results in the dialog while retaining every complete record and composite key', async () => {
    mocks.items.mockImplementation((_key: string, batchId: string) => Promise.resolve({ data: Array.from({ length: batchId === 'parent' ? 200 : 25 }, (_, index) => item(index)) }))
    const wrapper = await openBatch()
    const table = detailTable(wrapper)
    expect(mocks.items.mock.calls.map(call => call.slice(0, 2))).toEqual([['sk-synthetic', 'parent'], ['sk-synthetic', 'child']])
    expect(table.props('data')).toHaveLength(225)
    expect(table.props('columns').every((column: any) => column.primary)).toBe(true)
    expect(table.props('columns').map((column: any) => column.key)).toEqual(['custom_id', 'prompt', 'status', 'preview', 'result'])
    expect(table.props('columns').some((column: any) => column.sortable)).toBe(false)
    const keyOf = table.props('rowKey') as (row: any) => string
    expect(new Set(table.props('data').map(keyOf)).size).toBe(225)
    const body = table.get('tbody').element as HTMLElement
    const host = body.closest('.test-dialog-body') as HTMLElement
    Object.defineProperty(host, 'clientHeight', { configurable: true, value: 260 })
    host.getBoundingClientRect = () => ({ top: 0, bottom: 260, left: 0, right: 900, width: 900, height: 260, x: 0, y: 0, toJSON() {} })
    host.scrollTo = vi.fn((options?: ScrollToOptions | number) => { if (typeof options === 'object' && options.top !== undefined) host.scrollTop = options.top })
    body.getBoundingClientRect = () => ({ top: -host.scrollTop, bottom: 225 * 80 - host.scrollTop, left: 0, right: 900, width: 900, height: 225 * 80, x: 0, y: -host.scrollTop, toJSON() {} })
    host.dispatchEvent(new Event('scroll'))
    await vi.waitFor(() => { expect(table.findAll('tr[data-index]').length).toBeGreaterThan(0); expect(table.findAll('tr[data-index]').length).toBeLessThan(40) })
    host.scrollTop = 200 * 80; host.dispatchEvent(new Event('scroll'))
    await vi.waitFor(() => expect(table.find('tr[data-index="200"]').exists()).toBe(true))
    const childRow = table.get('tr[data-index="200"]')
    expect(childRow.text()).toContain('img_0')
    expect(childRow.text()).toContain('Complete original prompt 0')
    expect(childRow.find('button[aria-label="batchImage.detail.previewLoad"]').exists()).toBe(true)
    expect(table.props('data')).toHaveLength(225)
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('persists detail preferences and preserves child Prompt focus, copy, Escape and preview targets in expanded fields', async () => {
    const wrapper = await openBatch()
    const table = detailTable(wrapper)
    const settings = table.getComponent(ColumnSettings)
    settings.vm.$emit('toggle', 'prompt'); settings.vm.$emit('toggle', 'preview')
    await flushPromises()
    await table.get('th[data-column-key="result"] button').trigger('keydown', { key: 'Home' })
    wrapper.unmount()
    const reopened = await openBatch()
    const detail = detailTable(reopened)
    expect(detail.find('th[data-column-key="prompt"]').exists()).toBe(false)
    expect(detail.findAll('th[data-column-key]')[0].attributes('data-column-key')).toBe('result')
    await detail.findAll('[data-test="toggle-details"]')[1].trigger('click')
    const expanded = detail.get('.table-detail-row')
    const trigger = expanded.get('.batch-prompt-trigger').element as HTMLElement
    trigger.focus(); await flushPromises()
    const popover = document.body.querySelector('.batch-prompt-popover')!
    expect(popover.textContent).toContain('Complete original prompt 0')
    ;(popover.querySelector('button') as HTMLButtonElement).click(); await flushPromises()
    expect(mocks.copy).toHaveBeenCalledWith('Complete original prompt 0', 'batchImage.promptPopover.copied')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await flushPromises()
    expect(document.body.querySelector('.batch-prompt-popover')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    await expanded.get('button[aria-label="batchImage.detail.previewLoad"]').trigger('click'); await flushPromises()
    expect(mocks.content).toHaveBeenCalledWith('sk-synthetic', 'child', 'img_0', 0)
    expect(detail.findAll('img[src="blob:synthetic"]')).toHaveLength(1)
    await expanded.get('button[aria-label="batchImage.detail.previewZoom"]').trigger('click'); await flushPromises()
    expect(reopened.get('img[alt="img_0"]').attributes('data-batch-id')).toBe('child')
    expect(reopened.find('img[src="blob:synthetic"][alt="img_0"]').exists()).toBe(true)
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('bounds prompt and action popovers at a narrow bottom edge and retains internal scrolling', async () => {
    vi.stubGlobal('innerWidth', 320)
    vi.stubGlobal('innerHeight', 320)
    mocks.items.mockResolvedValue({ data: [{ ...item(), prompt_preview: 'long-unbroken-prompt'.repeat(100) }] })
    const wrapper = await openBatch()
    const trigger = detailTable(wrapper).findAll('.batch-prompt-trigger')[0].element as HTMLElement
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(290, 250, 22, 28))
    trigger.focus()
    await flushPromises()
    const popover = document.body.querySelector<HTMLElement>('.batch-prompt-popover')!
    expect(popover.style.left).toBe('8px')
    expect(popover.style.width).toBe('304px')
    expect(popover.style.bottom).toBe('74px')
    expect(popover.style.maxHeight).toBe('238px')
    popover.querySelector('p')!.dispatchEvent(new Event('scroll'))
    await flushPromises()
    expect(document.body.querySelector('.batch-prompt-popover')).toBe(popover)
    window.dispatchEvent(new Event('scroll'))
    await flushPromises()
    expect(document.body.querySelector('.batch-prompt-popover')).toBeNull()

    await wrapper.get('.dialog-close').trigger('click')
    const more = wrapper.get('button[aria-label="batchImage.actions.moreActions"]')
    vi.spyOn(more.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(290, 250, 22, 28))
    await more.trigger('click')
    await flushPromises()
    const menu = document.body.querySelector<HTMLElement>('[data-testid="batch-job-more-menu"]')!
    expect(menu.style.left).toBe('136px')
    expect(menu.style.width).toBe('176px')
    expect(menu.style.bottom).toBe('74px')
    expect(menu.style.maxHeight).toBe('238px')
    menu.dispatchEvent(new Event('scroll'))
    await flushPromises()
    expect(document.body.querySelector('[data-testid="batch-job-more-menu"]')).toBe(menu)
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(document.body.querySelector('[data-testid="batch-job-more-menu"]')).toBeNull()
    expect(mocks.copy).not.toHaveBeenCalled()
  })

  it('retains row DOM and focus across background refresh, failure and retry', async () => {
    const wrapper = await openBatch()
    const table = detailTable(wrapper)
    const trigger = table.findAll('.batch-prompt-trigger')[1].element as HTMLElement
    trigger.focus(); await flushPromises()
    let completeParent!: (result: { data: ReturnType<typeof item>[] }) => void
    mocks.items.mockImplementationOnce(() => new Promise(resolve => { completeParent = resolve }))
    const refresh = wrapper.get('[data-dialog="batchImage.detail.title"] button.btn-secondary.btn-sm')
    await refresh.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="batch-image-items"]').attributes('aria-busy')).toBe('true')
    expect(table.findAll('.batch-prompt-trigger')[1].element).toBe(trigger)
    expect(document.activeElement).toBe(trigger)
    completeParent({ data: [item()] }); await flushPromises()
    expect(table.findAll('.batch-prompt-trigger')[1].element).toBe(trigger)
    mocks.items.mockRejectedValueOnce(new Error('Temporary item error'))
    await refresh.trigger('click'); await flushPromises()
    expect(table.props('data')).toHaveLength(2)
    expect(table.findAll('.batch-prompt-trigger')[1].element).toBe(trigger)
    expect(mocks.error).toHaveBeenCalledOnce()
    await action(wrapper, 'common.retry', detailSelector).trigger('click'); await flushPromises()
    expect(table.props('data')).toHaveLength(2)
    expect(wrapper.get('[data-testid="batch-image-items"]').attributes('aria-busy')).toBe('false')
    expect(document.activeElement).toBe(trigger)
  })

  it('keeps the five detail fields and original preview action in mobile record flow', async () => {
    viewport(false)
    const wrapper = await openBatch()
    const table = detailTable(wrapper)
    expect(table.find('table').exists()).toBe(false)
    const card = table.findAll('.table-card')[1]
    expect(card.text()).toContain('img_0')
    expect(card.text()).toContain('Complete original prompt 0')
    expect(card.text()).toContain('common.status')
    expect(card.text()).toContain('batchImage.detail.result')
    await card.get('button[aria-label="batchImage.detail.previewLoad"]').trigger('click'); await flushPromises()
    expect(mocks.content).toHaveBeenCalledWith('sk-synthetic', 'child', 'img_0', 0)
    await card.get('button[aria-label="batchImage.detail.previewZoom"]').trigger('click'); await flushPromises()
    expect(wrapper.get('img[alt="img_0"]').attributes('data-batch-id')).toBe('child')
  })
})

const createForm = '[data-testid="batch-create"]'
const detailSelector = '[data-dialog="batchImage.detail.title"]'
const viewButton = 'button[aria-label="batchImage.actions.viewDetail"]'
function eligible(id: number) {
  return { id, key: `key-${id}`, name: `Key ${id}`, status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true } }
}
function action(wrapper: Awaited<ReturnType<typeof mountBatch>>, name: string, scope = '') {
  const button = wrapper.findAll(`${scope} button`).find(control => control.text() === name || control.attributes('aria-label') === name)
  if (!button) throw new Error(`Missing action ${name}`)
  return button
}

describe('Batch image creation and help', () => {
  it('keeps the prompt when rechecking access and only submits after a usable key appears', async () => {
    mocks.keys.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({ items: [] })
    const wrapper = await mountBatch()
    expect(wrapper.text()).toContain('batchImage.create.noKeysTitle')
    expect(wrapper.text()).not.toContain('batchImage.list.empty')
    await wrapper.get('main textarea').setValue('keep this draft')
    await action(wrapper, 'batchImage.actions.draft').trigger('click'); await flushPromises()
    const form = wrapper.get(createForm)
    expect(form.get('textarea').element.value).toBe('keep this draft')
    await form.trigger('submit')
    expect(mocks.models).not.toHaveBeenCalled()
    expect(mocks.submit).not.toHaveBeenCalled()
    await action(wrapper, 'batchImage.actions.checkKeys', createForm).trigger('click'); await flushPromises()
    expect(form.get('textarea').element.value).toBe('keep this draft')
    expect(form.get('[data-testid="batch-key-options"]').attributes('open')).toBeUndefined()
    mocks.submit.mockResolvedValue(job('accepted'))
    await form.trigger('submit'); await flushPromises()
    expect(mocks.submit).toHaveBeenCalledOnce()
    expect(mocks.submit.mock.calls[0][1].items).toEqual([{ custom_id: 'img_001', prompt: 'keep this draft' }])
  })

  it('keeps the four-step guide usable without expanding the agent instructions or loading models', async () => {
    const wrapper = await mountBatch()
    await action(wrapper, 'batchImage.actions.usageGuide').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-dialog="batchImage.guide.title"]').exists()).toBe(true))
    const guide = wrapper.get('[data-dialog="batchImage.guide.title"]')
    expect(guide.findAll('ol li')).toHaveLength(4)
    expect(guide.get('details').element.open).toBe(false)
    await guide.get('summary').trigger('click')
    const text = guide.get('textarea').element.value
    expect(text).toContain(`${window.location.origin}/v1/images/batches/{id}/download`)
    expect(text).toContain('batch-image-resume.json')
    expect(text).not.toContain('sk-synthetic')
    await guide.get('details button').trigger('click')
    expect(mocks.copy).toHaveBeenCalledWith(text, 'batchImage.messages.copiedInstruction')
    expect(mocks.models).not.toHaveBeenCalled()
  })

  it('counts unsaved prompts, avoids expanded ID collisions and submits a draft only once', async () => {
    mocks.models.mockResolvedValue({ data: [{ id: 'gemini-pro-image' }, { id: ' gemini-pro-image ' }, { id: '' }] })
    let finish!: (value: unknown) => void
    mocks.submit.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const wrapper = await mountBatch()
    await wrapper.get('main button.btn-primary').trigger('click'); await flushPromises()
    const form = wrapper.get(createForm)
    expect(form.findAll('option[value="gemini-pro-image"]')).toHaveLength(1)
    expect(form.get('[data-testid="batch-options"]').element.open).toBe(false)
    await form.get('[data-testid="batch-options"] summary').trigger('click')
    await form.get('input[placeholder="img_001"]').setValue('a b')
    await form.get('[data-testid="batch-options"] select').setValue('image/jpeg')
    await form.get('textarea').setValue('  prompt one  ')
    await form.get('select[aria-label="batchImage.create.outputCountPerPrompt"]').setValue('3')
    expect(wrapper.get('output').text()).toContain('3/1')
    await action(wrapper, 'batchImage.actions.addPrompt').trigger('click')
    await form.get('textarea').setValue('prompt two')
    await form.get('input[placeholder="img_001"]').setValue('a_b_01')
    expect(wrapper.get('output').text()).toContain('4/2')
    await wrapper.get('button[type="submit"]').trigger('click')
    await form.trigger('submit')
    expect(mocks.submit).toHaveBeenCalledOnce()
    expect(mocks.submit).toHaveBeenCalledWith('sk-synthetic', {
      model: 'gemini-pro-image', response_mime_type: 'image/jpeg', image_size: '1K', task_name: expect.any(String),
      items: [{ custom_id: 'a_b', prompt: 'prompt one', output_count: 3 }, { custom_id: 'a_b_01_2', prompt: 'prompt two' }],
    }, expect.stringMatching(/^sub2api-ui-/))
    finish(job('new')); await flushPromises()
    expect(wrapper.find(createForm).exists()).toBe(false)
    expect(wrapper.get(detailSelector).text()).toContain('new')
    expect(mocks.items).toHaveBeenCalledWith('sk-synthetic', 'new')
  })

  it('aborts the previous model request on key changes and ignores stale models', async () => {
    mocks.keys.mockResolvedValue({ items: [eligible(1), eligible(2)] })
    let finish!: (value: unknown) => void
    mocks.models.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = await mountBatch()
    await wrapper.get('main button.btn-primary').trigger('click')
    await wrapper.get(createForm).get('[data-testid="batch-key-options"] select').setValue('2'); await flushPromises()
    expect(mocks.models.mock.calls[0][1].aborted).toBe(true)
    expect(mocks.models.mock.calls[1][0]).toBe('key-2')
    finish({ data: [{ id: 'stale-model' }] }); await flushPromises()
    expect(wrapper.find('option[value="stale-model"]').exists()).toBe(false)
    expect(wrapper.find('option[value="fixture-model"]').exists()).toBe(true)
  })

  it('waits for reference files, omits draft metadata and preserves text on submit failure', async () => {
    mocks.models.mockResolvedValue({ data: [{ id: 'gemini-flash-image' }] })
    mocks.submit.mockRejectedValue({ code: 'BATCH_IMAGE_INVALID_REFERENCE_IMAGE' })
    const wrapper = await mountBatch()
    await wrapper.get('main button.btn-primary').trigger('click'); await flushPromises()
    await wrapper.get(createForm).get('textarea').setValue('a reference')
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['abc'], 'face.png', { type: 'image/png' })] })
    await input.trigger('change')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await vi.waitFor(() => expect(wrapper.get(createForm).text()).toContain('face.png'))
    await wrapper.get(createForm).trigger('submit'); await flushPromises()
    expect(mocks.submit.mock.calls[0][1].items).toEqual([{
      custom_id: 'img_001', prompt: 'a reference',
      reference_images: [{ id: 'face.png', type: 'reference', mime_type: 'image/png', data: 'YWJj' }],
    }])
    expect(mocks.error).toHaveBeenCalledWith('batchImage.messages.invalidReferenceImage')
    expect(wrapper.get(createForm).get('textarea').element.value).toBe('a reference')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})

describe('Batch image job operations', () => {
  it('opens unresolved items from the failure count without submitting a retry or losing the full result list', async () => {
    const parent = { ...job('parent'), item_count: 3, success_count: 1, fail_count: 2 }
    const child = { ...job('child', 'parent'), item_count: 2, success_count: 1, fail_count: 1 }
    mocks.jobs.mockResolvedValue({ data: [parent, child], has_more: false })
    mocks.job.mockResolvedValue(parent)
    mocks.items.mockImplementation((_key, id) => Promise.resolve({ data: id === 'parent'
      ? [item(0), ...[1, 2].map(i => ({ ...item(i), status: 'failed', image_count: 0 }))]
      : [{ ...item(1), custom_id: 'img_1_retry_a' }, { ...item(2), custom_id: 'img_2_retry_b', status: 'failed', image_count: 0 }] }))
    const wrapper = await mountBatch()
    await action(wrapper, 'batchImage.actions.viewFailures').trigger('click'); await flushPromises()
    const table = detailTable(wrapper)
    expect(table.props('data').map(row => row.custom_id)).toEqual(['img_2'])
    await wrapper.get(`${detailSelector} button[aria-pressed="true"]`).trigger('click')
    expect(table.props('data')).toHaveLength(5)
    expect(mocks.submit).not.toHaveBeenCalled()
    expect(mocks.content).not.toHaveBeenCalled()
    await wrapper.get('.dialog-close').trigger('click')
    await wrapper.get(viewButton).trigger('click'); await flushPromises()
    expect(detailTable(wrapper).props('data')).toHaveLength(5)
  })

  it.each(['list', 'detail'])('aggregates once and retries only unresolved failures from the %s', async origin => {
    const parent = { ...job('parent'), item_count: 10, success_count: 8, fail_count: 2, actual_cost: 4 }
    const child = { ...job('child', 'parent'), item_count: 2, success_count: 1, fail_count: 1, actual_cost: 2 }
    mocks.jobs.mockResolvedValue({ data: [parent, child], has_more: false })
    mocks.job.mockResolvedValue(parent)
    const failed = (i: number) => ({ ...item(i), status: 'failed', image_count: 0 })
    mocks.items.mockImplementation((_key, id) => Promise.resolve({ data: id === 'parent'
      ? [item(0), failed(1), failed(2)]
      : [{ ...item(1), custom_id: 'img_1_retry_a_retry_b' }, { ...failed(2), custom_id: 'img_2_retry_b' }] }))
    mocks.submit.mockResolvedValue(job('retry', 'parent'))
    const wrapper = await mountBatch()
    expect(wrapper.get('td[data-column-key="cost"]').text()).toBe('$6.00')
    if (origin === 'detail') {
      await wrapper.get(viewButton).trigger('click'); await flushPromises()
      expect(wrapper.get(`${detailSelector} dl`).text()).toContain('$6.00')
      expect(wrapper.get(detailSelector).text()).toContain('batchImage.itemResult.recoveredByRetry')
      await action(wrapper, 'batchImage.actions.retryFailedItems', detailSelector).trigger('click')
    } else {
      await wrapper.get('button[aria-label="batchImage.actions.moreActions"]').trigger('keydown', { key: 'ArrowDown' }); await flushPromises()
      const first = document.querySelector<HTMLButtonElement>('[role="menuitem"]')!
      expect(document.activeElement).toBe(first)
      expect(first.textContent).toContain('batchImage.actions.retryFailedItems')
      first.click()
    }
    await flushPromises()
    expect(mocks.submit).toHaveBeenCalledOnce()
    expect(mocks.submit.mock.calls[0][1]).toMatchObject({ parent_batch_id: 'parent', provider: 'gemini_api',
      items: [{ custom_id: expect.stringMatching(/^img_2_retry_[a-z0-9]+$/), prompt: item(2).prompt_preview }] })
    expect(mocks.items.mock.calls.map(([, id]) => id)).toEqual(['parent', 'child', 'retry'])
  })

  it('ignores delayed status and item responses after closing a detail and opening another one', async () => {
    let finishJob!: (value: unknown) => void
    let finishItems!: (value: unknown) => void
    mocks.jobs.mockResolvedValue({ data: [job('parent'), job('other')], has_more: false })
    mocks.job.mockReturnValueOnce(new Promise(resolve => { finishJob = resolve })).mockResolvedValue(job('other'))
    mocks.items.mockReturnValueOnce(new Promise(resolve => { finishItems = resolve })).mockResolvedValue({ data: [item(3)] })
    const wrapper = await openBatch()
    await wrapper.get('.dialog-close').trigger('click')
    await wrapper.findAll(viewButton)[1].trigger('click'); await flushPromises()
    finishJob({ ...job('parent'), task_name: 'late-job' }); finishItems({ data: [item(7)] }); await flushPromises()
    expect(wrapper.get(detailSelector).text()).toContain('other')
    expect(wrapper.get(detailSelector).text()).toContain('img_3')
    expect(wrapper.text()).not.toContain('late-job')
    expect(wrapper.text()).not.toContain('img_7')
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('preserves independent previews across refresh, revokes them on close and drops late blobs', async () => {
    vi.mocked(URL.createObjectURL).mockReturnValueOnce('blob:a').mockReturnValueOnce('blob:b')
    const wrapper = await openBatch()
    expect(mocks.content).not.toHaveBeenCalled()
    const load = 'button[aria-label="batchImage.detail.previewLoad"]'
    for (const button of detailTable(wrapper).findAll(load)) await button.trigger('click')
    await flushPromises()
    expect(mocks.content.mock.calls.map(([, id]) => id)).toEqual(['parent', 'child'])
    await action(wrapper, 'common.refresh', detailSelector).trigger('click'); await flushPromises()
    expect(detailTable(wrapper).findAll('img').map(el => el.attributes('src'))).toEqual(['blob:a', 'blob:b'])
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    await wrapper.get('.dialog-close').trigger('click')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:a')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:b')
    let finish!: (value: unknown) => void
    mocks.content.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await wrapper.get(viewButton).trigger('click'); await flushPromises()
    await detailTable(wrapper).get(load).trigger('click'); await flushPromises()
    await wrapper.get('.dialog-close').trigger('click')
    finish(new Blob(['late'])); await flushPromises()
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2)
  })

  it('selects mobile rows across keys, downloads eligible jobs and retains undeleted rows after a partial failure', async () => {
    viewport(false)
    mocks.keys.mockResolvedValue({ items: [eligible(1), eligible(2)] })
    mocks.jobs.mockResolvedValueOnce({ data: [job('one'), { ...job('active'), status: 'running' }] })
      .mockResolvedValueOnce({ data: [job('two')] })
    mocks.download.mockResolvedValue(new Blob(['zip']))
    mocks.remove.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('delete failed'))
    const wrapper = await mountBatch()
    await wrapper.get('[data-test="select-all-mobile"]').setValue(true)
    await action(wrapper, 'batchImage.actions.downloadSelected').trigger('click'); await flushPromises()
    expect(mocks.download.mock.calls).toEqual([['key-1', 'one'], ['key-2', 'two']])
    expect(mocks.save.mock.calls.map(([, file]) => file)).toEqual(['one.zip', 'two.zip'])
    await action(wrapper, 'batchImage.actions.deleteRecords').trigger('click'); await flushPromises()
    expect(mocks.remove).not.toHaveBeenCalled()
    await wrapper.get('[data-dialog="common.delete"] .btn-danger').trigger('click'); await flushPromises()
    expect(mocks.remove.mock.calls).toEqual([['key-1', 'one'], ['key-2', 'two']])
    expect(mocks.error).toHaveBeenCalledWith('delete failed')
    expect(wrapper.findAll('[data-test="select-row"]')).toHaveLength(2)
    expect(wrapper.findAll('[data-test="select-row"]').every(row => (row.element as HTMLInputElement).checked)).toBe(true)
  })

  it('shows filtered child jobs without the parent and retries a failed next page with the same cursor', async () => {
    mocks.jobs.mockResolvedValueOnce({ data: [job('parent')], has_more: false })
      .mockResolvedValueOnce({ data: [job('child', 'parent')], has_more: true })
      .mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ data: [job('child2', 'parent')], has_more: false })
    const wrapper = await mountBatch()
    await wrapper.get('[data-test="select-row"]').setValue(true)
    await wrapper.get('select[aria-label="common.status"]').setValue('completed'); await flushPromises()
    expect(wrapper.get('tbody').text()).toContain('child')
    expect(wrapper.find('[data-test="select-row"]').element).toHaveProperty('checked', false)
    await wrapper.get('.infinite-list-action').trigger('click'); await flushPromises()
    await wrapper.get('.infinite-list-action').trigger('click'); await flushPromises()
    expect(mocks.jobs.mock.calls.slice(-2).map(([, options]) => options.cursor)).toEqual(['1', '1'])
    expect(wrapper.findAll('[data-test="select-row"]')).toHaveLength(2)
  })
})

describe('Batch image polling and recovery', () => {
  it('confirms cancellation once, ignores a superseded status poll and stops polling', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const running = { ...job('running'), status: 'running', success_count: 0 }
      let finish!: (value: unknown) => void
      mocks.jobs.mockResolvedValue({ data: [running], has_more: false })
      mocks.job.mockResolvedValueOnce(running).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      mocks.cancel.mockResolvedValue({ ...running, status: 'cancelled' })
      const wrapper = await openBatch()
      await vi.advanceTimersByTimeAsync(8000)
      expect(mocks.job).toHaveBeenCalledTimes(2)
      await action(wrapper, 'batchImage.actions.cancelJob', detailSelector).trigger('click'); await flushPromises()
      expect(mocks.cancel).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('batchImage.messages.cancelConfirm')
      await wrapper.get('[data-dialog="common.confirm"] .btn-danger').trigger('click'); await flushPromises()
      expect(mocks.cancel.mock.calls).toEqual([['sk-synthetic', 'running']])
      finish(running); await flushPromises()
      await vi.advanceTimersByTimeAsync(24000)
      expect(mocks.job).toHaveBeenCalledTimes(2)
      expect(wrapper.get(detailSelector).text()).toContain('batchImage.status.cancelled')
      expect(wrapper.get(detailSelector).text()).not.toContain('batchImage.actions.cancelJob')
    } finally { vi.useRealTimers() }
  })

  it('recovers from an initial item error and retries a broken thumbnail without using the bad URL', async () => {
    mocks.items.mockRejectedValueOnce(new Error('items offline'))
    const wrapper = await openBatch()
    expect(wrapper.get(`${detailSelector} [role="alert"]`).text()).toContain('items offline')
    expect(wrapper.text()).not.toContain('batchImage.detail.noItems')
    await action(wrapper, 'common.retry', detailSelector).trigger('click'); await flushPromises()
    const table = detailTable(wrapper)
    await table.get('button[aria-label="batchImage.detail.previewLoad"]').trigger('click'); await flushPromises()
    await table.get('img').trigger('error')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic')
    await table.get('button[aria-label="batchImage.detail.previewReload"]').trigger('click'); await flushPromises()
    expect(mocks.content).toHaveBeenCalledTimes(2)
    expect(table.get('img').attributes('src')).toBe('blob:synthetic')
  })
})
