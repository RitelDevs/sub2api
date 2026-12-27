import type { SupplierInvite } from './console.generated'
import api from '@/api/client'

export interface Supplier {
  id: number
  name: string
  status: 'active' | 'disabled'
  source?: 'admin' | 'grant' | 'invite'
  default_settlement_rate?: number | null
}

export interface SupplierGroup {
  id: number
  name: string
  platform: string
  supply_distillation: boolean
  supply_coding_annotation: boolean
}

export interface BoardAccount {
  account_id: number
  account_name: string
  supplier_id: number
  supplier_name: string
  platform: string
  status: string
  schedulable: boolean
  supplier_paused: boolean
  effective_rate: number | null
  reason?: string
}

export interface SupplierBoard {
  groups: { group_id: number; group_name: string; accounts: BoardAccount[] }[]
  unbound: BoardAccount[]
}

export interface SupplierSettings {
  rules: { platform: string; model_pattern: string; group_ids: number[] }[]
  overrides: Record<string, number[]>
}

export const supplierLists = {
  suppliers: '/admin/suppliers', review: '/admin/supplier-accounts/pending', groups: '/admin/supplier-groups',
}

export async function getSupplierList<T extends { id: number }>(section: keyof typeof supplierLists, signal: AbortSignal) {
  const { data } = await api.get<{ items: T[] }>(supplierLists[section], { signal })
  if (!Array.isArray(data?.items)) throw new Error('Invalid supplier list')
  return data.items
}

export async function supplierOpsEnabled(signal: AbortSignal) {
  try {
    const { data } = await api.get<{ paofu_ops_enabled?: boolean }>('/admin/settings', { signal })
    return data?.paofu_ops_enabled === true
  } catch (error) {
    if ((error as { status?: number })?.status === 404) return false
    throw error
  }
}

export async function getSupplierBoard(signal: AbortSignal) {
  const { data } = await api.get<SupplierBoard>('/admin/supplier-board', { signal })
  if (!Array.isArray(data?.groups) || !Array.isArray(data?.unbound) ||
    !data.groups.every(group => Array.isArray(group.accounts))) throw new Error('Invalid supplier board')
  return data
}

const validId = (id: number) => Number.isSafeInteger(id) && id > 0
const validIds = (ids: number[]) => Array.isArray(ids) && ids.every(validId)

// PUT replaces both collections. Reject partial or newer shapes instead of filling missing values.
export async function getSupplierSettings(signal?: AbortSignal): Promise<SupplierSettings> {
  const { data } = await api.get<SupplierSettings>('/admin/supplier-settings', { signal })
  const { rules, overrides } = data
  if (Object.keys(data).length !== 2 || !Array.isArray(rules) || !rules.every(rule =>
    Object.keys(rule).length === 3 && typeof rule.platform === 'string' && typeof rule.model_pattern === 'string' && validIds(rule.group_ids)
  ) || !overrides || typeof overrides !== 'object' || Array.isArray(overrides) ||
    !Object.entries(overrides).every(([id, ids]) => validId(Number(id)) && String(Number(id)) === id && validIds(ids))) {
    throw new Error('Incomplete supplier settings')
  }
  return {
    rules: rules.map(({ platform, model_pattern, group_ids }) => ({ platform, model_pattern, group_ids })),
    overrides,
  }
}

export async function saveSupplierSettings(settings: SupplierSettings) {
  await api.put('/admin/supplier-settings', settings)
}

export async function getSupplierInvite(signal: AbortSignal) {
  const { data } = await api.get<SupplierInvite>('/admin/supplier-invite', { signal })
  // Accept only the native registration path and its single, matching opaque token.
  if (typeof data?.token !== 'string' || !/^[\w-]+$/.test(data.token) ||
    data.register_path !== `/register?supplier_invite=${data.token}`) throw new Error('Invalid supplier invitation')
  return new URL(data.register_path, window.location.origin).href
}

export async function regenerateSupplierInvite() {
  // Discard the returned secret. Reading the replacement requires another explicit action.
  await api.post('/admin/supplier-invite/regenerate')
}
