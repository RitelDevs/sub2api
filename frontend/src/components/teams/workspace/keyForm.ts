import type { TeamAPIKey } from '@/types/teams'
import { keyChanges } from '@/utils/teamPolicy'

export type KeyEditor = { action: 'create' } | { action: 'edit' | 'rotate'; row: TeamAPIKey }
export const limits = [
  ['quota', 'quotaLabel'], ['concurrency_limit', 'concurrencyLabel'],
  ['rate_limit_5h', 'rate5hLabel'], ['rate_limit_1d', 'rate1dLabel'], ['rate_limit_7d', 'rate7dLabel'],
] as const

export function keyDraft(row?: TeamAPIKey) {
  return {
    name: row?.name ?? '', group_id: row?.group_id ?? null, status: row?.status ?? 'active',
    ip_whitelist: row?.ip_whitelist?.join('\n') ?? '', expires_in_days: '' as number | string,
    quota: row?.quota ?? 0, concurrency_limit: row?.concurrency_limit ?? 0,
    rate_limit_5h: row?.rate_limit_5h ?? 0, rate_limit_1d: row?.rate_limit_1d ?? 0, rate_limit_7d: row?.rate_limit_7d ?? 0,
  }
}

export function keyFields(form: ReturnType<typeof keyDraft>) {
  return {
    name: form.name.trim(), group_id: form.group_id,
    quota: Number(form.quota), concurrency_limit: Number(form.concurrency_limit),
    rate_limit_5h: Number(form.rate_limit_5h), rate_limit_1d: Number(form.rate_limit_1d), rate_limit_7d: Number(form.rate_limit_7d),
    ip_whitelist: form.ip_whitelist.split(/[\n,]+/).map(ip => ip.trim()).filter(Boolean),
  }
}

export function keyPatch(row: TeamAPIKey, form: ReturnType<typeof keyDraft>) {
  const status = form.status === 'active' || form.status === 'inactive' ? form.status : undefined
  return keyChanges(row, { ...keyFields(form), status })
}
