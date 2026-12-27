import { computed, shallowRef, watch, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

type Row = { id: number; name: string }
export type StatsKind = 'group' | 'proxy'
export type StatsTarget = Row & { kind: StatsKind; key: number }

export function useRowStats(kind: StatsKind, rows: Ref<readonly Row[]>) {
  const auth = useAuthStore()
  const canViewStats = computed(() => auth.isAdmin && !!auth.sessionIdentity && !!auth.user?.id &&
    (kind !== 'group' || !auth.isSimpleMode))
  const statsTarget = shallowRef<StatsTarget>()
  let sequence = 0
  function closeStats() { statsTarget.value = undefined }
  function openStats(row: Row) {
    if (!canViewStats.value || !rows.value.includes(row) || statsTarget.value?.id === row.id) return
    // Snapshot just the display identity, never proxy credentials or the whole table record.
    statsTarget.value = { kind, id: row.id, name: row.name, key: ++sequence }
  }
  // Catch even A → B → A in the same tick. Token rotations keep the same session identity.
  watch([() => auth.sessionIdentity, () => auth.user?.id, canViewStats], closeStats, { flush: 'sync' })
  watch(rows, (next, previous) => {
    const target = statsTarget.value
    if (!target) return
    const row = previous.find(item => item.id === target.id)
    if (!row || !next.includes(row)) closeStats()
  }, { flush: 'sync' })
  return { canViewStats, statsTarget, openStats, closeStats }
}
