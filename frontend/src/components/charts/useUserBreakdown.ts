import { computed, onUnmounted, ref, watch } from 'vue'
import { getUserBreakdown } from '@/api/admin/dashboard'
import type { UserBreakdownItem } from '@/types'

type Query = Parameters<typeof getUserBreakdown>[0]

/** 展开一行看是哪些用户在用。范围一变就收起，迟到的结果不会落到别的行上。 */
export function useUserBreakdown(
  scope: () => { startDate?: string; endDate?: string; filters?: Record<string, any>; enabled: boolean; source?: string },
  queryFor: (key: string | number) => Partial<Query>,
) {
  const expandedKey = ref<string | number | null>(null)
  const breakdownItems = ref<UserBreakdownItem[]>([])
  const breakdownLoading = ref(false)
  const context = computed(() => JSON.stringify(scope()))
  let generation = 0

  function resetBreakdown() {
    generation++
    expandedKey.value = null
    breakdownItems.value = []
    breakdownLoading.value = false
  }
  watch(context, resetBreakdown, { flush: 'sync' })
  onUnmounted(resetBreakdown)

  async function toggleBreakdown(key: string | number) {
    if (expandedKey.value === key) return resetBreakdown()
    const { enabled, filters, startDate, endDate } = scope()
    if (!enabled) return
    const current = ++generation
    const isCurrent = () => current === generation
    expandedKey.value = key
    breakdownLoading.value = true
    breakdownItems.value = []
    try {
      const result = await getUserBreakdown({ ...filters, start_date: startDate, end_date: endDate, ...queryFor(key) } as Query)
      if (isCurrent()) breakdownItems.value = result.users || []
    } catch {
      if (isCurrent()) breakdownItems.value = []
    } finally {
      if (isCurrent()) breakdownLoading.value = false
    }
  }
  return { expandedKey, breakdownItems, breakdownLoading, resetBreakdown, toggleBreakdown }
}
