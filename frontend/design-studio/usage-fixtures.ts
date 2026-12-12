// All preview screens aggregate the same fictional requests. Dates use a fixed UTC clock.
import type { PrismTrendPoint, PrismUsagePreset } from '@/design/console/prism/workspace/analytics'
export const sampleDay = '2026-12-02'
const dayMs = 86_400_000
const end = Date.parse(`${sampleDay}T23:59:59.999Z`)
export function firstDay(days: number) {
  return new Date(end - (days - 1) * dayMs).toISOString().slice(0, 10)
}
const modelIds = ['gpt-6.2-sol', 'claude-sonnet-5-5', 'gemini-4-argon', 'gpt-6.2-astra', 'deepseek-v4.1-flash']
export interface StudioRequest {
  id: string
  time: string
  model: string
  keyId: number
  input: number
  output: number
  cache: number
  cost: number
  ms: number
}
function buildHistory() {
  const events: StudioRequest[] = []
  let seed = 417
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let day = 0; day < 90; day++) {
    const date = firstDay(90 - day)
    const count = Math.round((20 + 74 * random() + 35 * Math.sin(day / 6)) * (day % 7 > 4 ? 0.4 : 1))
    for (let i = 0; i < count; i++) {
      const time = new Date(Date.parse(date + 'T00:00:00Z') + Math.floor(random() * dayMs))
        .toISOString()
        .slice(0, 19)
      const input = 200 + Math.floor(random() * 8200),
        output = 48 + Math.floor(random() * 1900),
        cache = Math.floor(random() * 1200)
      events.push({
        id: `demo_${day.toString(16).padStart(2, '0')}${i.toString(16).padStart(4, '0')}`,
        time,
        keyId: [801, 801, 801, 802, 802, 803, 805][Math.floor(random() * 7)],
        model: modelIds[Math.floor(random() ** 1.6 * modelIds.length)],
        input,
        output,
        cache,
        cost: (input * 2 + output * 8 + cache * 0.3) / 1e6,
        ms: Math.round(165 + random() * 1250),
      })
    }
  }
  return events.sort((a, b) => b.time.localeCompare(a.time))
}
export const historyRows = buildHistory()
export function aggregate(rows: readonly StudioRequest[], preset: PrismUsagePreset) {
  const days = preset === '7days' ? 7 : preset === '30days' ? 30 : 1
  const start = firstDay(days),
    dayBins = new Map<string, PrismTrendPoint>(),
    modelBins = new Map<
      string,
      { model: string; requests: number; total_tokens: number; actual_cost: number }
    >()
  const totals = { total_requests: 0, total_tokens: 0, total_actual_cost: 0 }
  for (const row of rows) {
    if (row.time < start) continue
    const date = preset === 'last24Hours' ? row.time.slice(0, 13) + ':00:00' : row.time.slice(0, 10)
    const bin = dayBins.get(date) ?? {
      date,
      requests: 0,
      total_tokens: 0,
      actual_cost: 0,
      input_tokens: 0,
      output_tokens: 0,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
    }
    const model = modelBins.get(row.model) ?? { model: row.model, requests: 0, total_tokens: 0, actual_cost: 0 }
    const tokens = row.input + row.output + row.cache
    bin.requests++
    bin.total_tokens += tokens
    bin.actual_cost += row.cost
    bin.input_tokens! += row.input
    bin.output_tokens! += row.output
    bin.cache_read_tokens! += row.cache
    model.requests++
    model.total_tokens += tokens
    model.actual_cost += row.cost
    dayBins.set(date, bin)
    modelBins.set(row.model, model)
    totals.total_requests++
    totals.total_tokens += tokens
    totals.total_actual_cost += row.cost
  }
  return {
    start: preset === 'last24Hours' ? start + 'T00:00:00' : start,
    end: preset === 'last24Hours' ? sampleDay + 'T23:59:59' : sampleDay,
    trend: [...dayBins.values()].sort((a, b) => a.date.localeCompare(b.date)),
    models: [...modelBins.values()],
    stats: totals,
  }
}
export function calendarTrend(rows: readonly StudioRequest[]) {
  const bins = new Map<string, PrismTrendPoint>()
  for (const row of rows) {
    const date = row.time.slice(0, 10),
      bin = bins.get(date) || { date, requests: 0, total_tokens: 0, actual_cost: 0 }
    bin.requests++
    bin.total_tokens += row.input + row.output + row.cache
    bin.actual_cost += row.cost
    bins.set(date, bin)
  }
  return [...bins.values()]
}
