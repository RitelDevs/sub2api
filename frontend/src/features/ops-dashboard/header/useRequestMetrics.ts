import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpsDashboardOverview, OpsMetricThresholds } from '@/api/admin/ops'
import { formatNumber } from '@/utils/format'
import { upstreamErrorRateColorClass } from '@/utils/opsMetricThresholds'
import { colors, upperLimitColor } from './metricColors'

function percent(rate?: number) {
  return typeof rate === 'number' ? rate * 100 : null
}
function slaColor(value: number | null, minimum?: number | null) {
  if (value == null || minimum == null) return colors.ok
  if (value < minimum) return colors.critical
  return value < minimum + 0.1 ? colors.warning : colors.ok
}

export function useRequestMetrics(props: {
  overview?: OpsDashboardOverview | null
  thresholds?: OpsMetricThresholds | null
}) {
  const { t } = useI18n()
  return computed(() => {
    const { overview, thresholds } = props
    if (!overview) return []
    const sla = overview.request_count_sla > 0 ? percent(overview.sla) : null
    const requests = percent(overview.error_rate)
    const upstream = percent(overview.upstream_error_rate)
    const title = t('admin.ops.requestDetails.title')
    return [
      {
        key: 'requests', label: t('admin.ops.requestsTitle'), help: 'totalRequests', preset: { title },
        rows: [
          [t('admin.ops.requests'), formatNumber(overview.request_count_total)],
          [t('admin.ops.tokens'), formatNumber(overview.token_consumed)],
          [t('admin.ops.avgQps'), overview.qps?.avg?.toFixed(1) ?? '-'],
          [t('admin.ops.avgTps'), overview.tps?.avg?.toFixed(1) ?? '-']
        ]
      },
      {
        key: 'sla', label: t('admin.ops.sla'), help: 'sla', preset: { title, kind: 'error' },
        value: sla, color: slaColor(sla, thresholds?.sla_percent_min),
        rows: [[t('admin.ops.exceptions'), formatNumber((overview.request_count_sla ?? 0) - (overview.success_count ?? 0))]]
      },
      {
        key: 'request', label: t('admin.ops.requestErrors'), help: 'errors',
        value: requests, color: upperLimitColor(requests, thresholds?.request_error_rate_percent_max),
        rows: [
          [t('admin.ops.errorCount'), formatNumber(overview.error_count_sla)],
          [t('admin.ops.businessLimited'), formatNumber(overview.business_limited_count)]
        ]
      },
      {
        key: 'upstream', label: t('admin.ops.upstreamErrors'), help: 'upstreamErrors',
        value: upstream, color: upstreamErrorRateColorClass(upstream, thresholds?.upstream_error_rate_percent_max),
        rows: [
          [t('admin.ops.errorCountExcl429529'), formatNumber(overview.upstream_error_count_excl_429_529)],
          ['429/529', formatNumber((overview.upstream_429_count ?? 0) + (overview.upstream_529_count ?? 0))]
        ]
      },
      {
        key: 'duration', label: t('admin.ops.latencyDuration'), help: 'latency',
        preset: { title: t('admin.ops.latencyDuration'), sort: 'duration_desc' }
      },
      {
        key: 'ttft', label: 'TTFT', help: 'ttft',
        preset: { title: t('admin.ops.ttftLabel'), kind: 'success', sort: 'ttft_desc' }
      }
    ] as const
  })
}
