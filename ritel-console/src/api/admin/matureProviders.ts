import type { ProviderMember, ProviderAccountResult } from './console.generated'
import api from '@/api/client'

export interface ProviderMetrics {
  balance: number | null
  today_spend: number | null
  total_spend: number | null
  total_recharge: number | null
  currency: string
}
export interface MatureProvider {
  /** Absent on older catalogs. An explicit null means unlimited. */
  max_concurrency?: number | null
  refresh_interval_seconds: number
  id: number
  revision: number
  name: string
  site_type: 'sub2api' | 'newapi'
  base_url: string
  notes: string
  cost_multiplier: number | null
  low_balance_threshold: number | null
  suppress_low_balance_alert: boolean
  status: 'unknown' | 'connected' | 'disconnected'
  metrics: ProviderMetrics
  observed_at: string | null
  updated_at: string
  auth_mode: 'token' | 'password' | 'key_probe'
  account: string
  user_id: string
  has_credential: boolean
  last_error?: string
}
export interface ProviderInput {
  /** Omit to preserve the limit, send zero to remove it. */
  max_concurrency?: number
  refresh_interval_seconds?: number
  name: string
  site_type: 'sub2api' | 'newapi'
  base_url: string
  notes: string
  cost_multiplier: number | null
  low_balance_threshold: number | null
  suppress_low_balance_alert: boolean
  auth_mode: 'token' | 'password' | 'key_probe'
  account: string
  user_id: string
  access_token?: string
  refresh_token?: string
  password?: string
  revision?: number
}
export interface ProviderPage { items: MatureProvider[]; total: number; page: number; page_size: number }
export const listProviders = async (params: { search: string; status: string; page: number; page_size: number }, signal?: AbortSignal) =>
  (await api.get<ProviderPage>('/admin/providers', { params, signal })).data
export const saveProvider = async (id: number | null, input: ProviderInput) =>
  (id == null ? await api.post<MatureProvider>('/admin/providers', input) : await api.put<MatureProvider>(`/admin/providers/${id}`, input)).data
export const refreshProvider = async (p: MatureProvider) =>
  (await api.post<MatureProvider>(`/admin/providers/${p.id}/refresh`, { revision: p.revision })).data
export const deleteProvider = async (p: MatureProvider) =>
  (await api.delete(`/admin/providers/${p.id}`, { data: { revision: p.revision, confirm: true } })).data

export type { ProviderMember }
export interface ProviderUsage {
  provider_id: number
  in_use: number | null
  accounts: ProviderMember[]
}
export const providerAccountPlatforms = ['openai', 'anthropic', 'gemini', 'grok'] as const
export interface AddProviderAccountsInput {
  platform: typeof providerAccountPlatforms[number]
  group_ids: number[]
  items: { name: string; api_key: string; concurrency: number }[]
}
export type AddProviderAccountResult = ProviderAccountResult

export const getProviderUsage = async (ids: number[], signal?: AbortSignal) =>
  (await api.get<{ items: ProviderUsage[] }>('/admin/providers/usage', { params: { ids: ids.join(',') }, signal })).data.items

export const addProviderAccounts = async (id: number, input: AddProviderAccountsInput) =>
  (await api.post<{ items: AddProviderAccountResult[] }>(`/admin/providers/${id}/accounts`, input, {
    headers: { 'Idempotency-Key': crypto.randomUUID() }, timeout: 130_000,
  })).data.items

export const removeProviderAccount = async (id: number, accountId: number) =>
  (await api.delete<{ removed: number }>(`/admin/providers/${id}/accounts/${accountId}`)).data.removed
