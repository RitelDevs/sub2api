// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { create, deleteKey, getConcurrency, update } from '../keys'
import { keyAccessRevision } from '../batchImageKeys'
import { apiClient } from '../client'

vi.mock('../client', () => ({ apiClient: { post: vi.fn(), put: vi.fn(), get: vi.fn(), delete: vi.fn() } }))

it('invalidates the access lookup only after successful eligibility changes', async () => {
  const initial = keyAccessRevision.value
  vi.mocked(apiClient.post).mockResolvedValue({ data: { id: 8 } })
  vi.mocked(apiClient.put).mockResolvedValue({ data: { id: 8 } })
  vi.mocked(apiClient.delete).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: {} })
  await create('Demo')
  await update(8, { name: 'Renamed' })
  expect(keyAccessRevision.value).toBe(initial + 1)
  await update(8, { group_id: 9 })
  await update(8, { status: 'inactive' })
  await expect(deleteKey(8)).rejects.toThrow('offline')
  expect(keyAccessRevision.value).toBe(initial + 3)
  await deleteKey(8)
  expect(keyAccessRevision.value).toBe(initial + 4)
})

describe('API key concurrency payloads', () => {
  beforeEach(() => vi.resetAllMocks())

  it.each([0, 8])('preserves concurrency_limit=%s in create and update requests and responses', async (limit) => {
    const key = { id: 1, name: 'test-key', concurrency_limit: limit }
    vi.mocked(apiClient.post).mockResolvedValue({ data: key })
    vi.mocked(apiClient.put).mockResolvedValue({ data: key })

    expect(await create('test-key', 42, undefined, undefined, undefined, undefined, undefined, undefined, limit)).toEqual(key)
    expect(apiClient.post).toHaveBeenCalledWith('/keys', {
      name: 'test-key', group_id: 42, concurrency_limit: limit,
    })
    expect(await update(1, { concurrency_limit: limit })).toEqual(key)
    expect(apiClient.put).toHaveBeenCalledWith('/keys/1', { concurrency_limit: limit })
  })

  it('sends an explicit zero for the default create limit', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ data: {} })
    await create('test-key')
    expect(apiClient.post).toHaveBeenCalledWith('/keys', { name: 'test-key', concurrency_limit: 0 })
  })

  it.each([
    ['2026-12-03T08:10:00.000Z', { expires_at: '2026-12-03T08:10:00.000Z' }],
    [7, { expires_in_days: 7 }],
  ] as const)('serializes only the selected expiry field for %s', async (expiration, field) => {
    vi.mocked(apiClient.post).mockResolvedValue({ data: {} })
    await create('temp-key', 42, undefined, undefined, undefined, undefined, expiration)
    expect(apiClient.post).toHaveBeenCalledWith('/keys', { name: 'temp-key', group_id: 42, concurrency_limit: 0, ...field })
  })

  it('preserves server validation errors', async () => {
    const error = { response: { data: { detail: 'Concurrency limit rejected' } } }
    vi.mocked(apiClient.put).mockRejectedValue(error)
    await expect(update(1, { concurrency_limit: 8 })).rejects.toBe(error)
  })

  it.each([{ ids: [] }, { ids: [11, 12] }])('reads actual policy and counts for $ids with cancellation', async ({ ids }) => {
    const snapshot = { queue_policy: { max_waiting: 7, timeout_seconds: 12 }, items: [] }
    vi.mocked(apiClient.get).mockResolvedValue({ data: snapshot })
    const controller = new AbortController()
    expect(await getConcurrency(ids, { signal: controller.signal })).toEqual(snapshot)
    expect(apiClient.get).toHaveBeenCalledWith('/keys/concurrency', {
      params: ids.length ? { ids: '11,12' } : {}, signal: controller.signal,
    })
  })

  it('propagates statistics failure without substituting zero counts or a default policy', async () => {
    const error = { response: { status: 503 } }
    vi.mocked(apiClient.get).mockRejectedValue(error)
    await expect(getConcurrency([1])).rejects.toBe(error)
  })
})
