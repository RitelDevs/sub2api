import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { adminAPI } from '@/api/admin'
import type { AccountListItem, AdminGroup, Proxy as AccountProxy } from '@/types'

export function useAccountCatalogs() {
  let accountViewDisposed = false
  onScopeDispose(() => { accountViewDisposed = true })
  const proxies = ref<AccountProxy[]>([])
  const proxiesLoading = ref(true)
  const proxiesLoadError = ref(false)
  const groups = ref<AdminGroup[]>([])
  const groupsByID = computed(() => new Map(groups.value.map(group => [group.id, group])))
  const accountGroupsForRow = (account: Pick<AccountListItem, 'group_ids'>): AdminGroup[] => {
    const groupIDs = account.group_ids ?? []
    if (groupIDs.length === 0) return []
    return groupIDs.map(id => groupsByID.value.get(id)).filter((group): group is AdminGroup => Boolean(group))
  }

  // Proxy account counts change whenever accounts are created, deleted, imported
  // or rebound, so reload them each time a proxy-picking dialog opens. Only a
  // response newer than the last applied one is used, so a slow older response
  // never overwrites fresher counts, while a failed newer request does not
  // discard an older success; a failed refresh keeps the previous list.
  let proxiesLoadSeq = 0
  let proxiesAppliedSeq = 0
  const fetchProxies = async (): Promise<void> => {
    if (accountViewDisposed) return
    proxiesLoading.value = true
    proxiesLoadError.value = false
    const seq = ++proxiesLoadSeq
    try {
      const list: AccountProxy[] = await adminAPI.proxies.getAllWithCount()
      if (!accountViewDisposed && seq > proxiesAppliedSeq) {
        proxiesAppliedSeq = seq
        proxies.value = list
      }
    } catch (error: unknown) {
      if (!accountViewDisposed && seq === proxiesLoadSeq) proxiesLoadError.value = true
      console.error('Failed to load proxies:', error)
    } finally {
      if (!accountViewDisposed && seq === proxiesLoadSeq) proxiesLoading.value = false
    }
  }
  // Repeated retries share the current request. Opening a new editor always
  // starts a refresh, so a slow retry in the previous one cannot block it.
  let latest: Promise<void> | undefined
  function loadProxies() {
    latest = fetchProxies()
    return latest
  }
  const retryProxyCatalog = () => proxiesLoading.value && latest ? latest : loadProxies()

  onMounted(() => {
    void loadProxies()
    void adminAPI.groups.getAll().then(rows => {
      if (!accountViewDisposed) groups.value = rows
    }).catch(error => console.error('Failed to load groups:', error))
  })

  const formCatalogs = computed(() => ({
    groups: groups.value, proxies: proxies.value,
    proxiesLoading: proxiesLoading.value, proxiesLoadError: proxiesLoadError.value
  }))
  return { formCatalogs, groups, proxies, accountGroupsForRow, loadProxies, retryProxyCatalog }
}
