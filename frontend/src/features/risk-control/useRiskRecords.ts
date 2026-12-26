import { computed, onMounted, reactive, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { ContentModerationLog, ListContentModerationLogsParams } from '@/api/admin/riskControl'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const pageSize = 50
const emptyFilters = () => ({ result: '', group_id: 0, endpoint: '', search: '', from: '', to: '' })

function toUTC(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

export function useRiskRecords() {
  const { t } = useI18n()
  const app = useAppStore()
  const filters = reactive(emptyFilters())
  const extraCount = computed(() => [filters.group_id, filters.endpoint, filters.from, filters.to].filter(Boolean).length)
  const applied = shallowRef<ListContentModerationLogsParams>({})
  const canClear = computed(() => Boolean(extraCount.value || filters.result || filters.search || applied.value.search))
  const list = useInfiniteList<ContentModerationLog>({
    keyOf: row => row.id, pageSize,
    fetchPage: page => adminAPI.riskControl.listLogs({ ...applied.value, page, page_size: pageSize }),
  })

  async function reload() {
    const query = {
      search: filters.search.trim() || undefined, result: filters.result || undefined,
      group_id: filters.group_id || undefined, endpoint: filters.endpoint || undefined,
      from: toUTC(filters.from), to: toUTC(filters.to),
    }
    applied.value = query
    await list.reset()
    if (applied.value === query && list.error.value) app.showError(extractApiErrorMessage(list.error.value, t('admin.riskControl.logsFailed')))
  }

  function clearFilters() {
    Object.assign(filters, emptyFilters())
    return reload()
  }

  onMounted(reload)
  return { filters, extraCount, canClear, list, reload, clearFilters }
}
