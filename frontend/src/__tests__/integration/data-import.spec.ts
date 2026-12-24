import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { adminAPI } from '@/api/admin'
import ImportDataModal from '@/components/admin/account/ImportDataModal.vue'

const showError = vi.fn()
const showSuccess = vi.fn()
const showWarning = vi.fn()

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError,
    showSuccess,
    showWarning
  })
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ isObserver: false })
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    accounts: {
      importData: vi.fn()
    }
  }
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({
    t: (key: string) => key
  })
}))

const mountModal = () =>
  mount(ImportDataModal, {
    props: { show: true },
    global: {
      stubs: {
        BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' }
      }
    }
  })

const makeJsonFile = (name: string, content: string, type = 'application/json') => {
  const file = new File([content], name, { type })
  Object.defineProperty(file, 'text', {
    value: () => Promise.resolve(content)
  })
  return file
}

const setInputFiles = (element: Element, files: File[]) => {
  Object.defineProperty(element, 'files', {
    value: files,
    configurable: true
  })
}

const exportFile = (name: string, accounts: object[], proxies: object[] = [], exportedAt = '2026-07-05T00:00:00Z') =>
  makeJsonFile(name, JSON.stringify({ exported_at: exportedAt, proxies, accounts }))

const selectFiles = async (wrapper: ReturnType<typeof mountModal>, files: File[]) => {
  const input = wrapper.find('input[type="file"]')
  setInputFiles(input.element, files)
  await input.trigger('change')
}

const submit = async (wrapper: ReturnType<typeof mountModal>) => {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

const importResult = (account_created: number, account_failed = 0) => ({
  proxy_created: 0,
  proxy_reused: 0,
  proxy_failed: 0,
  account_created,
  account_failed
})

describe('ImportDataModal', () => {
  beforeEach(() => {
    showError.mockReset()
    showSuccess.mockReset()
    showWarning.mockReset()
    vi.mocked(adminAPI.accounts.importData).mockReset()
  })

  it('未选择文件时提示错误', async () => {
    const wrapper = mountModal()

    await wrapper.find('form').trigger('submit')
    expect(showError).toHaveBeenCalledWith('admin.accounts.dataImportSelectFile')
  })

  it.each([
    ['无效 JSON 时按文件名提示解析失败', 'data.json', 'invalid json', 'admin.accounts.dataImportParseFailedFile'],
    ['不是导出数据的 JSON 按文件名拒绝', 'random.json', JSON.stringify({ name: 'test' }), 'admin.accounts.dataImportInvalidFile']
  ])('%s', async (_name, fileName, content, errorKey) => {
    const wrapper = mountModal()
    await selectFiles(wrapper, [makeJsonFile(fileName, content)])
    await submit(wrapper)

    expect(showError).toHaveBeenCalledWith(errorKey)
    expect(adminAPI.accounts.importData).not.toHaveBeenCalled()
  })

  it('无有效 JSON 的选择不清空已有选择', async () => {
    vi.mocked(adminAPI.accounts.importData).mockResolvedValue(importResult(1))
    const wrapper = mountModal()

    await selectFiles(wrapper, [exportFile('valid.json', [{ name: 'a' }])])
    await selectFiles(wrapper, [new File(['hello'], 'notes.txt', { type: 'text/plain' })])
    expect(showError).toHaveBeenCalledWith('admin.accounts.dataImportSelectFile')

    await submit(wrapper)

    expect(adminAPI.accounts.importData).toHaveBeenCalledWith({
      data: expect.objectContaining({
        accounts: [{ name: 'a' }]
      }),
      skip_default_group_bind: true
    })
  })

  it('merges multiple selected JSON files before importing', async () => {
    vi.mocked(adminAPI.accounts.importData).mockResolvedValue(importResult(2))
    const wrapper = mountModal()

    await selectFiles(wrapper, [
      exportFile('first.json', [{ name: 'a' }]),
      exportFile('second.json', [{ name: 'b' }], [{ proxy_key: 'p' }], '2026-07-05T00:00:01Z')
    ])
    await submit(wrapper)

    expect(adminAPI.accounts.importData).toHaveBeenCalledWith({
      data: expect.objectContaining({
        proxies: [{ proxy_key: 'p' }],
        accounts: [{ name: 'a' }, { name: 'b' }]
      }),
      skip_default_group_bind: true
    })
    expect(showSuccess).toHaveBeenCalledWith('admin.accounts.dataImportSuccess')
  })

  it('部分成功时关闭弹窗仍通知父组件刷新', async () => {
    vi.mocked(adminAPI.accounts.importData).mockResolvedValue(importResult(1, 1))
    const wrapper = mountModal()

    await selectFiles(wrapper, [exportFile('mixed.json', [{ name: 'a' }, { name: 'b' }])])
    await submit(wrapper)

    expect(showError).toHaveBeenCalledWith('admin.accounts.dataImportCompletedWithErrors')
    expect(wrapper.emitted('imported')).toBeUndefined()

    // 第二个 btn-secondary 是 footer 的取消按钮(第一个是选择文件)
    await wrapper.findAll('button.btn-secondary')[1]!.trigger('click')

    expect(wrapper.emitted('imported')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
