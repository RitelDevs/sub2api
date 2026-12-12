import { exampleKeys } from '../fixtures'
import { firstDay, sampleDay, type StudioRequest } from '../usage-fixtures'

export const variants = [
  { id: 'spectrum', name: '光谱' },
  { id: 'ledger', name: '纸墨' },
  { id: 'meter', name: '仪表' },
] as const
export type Variant = (typeof variants)[number]['id']
export type Scenario = 'daily' | 'new' | 'limited' | 'error'
export type Period = '5h' | '7d' | 'total'
export const windows = [
  { value: '5h', label: '5 小时', start: `${sampleDay}T20:30:00`, resets: '12 月 3 日 01:30' },
  { value: '7d', label: '7 天', start: firstDay(4), resets: '12 月 6 日 00:00' },
  { value: 'total', label: '总额度', start: '', resets: '' },
] as const
export const activeKeys = exampleKeys.filter((key) => key.active)
const limits = new Map<number, [number, number, number]>([
  [801, [0.25, 6, 50]],
  [802, [0.1, 5, 35]],
  [803, [0.05, 3, 12]],
  [805, [0.12, 8, 25]],
])
export const keyName = (id: number) => activeKeys.find((key) => key.id === id)?.name ?? '首次接入'
export const number = (value: number) => value.toLocaleString('en-US')
export const cash = (value: number, precision = 4) => `$${value.toFixed(precision)}`
export const tokens = (row: StudioRequest) => row.input + row.output + row.cache
export const totalCost = (rows: StudioRequest[]) => rows.reduce((sum, row) => sum + row.cost, 0)
export const clock = (row: StudioRequest) => row.time.slice(11)
export const shortDate = (date: string) => date.slice(5, 10).replace('-', '/')
export const duration = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`)

export interface Filter {
  from?: string
  to?: string
  date?: string
  model?: string
  key?: number
}
export interface Summary {
  availableKeys: typeof activeKeys
  rows: StudioRequest[]
  today: StudioRequest[]
  balance: number
  cost: number
  tokens: number
  scenario: Scenario
}
export type OverviewEvents = {
  records: [filter: Filter]
  connect: [key?: number]
  receipt: [row: StudioRequest]
  keys: []
  usage: []
}
export function filtered(rows: StudioRequest[], filter: Filter) {
  const prefix = (filter.date || '').replace(' ', 'T').slice(0, 13)
  return rows.filter(
    (row) =>
      (!filter.from || row.time >= filter.from) &&
      (!filter.to || row.time.slice(0, 10) <= filter.to) &&
      row.time.startsWith(prefix) &&
      (!filter.key || filter.key === row.keyId) &&
      (!filter.model || filter.model === row.model),
  )
}
export function allowance(summary: Summary, keyId: number, period: Period) {
  const interval = windows.find((item) => item.value === period)!
  const applicable = summary.rows.filter((row) => row.keyId === keyId && row.time >= interval.start)
  const spent = totalCost(applicable)
  const exhausted = summary.scenario === 'limited' && keyId === 801 && period === '5h'
  const limit = exhausted ? spent : (limits.get(keyId) ?? [1, 5, 20])[windows.indexOf(interval)]
  return {
    spent,
    limit,
    resets: interval.resets,
    count: applicable.length,
    remaining: Math.max(0, limit - spent),
    percent: Math.max(0, Math.round((1 - spent / limit) * 100)),
  }
}
export function firstRequest(client: string, keyId: number): StudioRequest {
  return {
    id: 'demo_first',
    time: `${sampleDay}T23:59:59`,
    keyId,
    model: client === 'Claude Code' ? 'claude-sonnet-5-5' : 'gpt-6.2-sol',
    input: 800,
    output: 240,
    cache: 100,
    cost: 0.00355,
    ms: 836,
  }
}
