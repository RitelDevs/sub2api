import { adminAPI } from '@/api'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, ref } from 'vue'
import BackupSettings from '@/features/admin-settings/backup/BackupSettings.vue'

const {
  cancelled,
  stepUpRun,
  showError,
  showSuccess,
  getS3Config,
  getImageStorageConfig,
  getSchedule,
  updateSchedule,
  deleteBackup,
  listBackups,
  getDownloadURL,
} = vi.hoisted(() => ({
  cancelled: new Error('cancelled'),
  stepUpRun: vi.fn((fn: () => unknown) => fn()),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  getS3Config: vi.fn(),
  getImageStorageConfig: vi.fn(),
  getSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  deleteBackup: vi.fn(),
  listBackups: vi.fn(),
  getDownloadURL: vi.fn(),
}))

vi.mock('@/api', () => ({
  adminAPI: {
    backup: {
      getS3Config,
      updateS3Config: vi.fn(),
      testS3Connection: vi.fn(),
      getImageStorageConfig,
      updateImageStorageConfig: vi.fn(),
      testImageStorageConnection: vi.fn(),
      getSchedule,
      updateSchedule,
      createBackup: vi.fn(),
      listBackups,
      getBackup: vi.fn(),
      deleteBackup,
      getDownloadURL,
      restoreBackup: vi.fn(),
    },
  },
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    showError,
    showSuccess,
    showWarning: vi.fn(),
  }),
}))

vi.mock('@/composables/useStepUp', () => ({
  useStepUp: () => ({ run: stepUpRun }),
  isStepUpBlocked: () => false,
  isStepUpCancelled: (error: unknown) => error === cancelled,
  stepUpBlockReason: () => '',
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params?.index !== undefined ? `${key}:${params.index}` : params?.day !== undefined ? `${key}:${params.day}` : key,
  }),
}))

const baseRecord = (id: string, parts?: unknown[]) => ({
  id,
  status: 'completed',
  backup_type: 'postgres',
  file_name: `${id}.sql.gz`,
  s3_key: `backups/${id}.sql.gz`,
  parts,
  size_bytes: 10,
  triggered_by: 'manual',
  started_at: '2026-08-09T00:00:00Z',
})

const wrappers: ReturnType<typeof mount>[] = []

function mountBackupView() {
  const wrapper = mount(BackupSettings, {
    global: {
      stubs: {
        TotpStepUpDialog: true,
      },
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('admin BackupView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(adminAPI.backup.updateS3Config).mockImplementation(async config => config)
    vi.mocked(adminAPI.backup.updateImageStorageConfig).mockImplementation(async config => config)
    getS3Config.mockResolvedValue({})
    getImageStorageConfig.mockResolvedValue({ config: {}, secret_configured: false })
    getSchedule.mockResolvedValue({ enabled: false, cron_expr: '', retain_days: 14, retain_count: 10 })
    updateSchedule.mockReset().mockResolvedValue({})
    deleteBackup.mockReset().mockResolvedValue(undefined)
    listBackups.mockResolvedValue({ items: [] })
    getDownloadURL.mockReset()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    wrappers.splice(0).forEach(wrapper => wrapper.unmount())
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('独立测试两份存储草稿，失败后可以重试，测试不会保存密钥', async () => {
    getS3Config.mockResolvedValue({ access_key_id: 'backup-key', secret_access_key: 'masked' })
    getImageStorageConfig.mockResolvedValue({ config: { reuse_backup_s3: false, max_download_bytes: 123 }, secret_configured: true })
    const wrapper = mountBackupView()
    await flushPromises()
    const s3 = wrapper.get('[data-storage="s3"]')
    const image = wrapper.get('[data-storage="imageStorage"]')
    for (const section of [s3, image]) {
      const secret = section.get<HTMLInputElement>('input[type="password"]')
      expect(secret.element.value).toBe('')
      expect(secret.attributes('placeholder')).toBe('admin.backup.s3.secretConfigured')
    }
    await s3.get('input[type="password"]').setValue('new-backup')
    await image.get('input[type="password"]').setValue('new-image')
    await image.get('input[type="number"]').setValue(12)
    let finish!: (result: { ok: boolean; message: string }) => void
    const api = adminAPI.backup
    vi.mocked(api.testS3Connection).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    vi.mocked(api.testImageStorageConnection).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true, message: '' })
    await s3.get('[data-test="test-connection"]').trigger('click')
    expect(s3.get('[data-test="test-connection"]').attributes('disabled')).toBeDefined()
    await image.get('[data-test="test-connection"]').trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('offline')
    await image.get('[data-test="test-connection"]').trigger('click')
    finish({ ok: false, message: '' })
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('admin.backup.s3.testFailed')
    expect(showSuccess).toHaveBeenCalledWith('admin.backup.s3.testSuccess')
    expect(api.testS3Connection).toHaveBeenCalledWith(expect.objectContaining({ prefix: 'backups/', region: 'auto', secret_access_key: 'new-backup' }))
    expect(api.testImageStorageConnection).toHaveBeenCalledWith(expect.objectContaining({
      prefix: 'images/', region: 'auto', secret_access_key: 'new-image', max_download_bytes: 123, presign_expiry_hours: 12,
    }))
    expect(api.updateS3Config).not.toHaveBeenCalled()
    expect(api.updateImageStorageConfig).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="settings-save-bar"] .btn-secondary').trigger('click')
    expect(s3.get<HTMLInputElement>('input[type="password"]').element.value).toBe('')
    expect(image.get<HTMLInputElement>('input[type="password"]').element.value).toBe('')
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
  })

  it('复用备份时保留图片桶和前缀，隐藏的独立凭据只留在草稿中', async () => {
    getImageStorageConfig.mockResolvedValue({ config: { reuse_backup_s3: true, bucket: 'pictures' }, secret_configured: true })
    const wrapper = mountBackupView()
    await flushPromises()
    const image = wrapper.get('[data-storage="imageStorage"]')
    const reuse = image.get('[aria-label="admin.backup.imageStorage.reuseBackupS3"]')
    expect(image.get('input[placeholder="admin.backup.imageStorage.bucketInherited"]').element).toHaveProperty('value', 'pictures')
    await reuse.trigger('click')
    const secret = image.get('input[type="password"]')
    expect(secret.attributes('placeholder')).toBe('')
    await secret.setValue('private-image-key')
    await image.get('input[placeholder="images/"]').setValue('art/')
    await reuse.trigger('click')
    expect(image.find('input[type="password"]').exists()).toBe(false)
    vi.mocked(adminAPI.backup.testImageStorageConnection).mockResolvedValueOnce({ ok: true, message: 'tested' })
    await image.get('[data-test="test-connection"]').trigger('click')
    await flushPromises()
    const payload = expect.objectContaining({ reuse_backup_s3: true, bucket: 'pictures', prefix: 'art/', secret_access_key: '', access_key_id: '' })
    expect(adminAPI.backup.testImageStorageConnection).toHaveBeenCalledWith(payload)
    await reuse.trigger('click')
    expect(image.get<HTMLInputElement>('input[type="password"]').element.value).toBe('private-image-key')
    await reuse.trigger('click')
    await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click')
    await flushPromises()
    expect(adminAPI.backup.updateImageStorageConfig).toHaveBeenCalledWith(payload)
    expect(adminAPI.backup.updateS3Config).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
  })

  it('只重试加载失败的存储，不覆盖另一份草稿', async () => {
    getImageStorageConfig.mockRejectedValueOnce(new Error('unavailable'))
    const wrapper = mountBackupView()
    await flushPromises()
    const image = wrapper.get('[data-storage="imageStorage"]')
    expect(image.attributes('disabled')).toBeDefined()
    const prefix = wrapper.get<HTMLInputElement>('[data-storage="s3"] input[placeholder="backups/"]')
    await prefix.setValue('custom/')
    const retry = wrapper.get('[role="alert"] button')
    await Promise.all([retry.trigger('click'), retry.trigger('click')])
    await flushPromises()
    expect(image.attributes('disabled')).toBeUndefined()
    expect(getS3Config).toHaveBeenCalledTimes(1)
    expect(getImageStorageConfig).toHaveBeenCalledTimes(2)
    expect(prefix.element.value).toBe('custom/')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('managed 由上层校验、保存和撤销，分段失败时只重试未成功的写入', async () => {
    const editor = ref<InstanceType<typeof BackupSettings>>()
    const wrapper = mount({ render: () => h(BackupSettings, { ref: editor, managed: true }) }, {
      global: { stubs: { TotpStepUpDialog: true } },
    })
    wrappers.push(wrapper)
    await flushPromises()
    const api = adminAPI.backup
    const prefix = wrapper.get<HTMLInputElement>('input[placeholder="images/"]')
    await prefix.setValue('custom/')
    expect(editor.value?.dirty).toBe(true)
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
    editor.value!.discard()
    await flushPromises()
    expect(editor.value?.dirty).toBe(false)
    expect(prefix.element.value).toBe('images/')
    await wrapper.get('[data-storage="s3"] input[type="password"]').setValue('updated')
    await prefix.setValue('new/')
    const days = wrapper.get('[data-testid="backup-retain-days"]')
    await days.setValue(-1)
    expect(editor.value?.valid).toBe(false)
    await editor.value!.save()
    expect(api.updateS3Config).not.toHaveBeenCalled()
    await days.setValue(5)
    expect(editor.value?.valid).toBe(true)
    vi.mocked(api.updateImageStorageConfig).mockRejectedValueOnce(new Error('image failed'))
    await Promise.all([editor.value!.save(), editor.value!.save()])
    expect(showError).toHaveBeenCalledWith('image failed')
    expect(editor.value?.dirty).toBe(true)
    expect(api.updateS3Config).toHaveBeenCalledWith(expect.objectContaining({ secret_access_key: 'updated' }))
    expect(wrapper.get<HTMLInputElement>('[data-storage="s3"] input[type="password"]').element.value).toBe('')
    expect(prefix.element.value).toBe('new/')
    expect(updateSchedule).not.toHaveBeenCalled()
    await editor.value!.save()
    expect(api.updateS3Config).toHaveBeenCalledTimes(1)
    expect(api.updateImageStorageConfig).toHaveBeenCalledTimes(2)
    expect(updateSchedule).toHaveBeenCalledWith(expect.objectContaining({ retain_days: 5 }))
    expect(editor.value?.dirty).toBe(false)
  })

  it('取消二次验证时不提交后续配置，重新保存后即使回读失败也清空密钥', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    const s3 = wrapper.get('[data-storage="s3"]')
    const secret = s3.get<HTMLInputElement>('input[type="password"]')
    await secret.setValue('replace-this-key')
    await wrapper.get('[data-testid="backup-retain-days"]').setValue(7)
    const save = () => wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click')
    stepUpRun.mockRejectedValueOnce(cancelled)
    await save()
    await flushPromises()
    expect(showError).not.toHaveBeenCalled()
    expect(adminAPI.backup.updateS3Config).not.toHaveBeenCalled()
    expect(updateSchedule).not.toHaveBeenCalled()
    expect(secret.element.value).toBe('replace-this-key')
    getS3Config.mockRejectedValueOnce(new Error('readback failed'))
    await save()
    await flushPromises()
    expect(adminAPI.backup.updateS3Config).toHaveBeenCalledTimes(1)
    expect(secret.element.value).toBe('')
    expect(s3.attributes('disabled')).toBeDefined()
    expect(showError).toHaveBeenCalledWith('readback failed')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(s3.attributes('disabled')).toBeUndefined()
    expect(secret.element.value).toBe('')
    expect(adminAPI.backup.updateS3Config).toHaveBeenCalledTimes(1)
  })

  it.each(['backup', 'restore'])('ignores an in-flight %s poll after navigation', async operation => {
    vi.useFakeTimers()
    try {
      const record = { ...baseRecord('in-flight'), status: 'completed' as const, restore_status: 'completed' }
      listBackups.mockResolvedValue({ items: [{ ...record, [operation === 'backup' ? 'status' : 'restore_status']: 'running' }] })
      let finish!: () => void
      vi.mocked(adminAPI.backup.getBackup).mockImplementationOnce(() => new Promise(resolve => {
        finish = () => resolve({ ...record, parts: [] })
      }))
      const wrapper = mountBackupView()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(4000)
      expect(adminAPI.backup.getBackup).toHaveBeenCalledTimes(1)
      wrapper.unmount()
      finish()
      await flushPromises()
      expect(vi.getTimerCount()).toBe(0)
      expect(showSuccess).not.toHaveBeenCalled()
      expect(listBackups).toHaveBeenCalledTimes(1)
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it('keeps a newer refresh locked when an older invalidated refresh finishes first', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    let oldDone!: (value: unknown) => void
    let newDone!: (value: unknown) => void
    listBackups.mockImplementationOnce(() => new Promise(resolve => { oldDone = resolve }))
      .mockImplementationOnce(() => new Promise(resolve => { newDone = resolve }))
    const vm = wrapper.vm as any
    let current = true
    const oldLoad = vm.loadBackups(() => current)
    current = false
    const newLoad = vm.loadBackups()
    oldDone({ items: [] })
    await oldLoad
    expect(vm.loadingBackups).toBe(true)
    newDone({ items: [] })
    await newLoad
    expect(vm.loadingBackups).toBe(false)
  })

  it.each(['success', 'error'])('does not publish a stale confirmed refresh helper result: %s', async (outcome) => {
    const wrapper = mountBackupView()
    await flushPromises()
    let finish!: (value: unknown) => void
    let fail!: (value: unknown) => void
    listBackups.mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject }))
    const vm = wrapper.vm as any
    let current = true
    const pending = vm.loadBackups(() => current)
    current = false
    vm.backups = [baseRecord('new-session')]
    vm.loadingBackups = false
    if (outcome === 'success') finish({ items: [baseRecord('old-session')] })
    else fail(new Error('old refresh error'))
    await pending
    expect(vm.backups.map((item: { id: string }) => item.id)).toEqual(['new-session'])
    expect(vm.loadingBackups).toBe(false)
    expect(showError).not.toHaveBeenCalled()
  })

  it.each(['showR2Guide', 'downloadPartsModalOpen'])('uses the shared accessible close flow for %s', async (field) => {
    const wrapper = mountBackupView()
    await flushPromises()
    ;(wrapper.vm as any)[field] = true
    await flushPromises()
    const dialog = document.body.querySelector('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent?.trim()).toBeTruthy()
    expect(document.body.classList.contains('modal-open')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect((wrapper.vm as any)[field]).toBe(false)
  })

  it.each(['backup', 'restore'])('does not resume %s polling after navigation during initial loading', async (operation) => {
    vi.useFakeTimers()
    let finish!: (value: object) => void
    listBackups.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mountBackupView()
    try {
      await flushPromises()
      wrapper.unmount()
      finish({ items: [{ ...baseRecord('pending'),
        status: operation === 'backup' ? 'running' : 'completed',
        restore_status: operation === 'restore' ? 'running' : undefined,
      }] })
      await flushPromises()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      wrapper.unmount()
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it('显示分卷数并在下载时列出每个分卷链接', async () => {
    listBackups.mockResolvedValue({
      items: [baseRecord('split', [{ index: 1 }, { index: 2 }, { index: 3 }])],
    })
    getDownloadURL.mockResolvedValue({
      parts: [
        { index: 1, size_bytes: 5, url: 'https://example.test/part-1' },
        { index: 2, size_bytes: 6, url: 'https://example.test/part-2' },
        { index: 3, size_bytes: 7, url: 'https://example.test/part-3' },
      ],
    })

    const wrapper = mountBackupView()
    await flushPromises()

    expect(wrapper.text()).toContain('3')
    const downloadButton = wrapper.findAll('button').find(button =>
      button.text().includes('admin.backup.actions.download'),
    )
    expect(downloadButton).toBeDefined()
    await downloadButton!.trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('admin.backup.actions.partLabel:1')
    expect(document.body.textContent).toContain('admin.backup.actions.partLabel:3')
    expect(document.body.querySelector('a[href="https://example.test/part-2"]')).not.toBeNull()
  })

  it('旧单文件记录仍使用单个下载地址', async () => {
    listBackups.mockResolvedValue({ items: [baseRecord('legacy')] })
    getDownloadURL.mockResolvedValue({ url: 'https://example.test/legacy.sql.gz' })

    const wrapper = mountBackupView()
    await flushPromises()
    const downloadButton = wrapper.findAll('button').find(button =>
      button.text().includes('admin.backup.actions.download'),
    )
    await downloadButton!.trigger('click')
    await flushPromises()

    expect(getDownloadURL).toHaveBeenCalledWith('legacy')
    expect(document.body.textContent).not.toContain('admin.backup.actions.downloadParts')
  })

  it('运行中的备份不显示删除入口', async () => {
    listBackups.mockResolvedValue({
      items: [{ ...baseRecord('running'), status: 'running', progress: 'uploading' }],
    })

    const wrapper = mountBackupView()
    await flushPromises()

    await wrapper.get('[data-test="toggle-details"]').trigger('click')
    expect(wrapper.get('[data-field="parts"] dd').text()).toBe('-')
    expect(wrapper.findAll('button').some(button => button.text() === 'common.delete')).toBe(false)
  })

  it('兼容旧配置并保留 0 值，不自动启用月度归档', async () => {
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '0 4 * * *', retain_days: 0, retain_count: 0 })
    const wrapper = mountBackupView()
    await flushPromises()
    expect((wrapper.get('[data-testid="backup-retain-days"]').element as HTMLInputElement).value).toBe('0')
    expect((wrapper.get('[data-testid="backup-retain-count"]').element as HTMLInputElement).value).toBe('0')
    expect((wrapper.get('[data-testid="archive-enabled"]').element as HTMLInputElement).checked).toBe(false)
    ;(wrapper.vm as any).scheduleForm.cron_expr = '0 5 * * *'
    await flushPromises()
    await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenCalledWith(expect.objectContaining({ retain_days: 0, retain_count: 0, monthly_archive: expect.objectContaining({ enabled: false }) }))
  })

  it('多选日期，手填份数；永久保留隐藏数量并在取消后恢复', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    await wrapper.get('[data-testid="archive-enabled"]').setValue(true)
    await wrapper.get('#backup-archive-dates').trigger('click')
    await wrapper.get('#backup-archive-options input[value="15"]').setValue(true)
    await wrapper.get('#backup-archive-options input[value="last"]').setValue(true)
    expect(wrapper.get('#backup-archive-dates').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('[data-testid="archive-count"]').exists()).toBe(false)
    await wrapper.get('[data-testid="archive-forever"]').setValue(false)
    await wrapper.get('[data-testid="archive-count"]').setValue(17)
    await wrapper.get('[data-testid="archive-forever"]').setValue(true)
    expect(wrapper.find('[data-testid="archive-count"]').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'BackupArchiveSettings' }).text()).not.toContain('admin.backup.archive.copies')
    await wrapper.get('[data-testid="archive-forever"]').setValue(false)
    expect((wrapper.get('[data-testid="archive-count"]').element as HTMLInputElement).value).toBe('17')
    await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: { enabled: true, days: [1, 15], include_month_end: true, retain_count: 17 } }))
    await wrapper.get('[data-testid="archive-forever"]').setValue(true)
    await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click')
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: expect.objectContaining({ retain_count: 0 }) }))
  })

  it('空日期和非法份数不可保存，输入 0 不会误选永久保留', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    await wrapper.get('[data-testid="archive-enabled"]').setValue(true)
    await wrapper.get('#backup-archive-dates').trigger('click')
    await wrapper.get('#backup-archive-options input[value="1"]').setValue(false)
    const save = () => wrapper.get('[data-testid="settings-save-bar"] .btn-primary')
    expect(save().attributes('disabled')).toBeDefined()
    await wrapper.get('#backup-archive-options input[value="15"]').setValue(true)
    await wrapper.get('[data-testid="archive-forever"]').setValue(false)
    for (const value of ['0', '-1', '1.5', '']) {
      await wrapper.get('[data-testid="archive-count"]').setValue(value)
      expect(save().attributes('disabled')).toBeDefined()
      expect((wrapper.get('[data-testid="archive-forever"]').element as HTMLInputElement).checked).toBe(false)
    }
    await save().trigger('click')
    expect(updateSchedule).not.toHaveBeenCalled()
  })

  it('关闭月度归档后不提交隐藏的归档参数，重新启用时保留编辑值', async () => {
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '0 4 * * *', retain_days: 14, retain_count: 10,
      monthly_archive: { enabled: true, days: [1, 15], include_month_end: false, retain_count: 12 } })
    const wrapper = mountBackupView()
    await flushPromises()
    await wrapper.get('[data-testid="archive-count"]').setValue(1)
    await wrapper.get('[data-testid="archive-enabled"]').setValue(false)
    expect(wrapper.find('[data-testid="archive-count"]').exists()).toBe(false)
    const save = () => wrapper.get('[data-testid="settings-save-bar"] .btn-primary')
    await save().trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: { enabled: false, days: [1, 15], include_month_end: false, retain_count: 12 } }))
    await wrapper.get('[data-testid="archive-enabled"]').setValue(true)
    expect((wrapper.get('[data-testid="archive-count"]').element as HTMLInputElement).value).toBe('1')
    // A hidden invalid count neither blocks saving nor reaches the request.
    await wrapper.get('[data-testid="archive-count"]').setValue('')
    expect(save().attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="archive-enabled"]').setValue(false)
    expect(save().attributes('disabled')).toBeUndefined()
    await save().trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: { enabled: false, days: [1, 15], include_month_end: false, retain_count: 12 } }))
    await wrapper.get('[data-testid="archive-enabled"]').setValue(true)
    await wrapper.get('[data-testid="archive-count"]').setValue(1)
    await save().trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: { enabled: true, days: [1, 15], include_month_end: false, retain_count: 1 } }))
  })

  it('加载归档设置并支持键盘关闭日期选择器', async () => {
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '0 4 * * *', retain_days: 14, retain_count: 10,
      monthly_archive: { enabled: true, days: [1, 15], include_month_end: true, retain_count: 23 } })
    const wrapper = mountBackupView()
    await flushPromises()
    expect((wrapper.get('[data-testid="archive-count"]').element as HTMLInputElement).value).toBe('23')
    await wrapper.get('#backup-archive-dates').trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(wrapper.find('#backup-archive-options').exists()).toBe(true)
    expect((wrapper.get('#backup-archive-options input[value="15"]').element as HTMLInputElement).checked).toBe(true)
    await wrapper.get('#backup-archive-options').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('#backup-archive-options').exists()).toBe(false)
  })

  it('归档删除需要单独确认，有限归档不会显示永不过期', async () => {
    listBackups.mockResolvedValue({ items: [{ ...baseRecord('archived'), monthly_archive: { dates: ['2026-09-01', '2026-09-15'], retain_count: 12 } }] })
    const wrapper = mountBackupView()
    await flushPromises()
    expect(wrapper.text()).toContain('admin.backup.archive.badge')
    await wrapper.get('[data-test="toggle-details"]').trigger('click')
    expect(wrapper.get('[data-field="expires_at"] dd').text()).toBe('admin.backup.archive.retainLatest')
    const button = wrapper.findAll('button').find(button => button.text() === 'common.delete')!
    await button.trigger('click')
    const confirmation = wrapper.findAllComponents(ConfirmDialog).find(dialog => dialog.props('show'))!
    expect(confirmation.props('message')).toBe('admin.backup.archive.deleteConfirm')
    expect(deleteBackup).not.toHaveBeenCalled()
    confirmation.vm.$emit('cancel')
    await flushPromises()
    await button.trigger('click')
    confirmation.vm.$emit('confirm')
    await flushPromises()
    expect(deleteBackup).toHaveBeenCalledWith('archived', true)
  })
  it('masks restore passwords, discards cancellation, and submits only the fresh password', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    const vm = wrapper.vm as any
    const first = vm.restoreBackup('backup-a')
    await flushPromises()
    const dialog = wrapper.findAllComponents(ConfirmDialog).find(dialog => dialog.props('show'))!
    expect(document.body.querySelector('input[type="password"]')).not.toBeNull()
    vm.restorePassword = 'cancelled-secret'
    dialog.vm.$emit('cancel')
    await first
    expect(vm.restorePassword).toBe('')
    expect(adminAPI.backup.restoreBackup).not.toHaveBeenCalled()
    vi.mocked(adminAPI.backup.restoreBackup).mockResolvedValue({ ...baseRecord('backup-b'), restore_status: 'running' } as any)
    const second = vm.restoreBackup('backup-b')
    await flushPromises()
    expect(vm.restorePassword).toBe('')
    vm.restorePassword = 'fresh-secret'
    wrapper.findAllComponents(ConfirmDialog).find(dialog => dialog.props('show'))!.vm.$emit('confirm')
    await second
    expect(adminAPI.backup.restoreBackup).toHaveBeenCalledWith('backup-b', 'fresh-secret')
    expect(vm.restorePassword).toBe('')
  })
})
