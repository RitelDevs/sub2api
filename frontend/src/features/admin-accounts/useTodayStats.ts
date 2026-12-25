import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { AccountListItem, WindowStats } from '@/types'

export function useTodayStats(rows: Ref<AccountListItem[]>, blocked: Ref<boolean>) {
  const { t } = useI18n()
  const stats = ref<Record<string, WindowStats>>({})
  const error = ref<string | null>(null)
  const loading = ref(false)
  let active: AbortController | undefined
  let disposed = false

  function cancel() {
    active?.abort()
    active = undefined
    loading.value = false
  }

  async function refresh() {
    if (disposed || active || !rows.value.length) return
    const ids = rows.value.map(row => row.id)
    const controller = new AbortController()
    const { signal } = controller
    active = controller
    loading.value = true
    error.value = null
    try {
      const next: Record<string, WindowStats> = {}
      for (let offset = 0; offset < ids.length; offset += 100) {
        const result = await adminAPI.accounts.getBatchTodayStats(ids.slice(offset, offset + 100), { signal })
        if (signal.aborted) return
        Object.assign(next, result.stats)
      }
      for (const id of ids) {
        if (next[id]) continue
        error.value = t('admin.accounts.statsRead.missing')
        if (stats.value[id]) next[id] = stats.value[id]
      }
      stats.value = next
    } catch (cause) {
      if (signal.aborted) return
      error.value = t('admin.accounts.statsRead.failed')
      console.error('Failed to load account today stats:', cause)
    } finally {
      if (active === controller) { active = undefined; loading.value = false }
    }
  }
  // A compact billing read can change membership without reloading the list.
  // Reordering the same IDs must leave an in-flight stats request intact.
  const membership = computed(() => rows.value.map(row => row.id).sort((a, b) => a - b).join(','))
  watch(membership, () => {
    cancel()
    error.value = null
    const visible = new Set(rows.value.map(row => String(row.id)))
    stats.value = Object.fromEntries(Object.entries(stats.value).filter(([id]) => visible.has(id)))
    if (!blocked.value) void refresh()
  }, { flush: 'sync' })
  onScopeDispose(() => { disposed = true; cancel() })
  return { stats, error, loading, refresh, cancel }
}
