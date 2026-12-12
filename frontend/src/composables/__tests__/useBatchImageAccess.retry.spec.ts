// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

const list = vi.hoisted(() => vi.fn())
const auth = reactive({ isAuthenticated: true, isSimpleMode: false, user: { id: 1 } })
vi.mock('@/api/keys', () => ({ keysAPI: { list } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))

beforeEach(() => {
  vi.resetModules()
  list.mockReset()
  auth.user = { id: 1 }
  auth.isSimpleMode = false
})

describe('batch image access lookup', () => {
  it('retries a failed lookup when another consumer requests access', async () => {
    list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      items: [{ status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true } }], pages: 1,
    })
    const { useBatchImageAccess } = await import('../useBatchImageAccess')
    const access = useBatchImageAccess()
    expect(await access.refreshBatchImageAccess()).toBe(false)
    expect(access.batchImageAccessLoaded.value).toBe(false)
    expect(await useBatchImageAccess().refreshBatchImageAccess()).toBe(true)
    expect(list).toHaveBeenCalledTimes(2)
    expect(access.canUseBatchImage.value).toBe(true)
  })

  it('continues caching a successful lookup with no eligible keys', async () => {
    list.mockResolvedValue({ items: [], pages: 1 })
    const { useBatchImageAccess } = await import('../useBatchImageAccess')
    const access = useBatchImageAccess()
    expect(await access.refreshBatchImageAccess()).toBe(false)
    expect(access.batchImageAccessLoaded.value).toBe(true)
    expect(await access.refreshBatchImageAccess()).toBe(false)
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('invalidates navigation access when the active account changes', async () => {
    list.mockResolvedValueOnce({ items: [{ status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true } }], pages: 1 })
      .mockResolvedValueOnce({ items: [], pages: 1 })
    const { useBatchImageAccess } = await import('../useBatchImageAccess')
    const access = useBatchImageAccess()
    expect(await access.refreshBatchImageAccess()).toBe(true)
    auth.user = { id: 2 }
    expect(access.canUseBatchImage.value).toBe(false)
    expect(await access.refreshBatchImageAccess()).toBe(false)
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('stops obsolete pagination and ignores late results when replacing a lookup', async () => {
    let finish!: (page: { items: unknown[]; pages: number }) => void
    list.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ items: [], pages: 1 })
    const { useBatchImageAccess } = await import('../useBatchImageAccess')
    const access = useBatchImageAccess()
    const first = access.refreshBatchImageAccess()
    auth.user = { id: 2 }
    const current = access.refreshBatchImageAccess()
    finish({ items: [{ status: 'active' }], pages: 2 })
    expect(await Promise.all([first, current])).toEqual([false, false])
    expect(list.mock.calls.map(([page]) => page)).toEqual([1, 1])
    expect(list.mock.calls[0][3].signal.aborted).toBe(true)
    expect(access.batchImageAccessLoaded.value).toBe(true)
  })

  it('skips the key scan when the batch image menu is hidden in simple mode', async () => {
    auth.isSimpleMode = true
    const { useBatchImageAccess } = await import('../useBatchImageAccess')
    expect(await useBatchImageAccess().refreshBatchImageAccess()).toBe(false)
    expect(list).not.toHaveBeenCalled()
  })
})
