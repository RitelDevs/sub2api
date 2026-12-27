import type { MonitorCoverage, MonitorMatrixRow } from '@/api/channelMonitorV2'
import { meetsMonitorSampleMinimum } from './monitorCards'
import type { UserStatusItem } from './UserStatusList.vue'

// Use the latest judged five-minute bucket. Match V3's 15-minute freshness
// window, never the range score (which also includes cache performance).
export function recentModelState(row: MonitorMatrixRow, coverage: MonitorCoverage, now: number): UserStatusItem['state'] {
  const through = Date.parse(coverage.data_through)
  const freshAfter = now - 15 * 60_000
  if (!Number.isFinite(through) || through < freshAfter) return 'unknown'
  for (let i = row.buckets.length - 1; i >= 0; i--) {
    const bucket = row.buckets[i]
    const start = Date.parse(bucket.bucket_start)
    if (!Number.isFinite(start) || start >= through || start > now) continue
    if (start + coverage.bucket_seconds * 1000 < freshAfter) break
    if (!meetsMonitorSampleMinimum(bucket) || bucket.health.error_rate === 'unknown') continue
    if (bucket.metrics.error_rate === 1) return 'down'
    if (bucket.health.error_rate !== 'healthy') return 'degraded'
    if (bucket.health.ttft === 'critical' || bucket.health.ttft === 'warning') return 'slow'
    return 'operational'
  }
  return 'unknown'
}
