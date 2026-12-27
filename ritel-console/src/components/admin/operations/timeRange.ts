export const presets = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'last24h', 'last48h', 'thisMonth', 'lastMonth'] as const
export type TimePreset = typeof presets[number]

// Calendar periods start at local midnight. Rolling windows count elapsed hours across DST changes.
export function timeRange(preset: TimePreset) {
  let end = new Date()
  let start = new Date(end)
  start.setHours(0, 0, 0, 0)
  switch (preset) {
    case 'yesterday':
      end = new Date(start)
      start.setDate(start.getDate() - 1)
      break
    case 'thisWeek':
    case 'lastWeek':
      start.setDate(start.getDate() - (start.getDay() + 6) % 7)
      if (preset === 'lastWeek') {
        end = new Date(start)
        start.setDate(start.getDate() - 7)
      }
      break
    case 'last24h':
    case 'last48h':
      start = new Date(end.getTime() - (preset === 'last24h' ? 24 : 48) * 3_600_000)
      break
    case 'thisMonth':
    case 'lastMonth':
      start.setDate(1)
      if (preset === 'lastMonth') {
        end = new Date(start)
        start.setMonth(start.getMonth() - 1)
      }
      break
  }
  return { start, end }
}
