import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Channel } from '@/api/admin/channels'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const pageSize = 50
export function useChannelList() {
  const { t } = useI18n()
  const app = useAppStore()
  const status = ref('')
  const search = ref('')
  const selected = ref<(string | number)[]>([])
  const ids = computed(() => [...new Set(selected.value.map(Number).filter(Number.isSafeInteger))])
  const changing = ref(new Set<number>())
  let sortBy = 'created_at'
  let sortOrder: 'asc' | 'desc' = 'desc'
  let appliedSearch = ''
  let disposed = false
  onScopeDispose(() => { disposed = true })

  const list = useInfiniteList<Channel>({
    keyOf: row => row.id, pageSize,
    async fetchPage(page, signal) {
      try {
        return await adminAPI.channels.list(page, pageSize, {
          status: status.value || undefined, search: appliedSearch || undefined,
          sort_by: sortBy, sort_order: sortOrder,
        }, { signal })
      } catch (error) {
        if (!signal.aborted) app.showError(t('admin.channels.loadError'))
        throw error
      }
    },
  })

  function reload() {
    appliedSearch = search.value
    return list.reset()
  }
  function sort(key: string, order: 'asc' | 'desc') {
    sortBy = key
    sortOrder = order
    void reload()
  }
  watch([search, status], ([, filter], [, previous], onCleanup) => {
    selected.value = []
    if (filter !== previous) return void reload()
    const timer = setTimeout(() => {
      if (appliedSearch !== search.value) void reload()
    }, 300)
    onCleanup(() => clearTimeout(timer))
  })

  function selectPage() {
    selected.value = [...new Set([...ids.value, ...list.items.value.map(row => row.id)])]
  }
  function updated(successes: number[]) {
    const done = new Set(successes)
    selected.value = ids.value.filter(id => !done.has(id))
    void reload()
  }
  async function toggle(row: Channel) {
    if (changing.value.has(row.id)) return
    changing.value.add(row.id)
    const next = row.status === 'active' ? 'disabled' : 'active'
    const version = row.updated_at
    const currentIndex = () => disposed || row.updated_at !== version ? -1 : list.items.value.indexOf(row)
    try {
      const saved = await adminAPI.channels.update(row.id, { status: next })
      const index = currentIndex()
      if (index < 0) return
      // The next editor must receive the prices and version from the same snapshot.
      if (!saved?.updated_at || saved.id !== row.id || (status.value && status.value !== saved.status)) await reload()
      else list.items.value[index] = saved
    } catch (error) {
      if (currentIndex() >= 0) app.showError(extractApiErrorMessage(error, t('admin.channels.updateError')))
    } finally {
      changing.value.delete(row.id)
    }
  }
  return { list, search, status, selected, ids, changing, reload, sort, selectPage, updated, toggle }
}
