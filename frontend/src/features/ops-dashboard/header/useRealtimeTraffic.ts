import { computed, ref, watch } from 'vue'
import { opsAPI } from '@/api/admin/ops'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { useAdminSettingsStore } from '@/stores'
import { parseTimeRangeMinutes } from '@/views/admin/ops/utils/opsFormatters'

const windows = [
  { value: '1min', minutes: 1 },
  { value: '5min', minutes: 5 },
  { value: '30min', minutes: 30 },
  { value: '1h', minutes: 60 }
] as const

type RealtimeWindow = typeof windows[number]['value']

export function useRealtimeTraffic(props: {
  platform: string
  groupId: number | null
  timeRange: string
  lastUpdated: Date | null
}) {
  const settings = useAdminSettingsStore()
  const selected = ref<RealtimeWindow>('1min')
  const options = computed(() => {
    const minutes = parseTimeRangeMinutes(props.timeRange)
    return windows.filter(option => option.minutes <= minutes).map(({ value }) => ({ value, label: value }))
  })
  watch(() => props.timeRange, () => { selected.value = '1min' })

  const enabled = computed(() => settings.opsRealtimeMonitoringEnabled)
  const query = computed(() => ({ window: selected.value, platform: props.platform, group: props.groupId }))
  const { data, load, reset, loading, error } = useDashboardRequest(() => {
    const { window, platform, group } = query.value
    return opsAPI.getRealtimeTrafficSummary(window, platform, group)
  })

  // Retain the last sample during a refresh, never across different filters.
  watch([query, enabled, () => props.lastUpdated], ([current, active], [previous]) => {
    if (!active) reset()
    else void load(current !== previous || error.value)
  }, { immediate: true })

  // Only an accepted response may change the global monitoring preference.
  watch(data, response => {
    if (response?.enabled === false) settings.setOpsRealtimeMonitoringEnabledLocal(false)
  })

  const rows = computed(() => {
    const sample = error.value ? null : data.value?.summary
    return (['current', 'peak', 'avg'] as const).map(key => ({
      key,
      label: key === 'avg' ? 'average' : key,
      qps: sample?.qps?.[key]?.toFixed(1) ?? '—',
      tps: sample?.tps?.[key]?.toFixed(1) ?? '—'
    }))
  })
  return { selected, options, enabled, rows, loading, error, retry: () => load(true) }
}
