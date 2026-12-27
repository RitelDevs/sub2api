import type { SupplierImportResult as SupplierImportResultRow } from './admin/console.generated'
import type { AxiosRequestConfig, AxiosRequestTransformer } from 'axios'
import api from './client'

export interface SupplierPolicies {
  supply_allow_distillation_group: boolean
  supply_forbid_distillation: boolean
  supply_forbid_coding_annotation: boolean
}

export type SupplierAccount = SupplierPolicies & { id: number; schedulable: boolean }
export interface SupplierImportItem extends SupplierPolicies {
  name: string
  platform: 'openai' | 'anthropic' | 'gemini'
  type: 'apikey'
  credentials: { api_key: string; base_url: string }
  declared_rate: number
}
export type SupplierReceipt = SupplierImportResultRow & { name: string }
export type SupplierImportResult = { kind: 'created'; rows: SupplierReceipt[] } | { kind: 'rejected' | 'unknown' | 'denied' }

export interface SupplierGuard {
  current(): boolean
  canSend(authorization: unknown): boolean
}

export function supplierAccessDenied(error: unknown) {
  const status = (error as { status?: number } | null)?.status
  return status === 401 || status === 403
}

// Also runs after async interceptors and on native auth retries, before handing data to the transport.
export function supplierWriteConfig(canSend: SupplierGuard['canSend']): AxiosRequestConfig {
  const check: AxiosRequestTransformer = (data, headers) => {
    if (!canSend(headers.get('Authorization'))) throw new Error('Supplier session changed')
    return data
  }
  const transforms = api.defaults.transformRequest
  return { transformRequest: [check, ...[transforms ?? []].flat()] }
}

const path = '/supplier/accounts'
export const supplierImportLimit = 100

// f66f69913 supports POST { items } but its GET, like 2.32.5, only returns { items }.
// Keep the release fallback narrow. A deployment can explicitly opt in or out on the list.
async function supportsBatchImport(flag: unknown, signal: AbortSignal) {
  if (flag !== undefined) return flag === true
  try {
    const { data } = await api.get<{ version?: string }>('/settings/public', { signal, timeout: 3000 })
    return typeof data?.version === 'string' && /^v?2\.32\.6(?:\.\d+-ritel|-ritel(?:\.\d+)?)?$/.test(data.version.trim())
  } catch {
    return false
  }
}

export async function listSupplierAccounts(signal: AbortSignal) {
  const { data } = await api.get<{ items: SupplierAccount[]; supports_batch_import?: boolean }>(path, { signal })
  if (!Array.isArray(data?.items)) throw new Error('Invalid supplier account list')
  return { items: data.items, batchSupported: await supportsBatchImport(data.supports_batch_import, signal) }
}

function isReceipt(value: unknown): value is SupplierImportResultRow {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<SupplierReceipt>
  return typeof row.id === 'number' && Number.isSafeInteger(row.id) && row.id > 0 &&
    (row.review_status === 'pending' || row.review_status === 'approved') && typeof row.schedulable === 'boolean'
}

export async function importSupplierAccounts(items: SupplierImportItem[], canSend: SupplierGuard['canSend']): Promise<SupplierImportResult> {
  try {
    const config = supplierWriteConfig(canSend)
    // The server probes keys sequentially, then commits the entire batch in request order.
    const results = items.length === 1
      ? [(await api.post<unknown>(path, items[0], config)).data]
      : (await api.post<{ items: unknown[] }>(path, { items }, { ...config, timeout: 180_000 })).data?.items
    if (!Array.isArray(results) || results.length !== items.length || !results.every(isReceipt) ||
        new Set(results.map(row => row.id)).size !== items.length) return { kind: 'unknown' }
    const rows = results.map(({ id, review_status, schedulable }, index) => ({
      name: items[index].name, id, review_status, schedulable,
    }))
    return { kind: 'created', rows }
  } catch (error) {
    // Client errors and response metadata may contain the original request.
    if (supplierAccessDenied(error)) return { kind: 'denied' }
    const status = (error as { status?: number } | null)?.status
    return { kind: status && [400, 404, 405, 409, 422, 429].includes(status) ? 'rejected' : 'unknown' }
  }
}
