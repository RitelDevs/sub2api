import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { extractTeamErrorMessage } from '@/utils/teamFormat'

interface ResourceOptions<T> {
  getTeamId: () => number
  empty: () => T
  fetch: (teamId: number) => Promise<T>
  formatError: (error: unknown) => string
}

// These endpoints do not take AbortSignal. Invalidate both successful and failed
// responses, including a previous visit to the same team (A → B → A).
export function useTeamWorkspaceResource<T>(options: ResourceOptions<T>) {
  const data = shallowRef<T>(options.empty())
  const loading = ref(false)
  const error = ref('')
  const loaded = ref(false)
  let revision = 0
  let disposed = false

  async function load() {
    const id = options.getTeamId()
    if (disposed || !id) return
    const request = ++revision
    const current = () => request === revision && id === options.getTeamId()
    loading.value = true
    error.value = ''
    try {
      const next = await options.fetch(id)
      if (!current()) return
      data.value = next
      loaded.value = true
    } catch (cause) {
      if (!current()) return
      data.value = options.empty()
      loaded.value = false
      error.value = options.formatError(cause)
    } finally {
      if (request === revision) loading.value = false
    }
  }

  function reset() {
    revision++
    data.value = options.empty()
    loading.value = loaded.value = false
    error.value = ''
  }
  watch(options.getTeamId, reset, { flush: 'sync' })
  onScopeDispose(() => { disposed = true; reset() })
  return { data, loading, error, loaded, load, reset }
}

interface TeamPage { page: number; page_size: number }
interface PageResult<T> { items: T[]; total: number }

// Each list lives in a keyed panel. An inactive panel keeps its filters and page,
// but only runs its query when opened, refreshed or changed by an action.
export function useTeamPage<T>(
  teamId: () => number,
  active: () => boolean,
  fetch: (id: number, params: TeamPage) => Promise<PageResult<T>>,
  errorKey: string,
  initialSize = 20,
) {
  const { t } = useI18n()
  const page = ref(1)
  const size = ref(initialSize)
  const { data, loading, error, load } = useTeamWorkspaceResource<PageResult<T>>({
    getTeamId: teamId,
    empty: () => ({ items: [], total: 0 }),
    async fetch(id) {
      const result = await fetch(id, { page: page.value, page_size: size.value })
      return { items: Array.isArray(result?.items) ? result.items : [], total: Number(result?.total ?? 0) }
    },
    formatError: cause => extractTeamErrorMessage(cause, t(errorKey)),
  })
  async function refresh() {
    if (!active()) return
    await load()
    // Removing the last item on the last page must not strand the user there.
    const last = Math.max(1, Math.ceil(data.value.total / size.value))
    if (active() && !loading.value && !error.value && page.value > last) {
      page.value = last
      await load()
    }
  }
  const pagination = computed(() => ({ page: page.value, pageSize: size.value, total: data.value.total }))
  function goTo(next = 1) {
    page.value = next
    return refresh()
  }
  function resize(next: number) {
    size.value = next
    return goTo()
  }
  watch(active, visible => { if (visible) void refresh() }, { immediate: true })
  return { data, loading, error, pagination, refresh, goTo, resize }
}
