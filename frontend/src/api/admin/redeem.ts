/**
 * Admin Redeem Codes API endpoints
 * Handles redeem code generation and management for administrators
 */

import { apiClient } from '../client'
import type {
  RedeemCode,
  GenerateRedeemCodesRequest,
  BatchUpdateRedeemCodeFields,
  RedeemCodeType,
  PaginatedResponse
} from '@/types'

// The admin list and CSV also include legacy codes and internal adjustments.
export type AdminRedeemCode = Omit<RedeemCode, 'type'> & {
  type: RedeemCodeType | 'trial' | 'admin_balance' | 'admin_concurrency'
}

export interface RedeemCodeFilters {
  type?: AdminRedeemCode['type']
  status?: Exclude<RedeemCode['status'], 'active'>
  search?: string
  sort_by?: string
  sort_order?: 'asc' | 'desc'
}

export interface RedeemCodeStats {
  has_data: boolean
  total_codes: number
  unused_codes: number
  active_codes: number // Redeemable subset of unused_codes.
  used_codes: number
  expired_codes: number
  disabled_codes: number
  total_value: number
  total_value_distributed: number
  by_type: Record<RedeemCodeType | 'trial', number>
}

/**
 * List all redeem codes with pagination
 * @param page - Page number (default: 1)
 * @param pageSize - Items per page (default: 20)
 * @param filters - Optional filters
 * @returns Paginated list of redeem codes
 */
export async function list(
  page: number = 1,
  pageSize: number = 20,
  filters?: RedeemCodeFilters,
  options?: {
    signal?: AbortSignal
  }
): Promise<PaginatedResponse<AdminRedeemCode>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminRedeemCode>>('/admin/redeem-codes', {
    params: {
      page,
      page_size: pageSize,
      ...filters
    },
    signal: options?.signal
  })
  return data
}

/**
 * Get redeem code by ID
 * @param id - Redeem code ID
 * @returns Redeem code details
 */
export async function getById(id: number): Promise<AdminRedeemCode> {
  const { data } = await apiClient.get<AdminRedeemCode>(`/admin/redeem-codes/${id}`)
  return data
}

/**
 * Generate new redeem codes
 * @param count - Number of codes to generate
 * @param type - Type of redeem code
 * @param value - Value of the code
 * @param groupId - Group ID (required for subscription type)
 * @param validityDays - Validity days (for subscription type)
 * @param expiresInDays - Days before the code itself expires
 * @returns Array of generated redeem codes
 */
export async function generate(
  count: number,
  type: RedeemCodeType,
  value: number,
  groupId?: number | null,
  validityDays?: number,
  expiresInDays?: number | null
): Promise<RedeemCode[]> {
  const payload: GenerateRedeemCodesRequest = {
    count,
    type,
    value
  }

  // 订阅类型专用字段
  if (type === 'subscription') {
    payload.group_id = groupId
    if (validityDays && validityDays > 0) {
      payload.validity_days = validityDays
    }
  }
  if (expiresInDays && expiresInDays > 0) {
    payload.expires_in_days = expiresInDays
  }

  const { data } = await apiClient.post<RedeemCode[]>('/admin/redeem-codes/generate', payload)
  return data
}

/**
 * Delete redeem code
 * @param id - Redeem code ID
 * @returns Success confirmation
 */
export async function deleteCode(id: number): Promise<{ message: string }> {
  const { data } = await apiClient.delete<{ message: string }>(`/admin/redeem-codes/${id}`)
  return data
}

/**
 * Batch delete redeem codes
 * @param ids - Array of redeem code IDs
 * @returns Success confirmation
 */
export async function batchDelete(ids: number[]): Promise<{
  deleted: number
  message: string
}> {
  const { data } = await apiClient.post<{
    deleted: number
    message: string
  }>('/admin/redeem-codes/batch-delete', { ids })
  return data
}

/**
 * Batch update selected redeem code fields
 * @param ids - Array of redeem code IDs
 * @param fields - Field collection to update
 * @returns Updated count
 */
export async function batchUpdate(
  ids: number[],
  fields: BatchUpdateRedeemCodeFields
): Promise<{
  updated: number
  message: string
}> {
  const { data } = await apiClient.post<{
    updated: number
    message: string
  }>('/admin/redeem-codes/batch-update', { ids, fields })
  return data
}

/**
 * Expire redeem code
 * @param id - Redeem code ID
 * @returns Updated redeem code
 */
export async function expire(id: number): Promise<RedeemCode> {
  const { data } = await apiClient.post<RedeemCode>(`/admin/redeem-codes/${id}/expire`)
  return data
}

/**
 * Get redeem code statistics
 * @returns Statistics about redeem codes
 */
export async function getStats(signal?: AbortSignal): Promise<RedeemCodeStats> {
  const { data } = await apiClient.get<RedeemCodeStats>('/admin/redeem-codes/stats', { signal })
  // Older servers returned placeholder zeros without a sample indicator.
  if (typeof data?.has_data !== 'boolean' || (data.has_data && ![
    data.total_codes, data.unused_codes, data.active_codes, data.used_codes, data.total_value_distributed
  ].every(Number.isFinite))) {
    throw new Error('Invalid redeem code statistics')
  }
  return data
}

/**
 * Export redeem codes to CSV
 * @param filters - Optional filters
 * @returns CSV data as blob
 */
export async function exportCodes(filters?: RedeemCodeFilters, signal?: AbortSignal): Promise<Blob> {
  const { data, status } = await apiClient.get<Blob>('/admin/redeem-codes/export', {
    params: filters,
    responseType: 'blob',
    signal,
    timeout: 120_000
  })
  // Blob mode waits for the entire transfer, but bypasses JSON envelope handling.
  if (status !== 200 || !(data instanceof Blob) || !data.size || data.type.split(';')[0].trim() !== 'text/csv') {
    throw new Error('Invalid redeem code CSV')
  }
  return data
}

export const redeemAPI = {
  list,
  getById,
  generate,
  delete: deleteCode,
  batchDelete,
  batchUpdate,
  expire,
  getStats,
  exportCodes
}

export default redeemAPI
