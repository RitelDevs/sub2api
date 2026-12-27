import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import RedeemView from '../RedeemView.vue'

const { get, saveAs, showSuccess, showError } = vi.hoisted(() => ({
  get: vi.fn(), saveAs: vi.fn(), showSuccess: vi.fn(), showError: vi.fn()
}))
vi.mock('@/api/client', () => ({ apiClient: { get } }))
vi.mock('@/api/admin', async () => ({ adminAPI: {
  redeem: (await import('@/api/admin/redeem')).redeemAPI,
  groups: { getAll: async () => [] }
} }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess, showError }) }))
vi.mock('file-saver', () => ({ saveAs }))

const base = '/admin/redeem-codes'
const csv = new Blob(['id,code,type,value,status,used_by,used_by_email,used_at,expires_at,created_at\n'], { type: 'text/csv;charset=utf-8' })
const row = { id: 9, code: 'TEST-9', type: 'trial', value: 0, status: 'unused' }
const page = { data: { items: [row], total: 2, pages: 2 } }
const emptyStats = {
  has_data: false, total_codes: 0, active_codes: 0, unused_codes: 0, used_codes: 0,
  expired_codes: 0, disabled_codes: 0, total_value: 0, total_value_distributed: 0,
  by_type: { balance: 0, concurrency: 0, subscription: 0, invitation: 0, trial: 0 }
}
let wrapper: VueWrapper
const exportButton = () => wrapper.get('button[title="导出 CSV"]')

async function render() {
  wrapper = mount(RedeemView, { global: {
    plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })],
    stubs: {
      AppLayout: { template: '<main><slot name="actions" /><slot /></main>' },
      BaseDialog: true, ConfirmDialog: true, ColumnSettings: true, Teleport: true
    }
  } })
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  get.mockReset().mockResolvedValue(page)
  localStorage.clear()
})
afterEach(() => { if (wrapper.exists()) wrapper.unmount() })

describe('admin redeem code queries', () => {
  it('keeps pages on the submitted search and exports the same filters and sort without pagination', async () => {
    await render()
    expect(get).toHaveBeenLastCalledWith(base, expect.objectContaining({ params: expect.objectContaining({ sort_by: 'id', sort_order: 'desc' }) }))
    const search = wrapper.get('input[type="text"]')
    await search.setValue('  TEST  ')
    expect(exportButton().attributes('disabled')).toBeDefined()
    await wrapper.get('.infinite-list-action').trigger('click')
    await flushPromises()
    expect(get.mock.lastCall?.[1].params).toMatchObject({ page: 2, search: undefined })
    await search.trigger('keydown', { key: 'Enter' })
    await wrapper.get('select[aria-label="类型"]').setValue('trial')
    await wrapper.get('select[aria-label="状态"]').setValue('unused')
    await flushPromises()
    await wrapper.get('button[aria-label="面值 · 切换为升序"]').trigger('click')
    await flushPromises()
    const query = { search: 'TEST', type: 'trial', status: 'unused', sort_by: 'value', sort_order: 'asc' }
    expect(get.mock.lastCall?.[1].params).toEqual({ page: 1, page_size: 50, ...query })
    expect(wrapper.get('td[data-column-key="value"]').text()).toContain('试用')
    expect(wrapper.text()).not.toContain('删除全部未使用')
    get.mockResolvedValueOnce({ data: csv, status: 200 })
    await exportButton().trigger('click')
    await flushPromises()
    expect(get).toHaveBeenLastCalledWith(`${base}/export`, expect.objectContaining({ params: query, responseType: 'blob' }))
    expect(saveAs).toHaveBeenCalledWith(csv, expect.stringMatching(/\.csv$/))
  })

  it('never saves error documents, partial responses or interrupted downloads and allows retry', async () => {
    await render()
    for (const response of [
      { status: 200, data: new Blob(['{"code":500}'], { type: 'application/json' }) },
      { status: 200, data: new Blob(['<html>Login</html>'], { type: 'text/html' }) },
      { status: 200, data: new Blob([], { type: 'text/csv' }) },
      { status: 206, data: csv }
    ]) {
      get.mockResolvedValueOnce(response)
      await exportButton().trigger('click')
      await flushPromises()
    }
    get.mockRejectedValueOnce({ code: 'ERR_NETWORK' })
    await exportButton().trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledTimes(5)
    expect(showSuccess).not.toHaveBeenCalled()
    expect(saveAs).not.toHaveBeenCalled()
    get.mockResolvedValueOnce({ data: csv, status: 200 })
    await exportButton().trigger('click')
    await flushPromises()
    expect(saveAs).toHaveBeenCalledTimes(1)
    expect(showSuccess).toHaveBeenCalledTimes(1)
  })

  it('locks an in-flight download and discards a late result after leaving the page', async () => {
    await render()
    let finish!: () => void
    get.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve({ data: csv, status: 200 }) }))
    await exportButton().trigger('click')
    expect(exportButton().attributes('disabled')).toBeDefined()
    const signal = get.mock.lastCall?.[1].signal
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    finish()
    await flushPromises()
    expect(saveAs).not.toHaveBeenCalled()
    expect(showSuccess).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
  })

  it('retries list failures without presenting an empty inventory or legacy placeholder zeros', async () => {
    get.mockRejectedValueOnce(new Error('list unavailable'))
    await render()
    expect(wrapper.get('h2').text()).toContain('加载兑换码列表失败')
    await wrapper.get('.infinite-list-action').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(row.code)
    get.mockResolvedValueOnce({ data: { total_codes: 0, active_codes: 0, total_value_distributed: 0 } })
    await wrapper.get('summary').trigger('click')
    await vi.waitFor(() => expect(wrapper.get('details').text()).toContain('暂不可用'))
    expect(wrapper.get('details').text()).not.toContain('$0.00')
  })

  it('keeps global stats separate from list results, distinguishes no sample from zero and retries unavailable data', async () => {
    await render()
    expect(get).toHaveBeenCalledTimes(1)
    const details = wrapper.get('details')
    get.mockResolvedValueOnce({ data: emptyStats })
    await details.get('summary').trigger('click')
    await vi.waitFor(() => expect(details.text()).toContain('暂无数据'))
    expect(get).toHaveBeenLastCalledWith(`${base}/stats`, { signal: expect.any(AbortSignal) })
    expect(details.text()).not.toContain('$0.00')
    expect(wrapper.text()).toContain(row.code)
    await wrapper.get('select[aria-label="状态"]').setValue('unused')
    await flushPromises()
    expect(get).toHaveBeenCalledTimes(3)
    get.mockImplementation(url => url === base ? Promise.resolve(page) : Promise.reject(new Error('failed')))
    await wrapper.get('.refresh-button').trigger('click')
    await flushPromises()
    expect(details.text()).toContain('暂不可用')
    expect(wrapper.text()).toContain(row.code)
    get.mockResolvedValueOnce({ data: { ...emptyStats, has_data: true, total_codes: 1, unused_codes: 1, by_type: { ...emptyStats.by_type, trial: 1 } } })
    await details.get('button').trigger('click')
    await flushPromises()
    expect(details.text()).toContain('可用0')
    expect(details.text()).toContain('未使用1')
    expect(details.text()).toContain('$0.00')
  })
})
