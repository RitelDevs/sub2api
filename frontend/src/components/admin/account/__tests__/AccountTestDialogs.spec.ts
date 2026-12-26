import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account } from '@/types'
import AccountTestModal from '../AccountTestModal.vue'
import IQTestModal from '../IQTestModal.vue'

const { discover, reasoning, copy } = vi.hoisted(() => ({ discover: vi.fn(), reasoning: vi.fn(), copy: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { accounts: { getAvailableModels: discover } } }))
vi.mock('@/api/admin/accounts', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/admin/accounts')>(),
  getAvailableModels: discover,
  getModelReasoning: reasoning
}))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key })
}))

const account = { id: 41, name: 'First', platform: 'openai', type: 'oauth', status: 'active' } as Account
const other = { ...account, id: 42, name: 'Second' }
function openDialog(dialog: typeof AccountTestModal | typeof IQTestModal, target = account, show = true) {
  return mount(dialog, {
    props: { show, account: target },
    global: {
      plugins: [createPinia()],
      stubs: {
        BaseDialog: { template: '<div><slot/><footer><slot name="footer"/></footer></div>' },
        Select: {
          props: ['modelValue', 'options', 'valueKey', 'labelKey'],
          emits: ['update:modelValue'],
          template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
            <option v-for="item in options" :value="item[valueKey || 'value']">{{ item[labelKey || 'label'] }}</option>
          </select>`
        },
        Icon: true
      }
    }
  })
}
function stream(text: string) {
  return new Response(`: heartbeat\n\ndata: ${JSON.stringify({ type: 'content', text })}\n\ndata: {"type":"test_complete","success":true}`)
}
function pendingResponse() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>(done => { resolve = done })
  return { promise, resolve }
}
const fetchMock = vi.fn<typeof fetch>()
enableAutoUnmount(afterEach)
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', fetchMock.mockReset())
  discover.mockReset().mockResolvedValue([{ id: 'gpt-6-astra', display_name: 'Astra' }])
  reasoning.mockReset().mockResolvedValue({ supported_reasoning_levels: ['low', 'high'], default_reasoning_level: 'high' })
  copy.mockReset()
})
afterEach(() => vi.unstubAllGlobals())

for (const [dialog, endpoint] of [[AccountTestModal, 'test'], [IQTestModal, 'pelican-test']] as const) {
  describe(endpoint, () => {
    it('loads on initial display and keeps the current selection on a same-account refresh', async () => {
      const wrapper = openDialog(dialog)
      await flushPromises()
      expect(discover).toHaveBeenCalledWith(41)
      await wrapper.setProps({ account: { ...account, name: 'Renamed' } })
      await flushPromises()
      expect(wrapper.text()).toContain('Renamed')
      expect(discover).toHaveBeenCalledTimes(1)
      expect(wrapper.get('footer button:last-child').attributes('disabled')).toBeUndefined()
    })

    it('cancels on account change and ignores a late response while the next test is running', async () => {
      const first = pendingResponse()
      const second = pendingResponse()
      fetchMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      const wrapper = openDialog(dialog, account, false)
      await wrapper.setProps({ show: true })
      await flushPromises()
      const start = () => wrapper.get<HTMLButtonElement>('footer button:last-child')
      await start().trigger('click')
      expect(start().element.disabled).toBe(true)
      await wrapper.setProps({ account: other })
      await flushPromises()
      expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true)
      expect(start().element.disabled).toBe(false)
      await start().trigger('click')
      first.resolve(stream('stale result'))
      await flushPromises()
      expect(start().element.disabled).toBe(true)
      expect(wrapper.text()).not.toContain('stale result')
      expect(wrapper.emitted('tested')).toBeUndefined()
      expect(localStorage.getItem('sub2api-pelican-test:41')).toBeNull()
      const [url, request] = fetchMock.mock.calls[1]
      expect(url).toContain(`/admin/accounts/42/${endpoint}`)
      expect(request).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-UI-Request': '1' } })
      second.resolve(stream('second result'))
      await flushPromises()
      expect(wrapper.text()).toContain('second result')
      expect(start().element.disabled).toBe(false)
      if (endpoint === 'test') expect(wrapper.emitted('tested')).toHaveLength(1)
      else expect(localStorage.getItem('sub2api-pelican-test:42')).toContain('second result')
    })
  })
}

it('drops an unfinished IQ round even if the same account is reopened before the old fetch settles', async () => {
  const first = pendingResponse()
  fetchMock.mockReturnValueOnce(first.promise)
  const wrapper = openDialog(IQTestModal)
  await flushPromises()
  await wrapper.get('footer button:last-child').trigger('click')
  await wrapper.setProps({ show: false })
  await wrapper.setProps({ show: true })
  await flushPromises()
  first.resolve(stream('old round'))
  await flushPromises()
  expect(localStorage.getItem('sub2api-pelican-test:41')).toBeNull()
  expect(wrapper.get('footer button:last-child').attributes('disabled')).toBeUndefined()
})

it('does not attach a late Grok file read to the next account', async () => {
  let finishRead!: () => void
  vi.stubGlobal('FileReader', class {
    result = 'data:image/png;base64,QUJD'
    onload?: () => void
    readAsDataURL() { finishRead = () => this.onload?.() }
    abort() {}
  })
  discover.mockResolvedValue([{ id: 'grok-imagine', display_name: 'Imagine' }])
  const wrapper = openDialog(AccountTestModal, { ...account, platform: 'grok' }, false)
  await wrapper.setProps({ show: true })
  await flushPromises()
  const chooseImage = () => wrapper.get('select[aria-label="admin.accounts.grok.testMode"]').setValue('image')
  await chooseImage()
  const input = wrapper.get('input[type=file]')
  Object.defineProperty(input.element, 'files', { value: [new File(['abc'], 'first.png')] })
  await input.trigger('change')
  await wrapper.setProps({ account: { ...other, platform: 'grok' } })
  await flushPromises()
  await chooseImage()
  finishRead()
  await flushPromises()
  expect(wrapper.text()).not.toContain('common.selectedFile')
  fetchMock.mockResolvedValueOnce(stream('ok'))
  await wrapper.get('footer button:last-child').trigger('click')
  await flushPromises()
  const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string)
  expect(body).toMatchObject({ mode: 'image', model_id: 'grok-imagine' })
  expect(body).not.toHaveProperty('image_data_url')
})

it('keeps an explicit IQ failure local to one parallel sample, even with a later success event', async () => {
  fetchMock.mockResolvedValueOnce(new Response([
    'data: {"type":"content","text":"partial"}',
    'data: {"type":"error","error":"failed sample"}',
    'data: {"type":"test_complete","success":true}'
  ].join('\n'))).mockResolvedValueOnce(stream('完成'))
  const wrapper = openDialog(IQTestModal)
  await flushPromises()
  await wrapper.get('input[type="number"]').setValue('2')
  await wrapper.get('footer .btn-primary').trigger('click')
  await flushPromises()
  const samples = wrapper.findAll('article')
  expect(samples).toHaveLength(2)
  expect(samples[0].get('[role="alert"]').text()).toBe('failed sample')
  expect(samples[0].get('pre').text()).toBe('partial')
  expect(samples[1].get('pre').text()).toBe('完成')
  expect(samples[1].find('[data-status="success"]').exists()).toBe(true)
  expect(JSON.parse(localStorage.getItem('sub2api-pelican-test:41')!)[0].runs).toMatchObject([
    { status: 'error', error: 'failed sample' }, { status: 'success', output: '完成' }
  ])
})

it('copies only the current connection output after a retry and keeps the selected model ID', async () => {
  discover.mockResolvedValue([{ id: 'first', display_name: 'First' }, { id: 'second', display_name: 'Second' }])
  fetchMock.mockResolvedValueOnce(stream('old text')).mockResolvedValueOnce(stream('new text'))
  const wrapper = openDialog(AccountTestModal)
  await flushPromises()
  await wrapper.get('select').setValue('second')
  await wrapper.get('footer .btn-primary').trigger('click')
  await flushPromises()
  expect(wrapper.get('footer .btn-primary').text()).toContain('admin.accounts.retry')
  await wrapper.get('footer .btn-primary').trigger('click')
  await flushPromises()
  expect(JSON.parse(fetchMock.mock.calls[1][1]!.body as string).model_id).toBe('second')
  await wrapper.get('button[title="admin.accounts.copyOutput"]').trigger('click')
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('new text'), 'admin.accounts.outputCopied')
  expect(copy.mock.calls[0][0]).not.toContain('old text')
  expect(wrapper.emitted('tested')).toHaveLength(2)
})
