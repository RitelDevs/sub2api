import type { OpsDashboardOverview } from '@/api/admin/ops'

export function healthScore(overview: OpsDashboardOverview) {
  if (overview.health_score_available === false || overview.health_status === 'unknown') return null
  const score = overview.health_score
  return typeof score === 'number' && Number.isFinite(score) ? score : null
}

interface Finding {
  key: string
  severity: 'critical' | 'warning' | 'info'
  params?: Record<string, string | number>
}

// The diagnostic cutoffs are independent of the configurable metric colours.
export function diagnose(overview: OpsDashboardOverview): Finding[] {
  if ((overview.qps?.current ?? 0) === 0 && (overview.error_rate ?? 0) === 0) {
    return [{ key: 'idle', severity: 'info' }]
  }

  const findings: Finding[] = []
  const system = overview.system_metrics
  if (system?.db_ok === false) findings.push({ key: 'dbDown', severity: 'critical' })
  if (system?.redis_ok === false) findings.push({ key: 'redisDown', severity: 'warning' })

  function usage(resource: 'cpu' | 'memory', percent: number, warning: number) {
    if (percent > warning) {
      const critical = percent > 90
      findings.push({
        key: `${resource}${critical ? 'Critical' : 'High'}`,
        severity: critical ? 'critical' : 'warning',
        params: { usage: percent.toFixed(1) }
      })
    }
  }
  usage('cpu', system?.cpu_usage_percent ?? 0, 80)
  usage('memory', system?.memory_usage_percent ?? 0, 85)

  const ttft = overview.ttft?.p99_ms ?? 0
  if (ttft > 500) findings.push({ key: 'ttftHigh', severity: 'warning', params: { ttft: ttft.toFixed(0) } })

  const upstream = (overview.upstream_error_rate ?? 0) * 100
  if (upstream > 2) findings.push({
    key: upstream > 5 ? 'upstreamCritical' : 'upstreamHigh',
    severity: upstream > 5 ? 'critical' : 'warning', params: { rate: upstream.toFixed(2) }
  })
  const errors = (overview.error_rate ?? 0) * 100
  if (errors > 0.5) findings.push({
    key: errors > 3 ? 'errorHigh' : 'errorElevated',
    severity: errors > 3 ? 'critical' : 'warning', params: { rate: errors.toFixed(2) }
  })
  const sla = (overview.sla ?? 0) * 100
  if (sla < 98) findings.push({
    key: sla < 90 ? 'slaCritical' : 'slaLow',
    severity: sla < 90 ? 'critical' : 'warning', params: { sla: sla.toFixed(2) }
  })
  const score = healthScore(overview)
  if (score != null && score < 90) findings.push({
    key: score < 60 ? 'healthCritical' : 'healthLow',
    severity: score < 60 ? 'critical' : 'warning', params: { score }
  })
  return findings.length ? findings : [{ key: 'healthy', severity: 'info' }]
}
