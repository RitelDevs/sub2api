import { buildGatewayUrl } from '@/api/url'
import { parseDateBoundary } from '@/utils/dateRange'
import type { UsageLog } from '@/types'

export type Charge = Pick<UsageLog, 'id' | 'request_id' | 'model' | 'created_at' | 'actual_cost' | 'total_cost' |
  'rate_multiplier' | 'input_tokens' | 'output_tokens' | 'cache_read_tokens' | 'cache_creation_tokens' |
  'duration_ms' | 'first_token_ms' | 'image_count' | 'request_type' | 'reasoning_effort' | 'inbound_endpoint'> & {
  upstream_response_model?: string
  billing_mode?: string
}
export interface Charges { rows: Charge[]; partial: boolean }

export class QueryFailure extends Error {
  constructor(readonly status: number) { super() }
}

// The credential lives only for the submitted request, including its cursor pages.
export async function readUsage<T>(key: string, params: URLSearchParams, signal: AbortSignal, records = false): Promise<T> {
  const path = records ? '/v1/usage/records' : '/v1/usage'
  const response = await fetch(`${buildGatewayUrl(path)}?${params}`, {
    headers: { Authorization: `Bearer ${key}` }, signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  })
  if (!response.ok) throw new QueryFailure(response.status)
  // Never render a reflected credential, including one embedded in a request ID.
  return JSON.parse(JSON.stringify(await response.json()), (_, value) =>
    typeof value === 'string' && value.includes(key) ? '—' : value)
}

export async function readCharges(key: string, day: string, signal: AbortSignal): Promise<Charges> {
  const params = new URLSearchParams({
    start_time: parseDateBoundary(day).toISOString(), end_time: parseDateBoundary(day, true).toISOString(), limit: '1000',
  })
  const rows: Charge[] = []
  // This endpoint returns oldest first. Keep a fixed local calendar day across pages.
  for (let page = 0; page < 5; page++) {
    const result = await readUsage<{ data: Charge[]; has_more: boolean; next_cursor?: string }>(key, params, signal, true)
    if (signal.aborted || !Array.isArray(result?.data)) throw new Error()
    rows.push(...result.data)
    if (!result.has_more) return { rows: rows.reverse(), partial: false }
    if (!result.next_cursor || result.next_cursor === '—') throw new Error()
    params.set('cursor', result.next_cursor)
  }
  return { rows: rows.reverse(), partial: true }
}
