import { useI18n } from 'vue-i18n'

const components = new Set(['error_rate', 'ttft', 'storage', 'compute', 'jobs'])
const reasons = new Set([
  'error_rate_within_legacy_threshold', 'request_or_upstream_error_rate_above_1_percent',
  'insufficient_evidence_no_requests', 'ttft_within_legacy_threshold', 'ttft_p99_above_1000ms_legacy_threshold',
  'insufficient_evidence_ttft', 'provisional_percentile_evidence', 'storage_healthy', 'database_unhealthy',
  'redis_unhealthy', 'insufficient_evidence_storage_missing_or_stale', 'compute_within_legacy_threshold',
  'cpu_above_80_or_memory_above_85_percent', 'insufficient_evidence_compute_missing_or_stale',
  'enabled_jobs_healthy', 'background_jobs_failed_or_late', 'insufficient_evidence_job_health',
  'schedule_unavailable', 'disabled_by_configuration', 'invalid_schedule', 'no_completion_observed',
  'completion_in_future', 'last_execution_failed', 'within_completion_deadline', 'completion_deadline_exceeded'
])

export function useHealthLabels() {
  const { t } = useI18n()
  const unknown = 'admin.ops.healthReasons.other_unassessed'
  function componentLabel(component: string) {
    return t(components.has(component) ? `admin.ops.healthComponents.${component}` : unknown)
  }
  function reasonLabel(reason: string) {
    return reason.split(';').map(part => {
      const [code, method] = part.split(':', 2)
      return reasons.has(code) ? t(`admin.ops.healthReasons.${code}`, { method: method || '--' }) : t(unknown)
    }).join('; ')
  }
  return { componentLabel, reasonLabel }
}
