import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// Mock i18n
vi.mock('@/i18n', () => ({
  i18n: {
    global: {
      t: (key: string) => key,
    },
  },
}))

// Mock app store
const mockShowSuccess = vi.fn()
const mockShowError = vi.fn()
const mockHideToast = vi.fn()

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showSuccess: mockShowSuccess,
    showError: mockShowError,
    hideToast: mockHideToast,
  }),
}))

import { useClipboard } from '@/composables/useClipboard'

describe('useClipboard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    vi.clearAllMocks()

    // 默认模拟安全上下文 + Clipboard API
    Object.defineProperty(window, 'isSecureContext', { value: true, writable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
      writable: true,
      configurable: true,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    // 恢复 execCommand
    if ('execCommand' in document) {
      delete (document as any).execCommand
    }
  })

  it('复制成功后 copied 变为 true，并在 2 秒后自动恢复为 false', async () => {
    const { copied, copyToClipboard } = useClipboard()
    expect(copied.value).toBe(false)

    await copyToClipboard('hello')
    expect(copied.value).toBe(true)

    vi.advanceTimersByTime(2000)

    expect(copied.value).toBe(false)
  })

  it('keeps feedback for two seconds after the latest copy', async () => {
    const { copied, copyToClipboard } = useClipboard()
    await copyToClipboard('first')
    vi.advanceTimersByTime(1500)
    await copyToClipboard('second')
    vi.advanceTimersByTime(500)
    expect(copied.value).toBe(true)
    vi.advanceTimersByTime(1500)
    expect(copied.value).toBe(false)
  })

  it('replaces only the previous notification from the same copy control', async () => {
    mockShowSuccess.mockReturnValueOnce('first').mockReturnValueOnce('other')
    mockShowError.mockReturnValueOnce('failure')
    const control = useClipboard()
    await control.copyToClipboard('one')
    await useClipboard().copyToClipboard('other')
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('denied'))
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false })
    await control.copyToClipboard('two')
    await control.copyToClipboard('three')
    expect(mockHideToast.mock.calls).toEqual([['first'], ['failure']])
  })

  it('clears stale success and restores the trigger after fallback failure', async () => {
    const { copied, copyToClipboard } = useClipboard()
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    try {
      trigger.focus()
      await copyToClipboard('first')
      vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('denied'))
      Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false })
      expect(await copyToClipboard('second')).toBe(false)
      expect(copied.value).toBe(false)
      expect(document.activeElement).toBe(trigger)
    } finally {
      trigger.remove()
    }
  })

  it('does not retry an earlier copy over a more recent one', async () => {
    let rejectFirst!: (error: Error) => void
    vi.mocked(navigator.clipboard.writeText).mockReturnValueOnce(new Promise<void>((_, reject) => { rejectFirst = reject }))
    const fallback = vi.fn()
    Object.defineProperty(document, 'execCommand', { configurable: true, value: fallback })
    const { copied, copyToClipboard } = useClipboard()
    const first = copyToClipboard('first')
    await copyToClipboard('second')
    rejectFirst(new Error('denied'))
    expect(await first).toBe(false)
    expect(fallback).not.toHaveBeenCalled()
    expect(copied.value).toBe(true)
  })

  it.each([
    ['已复制', '已复制'],
    [undefined, 'common.copiedToClipboard']
  ])('复制成功时用自定义消息 %s 调用 showSuccess(%s)', async (message, expected) => {
    const { copyToClipboard } = useClipboard()

    await copyToClipboard('hello', message)

    expect(mockShowSuccess).toHaveBeenCalledWith(expected)
  })

  it('空文本返回 false 且不复制', async () => {
    const { copyToClipboard, copied } = useClipboard()

    const result = await copyToClipboard('')

    expect(result).toBe(false)
    expect(copied.value).toBe(false)
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled()
  })

  it.each([
    ['Clipboard API 失败时降级到 fallback', true, 1],
    ['非安全上下文使用 fallback', false, 0]
  ])('%s', async (_name, secure, apiCalls) => {
    Object.defineProperty(window, 'isSecureContext', { value: secure, writable: true })
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error('API failed'))
    // jsdom 没有 execCommand，手动定义
    const execCommand = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })

    const { copyToClipboard, copied } = useClipboard()

    expect(await copyToClipboard('fallback text')).toBe(true)
    expect(copied.value).toBe(true)
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(apiCalls)
    expect(execCommand).toHaveBeenCalledWith('copy')
  })

  const denied = () => { throw new DOMException('Copy denied', 'NotAllowedError') }

  it.each([
    ['fallback throws', false, denied],
    ['fallback throws', true, denied],
    ['fallback returns false', true, () => false]
  ])('reports the failure when the %s (secure context: %s)', async (_name, secure, execCommand) => {
    Object.defineProperty(window, 'isSecureContext', { value: secure, writable: true })
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error('Clipboard denied'))
    Object.defineProperty(document, 'execCommand', { configurable: true, value: vi.fn(execCommand) })
    const { copyToClipboard, copied } = useClipboard()
    await expect(copyToClipboard('text')).resolves.toBe(false)
    expect(copied.value).toBe(false)
    expect(mockShowError).toHaveBeenCalledWith('common.copyFailed')
    expect(mockShowSuccess).not.toHaveBeenCalled()
    expect(document.querySelector('textarea')).toBeNull()
  })
})
