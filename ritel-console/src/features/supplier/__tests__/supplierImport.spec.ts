import { afterEach, expect, it, vi } from 'vitest'
import api from '@/api/client'
import { importSupplierAccounts, listSupplierAccounts } from '@/api/supplier'
import { importItems, newImport } from '../accountImport'

vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))
const original = api.defaults.adapter
afterEach(() => {
  api.defaults.adapter = original
  vi.restoreAllMocks()
  localStorage.removeItem('auth_token')
  localStorage.removeItem('auth_user')
})

it('stops a queued write when the browser changes identity between the click and Axios dispatch', async () => {
  const send = vi.fn(async config => ({ config, status: 201, statusText: 'OK', headers: {},
    data: { id: 1, review_status: 'approved', schedulable: true } }))
  api.defaults.adapter = send
  localStorage.setItem('auth_user', JSON.stringify({ id: 5, supplier_id: 7 }))
  localStorage.setItem('auth_token', 'first-session')
  const draft = { ...newImport(), name: 'Edge', keys: ['test-only'] }
  const result = importSupplierAccounts(importItems(draft), header => header === 'Bearer first-session')
  localStorage.setItem('auth_token', 'next-session')
  await result
  expect(send).not.toHaveBeenCalled()
})

it.each([
  ['v2.32.6', true], ['2.32.6-ritel', true], ['v2.32.6.12-ritel', true], ['2.32.6-ritel.1', true],
  ['2.32.5', false], ['2.32.3.5-ritel', false], ['2.32.6-rc.1', false], ['2.32.60', false],
  ['2.32.7', false], ['dev', false], [undefined, false],
] as const)('recognizes only reviewed backend releases when the flag is absent (%s)', async (version, supported) => {
  api.defaults.adapter = async config => ({
    config, status: 200, statusText: 'OK', headers: {},
    data: config.url === '/supplier/accounts' ? { items: [] } : { code: 0, data: { version } },
  })
  expect((await listSupplierAccounts(new AbortController().signal)).batchSupported).toBe(supported)
})

it('retains the account list when the optional version request fails', async () => {
  api.defaults.adapter = async config => {
    if (config.url === '/settings/public') throw new Error('Offline')
    return { config, status: 200, statusText: 'OK', headers: {}, data: { items: [{ id: 8 }] } }
  }
  expect(await listSupplierAccounts(new AbortController().signal)).toEqual({ items: [{ id: 8 }], batchSupported: false })
})

it('sends credentials only in the POST body and discards echoed values from a rejected import', async () => {
  localStorage.setItem('auth_user', JSON.stringify({ id: 5, supplier_id: 7 }))
  localStorage.setItem('auth_token', 'first-session')
  const storage = vi.spyOn(Storage.prototype, 'setItem')
  const requests: { method?: string; url: string; body: string }[] = []
  api.defaults.adapter = async config => {
    requests.push({ method: config.method, url: api.getUri(config), body: config.data })
    throw { config, response: { status: 422, data: { message: config.data, metadata: { request: config.data } } } }
  }
  const draft = { ...newImport(), name: 'Demo', base: 'https://private.example.test', keys: ['secret-a', 'secret-b'] }
  const result = await importSupplierAccounts(importItems(draft), header => header === 'Bearer first-session')
  expect(result).toEqual({ kind: 'rejected' })
  expect(requests).toHaveLength(1)
  const [{ method, url, body }] = requests
  expect(method).toBe('post')
  expect(new URL(url, location.origin).pathname).toBe('/api/v1/supplier/accounts')
  expect(JSON.parse(body).items.map((item: { credentials: unknown }) => item.credentials)).toEqual([
    { api_key: 'secret-a', base_url: 'https://private.example.test' },
    { api_key: 'secret-b', base_url: 'https://private.example.test' },
  ])
  expect(JSON.stringify([url, storage.mock.calls])).not.toMatch(/secret-|private\.example/)
})
