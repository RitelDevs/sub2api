import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAdminSummary, listTickets, type SupportTicket } from '@/api/supportTickets'
import type DataTable from '@/components/common/DataTable.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useListSearch } from '@/composables/useListSearch'
import { supportTicketErrorMessage } from '@/features/support-tickets/supportTickets'
import { useSupportTicketStore } from '@/stores/supportTickets'
import { useDeskReturn, restorePosition, type DeskFilters } from './deskReturn'

const pageSize = 50
export function useDeskQueue() {
  const { t } = useI18n()
  const store = useSupportTicketStore()
  const { owner, remember, take } = useDeskReturn()
  let point = take()
  const table = ref<InstanceType<typeof DataTable>>()
  const status = ref<DeskFilters['status']>(point?.filters.status ?? 'open')
  const sort = ref<DeskFilters['sort']>(point?.filters.sort ?? '')
  const category = ref(point?.filters.category ?? '')
  const categories = ref<string[]>([])
  const summaryFailed = ref(false)
  const denied = ref(false)
  const { search, appliedSearch, applySearch, onSearch } = useListSearch(reload)
  search.value = point?.filters.keyword ?? ''
  let applied = point?.filters
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const list = useInfiniteList<SupportTicket>({
    keyOf: row => row.id,
    pageSize,
    fetchPage(page) {
      const filters = applied!
      return listTickets({ status: filters.status, category: filters.category || undefined,
        sort: filters.sort || undefined, keyword: filters.keyword || undefined, page, page_size: pageSize })
    },
    onLoaded(rows) {
      const saved = point
      point = undefined
      if (!saved) return
      const current = revision
      restorePosition(saved, rows, index => table.value?.virtualizer.scrollToIndex(index, { align: 'center' }), () => current === revision)
    },
  })
  watch(list.error, cause => {
    if ((cause as { status?: number })?.status !== 403) return
    // Even a denied append invalidates earlier results. Retry from a clean list.
    denied.value = true
    list.clear()
  })
  const error = computed(() => {
    const cause = list.error.value
    if (!owner.value || denied.value) return t('supportTickets.desk.denied')
    if (!cause) return ''
    return (cause as { reason?: string }).reason ? supportTicketErrorMessage(cause, t, 'supportTickets.loadFailed') : t('supportTickets.loadFailed')
  })
  // Category suggestions are optional. Their failure must not replace usable results.
  async function summary(current = revision) {
    try {
      const result = await getAdminSummary()
      if (current !== revision) return
      categories.value = result.categories
      store.setAdminPending(result.pending_count)
      summaryFailed.value = false
    } catch {
      if (current === revision) summaryFailed.value = true
    }
  }
  function retry() {
    if (denied.value) applySearch()
    else void list.retry()
  }
  function reload() {
    clearTimeout(timer)
    revision++
    denied.value = false
    if (!owner.value) return
    applied = { status: status.value, sort: sort.value, category: category.value, keyword: appliedSearch.value }
    void summary()
    if (point && point.page > 1) {
      // Revalidate the previously loaded window, with the same server query on every page.
      list.replaceLoaded({ items: [] }, point.page)
      void list.refresh()
    } else void list.reset()
  }
  function submit() {
    point = undefined
    applySearch()
  }
  function reset(view: DeskFilters['status'] = 'open') {
    search.value = category.value = sort.value = ''
    status.value = view
    submit()
  }
  function onInput(event: Event) {
    if ((event as InputEvent).isComposing) return
    clearTimeout(timer)
    point = undefined
    const value = search.value
    timer = setTimeout(() => onSearch(value), 300)
  }
  watch([status, category, sort], () => {
    if (status.value !== applied?.status || category.value !== applied.category || sort.value !== applied.sort) submit()
  })
  watch(owner, () => {
    list.clear()
    categories.value = []
    summaryFailed.value = false
    applied = undefined
    reset()
  }, { flush: 'sync' })
  onMounted(applySearch)
  onBeforeUnmount(() => {
    clearTimeout(timer)
    revision++
    if (applied) remember(applied, list.items.value, list.page.value)
  })
  return { table, status, sort, category, categories, search, onInput, submit, reset, retry, list, error, summaryFailed, summary, owner }
}
