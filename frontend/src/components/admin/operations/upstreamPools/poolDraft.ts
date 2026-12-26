export const endpoint = '/admin/accounts/upstream-pools'
export async function client() { return (await import('@/api/client')).apiClient }

export interface ImportSeed {
  kind: Pool['kind']
  name: string
  url: string
  key: string
  concurrency: number
  groups: number[]
  models: string[]
}
export interface Rule {
  enabled: boolean
  group_ids: number[]
  model: string
  control_effort: string
  target_effort: string
  mode: 'observe' | 'persistent' | 'model'
  interval_minutes: number
  rest_minutes: number
  failures: number
  passes: number
  daily_limit: number
  trace_enabled: boolean
  trace_model: string
  trace_interval_minutes: number
}
export interface Health {
  trace?: string; checked_at?: string; next_at?: string; requests_today?: number; failures?: number; passes?: number
  history?: {at: string; status: string; detail: string}[]
  status: string
  detail: string
  isolated: boolean
}
export interface Scheduling { window_minutes: number; min_samples: number; min_success_percent: number; max_ttft_ms: number; expected_output_tokens: number; quote_ttl_minutes: number }
export interface ModelRoute { model: string; protocol: 'inherit' | 'responses' | 'chat_completions'; pricing: 'inherit' | 'per_request' | 'per_token'; currency: 'USD' | 'CNY'; per_request?: number; input_per_million?: number; output_per_million?: number }
export interface Line {
  model_routes?: ModelRoute[]
  can_probe?: boolean
  can_trace?: boolean
  remote_id?: string
  rate_at?: string
  rate_source?: string
  default_group?: boolean
  observed_groups?: { id:number; name:string; platform:string; status:string; rate:number }[]
  remote_description?: string
  observed_rate?: number
  observed_models?: string[]
  initial_models?: string[]
  sync_history?: {
      at: string
      status: string
      detail: string
  }[]
  rule?: Rule
  health?: Health
  account_id: number
  name: string
  platform: 'openai' | 'anthropic' | 'gateway'
  group_ids: number[]
  remote_group: string
  concurrency: number
  in_use?: number
  model_costs: Record<string, number>
  sync_status?: string
  api_key?: string
  provider_key_id?: string
}
export interface Pool {
  scheduling?: Scheduling
  upstream_channel_id?: number
  confirm_upstream_channel_binding?: boolean
  in_use?: number | null
  auto_sync?: boolean
  use_group_rate?: boolean
  id: number
  revision: number
  name: string
  kind: 'sub2api' | 'new_api'
  base_url: string
  concurrency: number
  cost_first: boolean
  provider_id?: number
  lines: Line[]
}

export function emptyPool(seed?: ImportSeed): Pool {
  const pool: Pool = {
    id: 0, revision: 0, name: seed?.name ?? '', kind: seed?.kind ?? 'sub2api', base_url: seed?.url ?? '',
    concurrency: Math.max(1, seed?.concurrency || 1), cost_first: false, upstream_channel_id: 0, lines: [],
  }
  if (seed?.key) pool.lines.push({
    ...emptyLine(pool.concurrency, seed.groups), name: seed.name || 'Key #1', api_key: seed.key,
    initial_models: [...seed.models],
  })
  return pool
}
export function emptyLine(concurrency: number, groups: number[]): Line {
  return { account_id: 0, name: '', platform: 'openai', group_ids: [...groups], remote_group: '', concurrency, model_costs: {} }
}
export function defaultRule(): Rule {
  return {
    enabled: false, group_ids: [], model: 'gpt-6.3-astra', control_effort: 'high', target_effort: 'disabled',
    mode: 'observe', interval_minutes: 30, rest_minutes: 15, failures: 2, passes: 2, daily_limit: 100,
    trace_enabled: false, trace_model: 'gpt-6-luna', trace_interval_minutes: 1440,
  }
}
export function editPool(pool: Pool) {
  const draft = JSON.parse(JSON.stringify(pool)) as Pool
  draft.lines ??= []
  draft.cost_first ??= false
  draft.upstream_channel_id = 0
  draft.confirm_upstream_channel_binding = false
  for (const line of draft.lines) {
    if (!line.rule) continue
    line.rule.control_effort ||= 'high'
    line.rule.target_effort ||= 'disabled'
  }
  return draft
}
export const schedulingFields = [
  { key: 'window_minutes', label: 'windowMinutes', min: 1, max: 60 },
  { key: 'min_samples', label: 'minSamples', min: 1, max: 1000000 },
  { key: 'min_success_percent', label: 'minSuccess', min: 0, max: 100 },
  { key: 'max_ttft_ms', label: 'maxTtft', min: 0, max: 3600000 },
  { key: 'expected_output_tokens', label: 'expectedOutput', min: 1, max: 10000000 },
  { key: 'quote_ttl_minutes', label: 'quoteTtl', min: 1, max: 1440 },
] as const
export function defaultScheduling(): Scheduling {
  return { window_minutes: 10, min_samples: 5, min_success_percent: 90, max_ttft_ms: 15000, expected_output_tokens: 1024, quote_ttl_minutes: 30 }
}
function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}
function positive(value: unknown) { return nonnegative(value) && value > 0 }
function validPrices(route: ModelRoute) {
  if (route.pricing === 'per_request') return positive(route.per_request)
  if (route.pricing === 'per_token') {
    return nonnegative(route.input_per_million) && nonnegative(route.output_per_million) &&
      (route.input_per_million > 0 || route.output_per_million > 0)
  }
  return route.pricing === 'inherit'
}
export function parseCosts(value?: string): Record<string, number> {
  try {
    const costs: unknown = value?.trim() ? JSON.parse(value) : {}
    if (costs && typeof costs === 'object' && !Array.isArray(costs) && Object.values(costs).every(positive)) {
      return costs as Record<string, number>
    }
  } catch { /* Invalid JSON has the same field error as an invalid value. */ }
  throw new Error('upstreamPools.modelCostsMustBeA')
}

// Inspection and saving must validate the same snapshot without rewriting the live draft.
export function poolPayload(draft: Pool, costs: string[]) {
  const pool = JSON.parse(JSON.stringify(draft)) as Pool
  const cfg = pool.scheduling
  if (cfg && schedulingFields.some(({ key, min, max }) => {
    const value = cfg[key]
    const valid = key === 'min_success_percent' ? Number.isFinite(value) : Number.isSafeInteger(value)
    return !valid || value < min || value > max
  })) throw new Error('upstreamPools.invalidScheduling')
  pool.lines.forEach((line, i) => {
    line.model_costs = parseCosts(costs[i])
    const names = new Set<string>()
    for (const route of line.model_routes || []) {
      route.model = route.model.trim()
      if (!route.model || names.has(route.model) || !validPrices(route)) throw new Error('upstreamPools.invalidModelRoutes')
      names.add(route.model)
    }
  })
  return pool
}
