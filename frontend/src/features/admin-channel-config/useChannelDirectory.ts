import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { listUpstreamChannels, type UpstreamChannel } from '@/api/admin/upstreamChannels'
import { listProfitProviders, type ProfitProvider } from '@/api/admin/profitOperations'
import { listProviders, type MatureProvider } from '@/api/admin/matureProviders'
import { providerBalance } from '@/components/admin/operations/providerBalance'

// Never publish a partial provider list as the full set of links or alerts.
async function allPages<T>(signal: AbortSignal, read: (page: number) => Promise<{ items: T[]; total: number }>, id: (row: T) => number) {
  const rows = new Map<number, T>()
  for (let page = 1; ; page++) {
    signal.throwIfAborted()
    const { items, total } = await read(page)
    const before = rows.size
    for (const item of items) rows.set(id(item), item)
    if (rows.size === total) return [...rows.values()]
    if (rows.size <= before || rows.size > total || !Number.isSafeInteger(total)) throw new Error('Incomplete provider list')
  }
}

export function useChannelDirectory(directory: boolean) {
  const search = ref('')
  const channels = shallowRef<UpstreamChannel[]>([])
  const total = ref<number>(), matches = ref(0), page = ref(1)
  const loading = ref(false), failed = ref(false), syncing = ref(false)
  const providers = shallowRef<ProfitProvider[]>()
  const balances = shallowRef<Map<number, MatureProvider>>()
  let request = 0, countRequest = 0, applied = ''
  let timer: ReturnType<typeof setTimeout>
  let controller: AbortController | undefined
  let disposed = false

  async function load(next = page.value, query = applied): Promise<void> {
    if (disposed) return
    const sequence = ++request
    const count = query ? 0 : ++countRequest
    loading.value = true
    failed.value = false
    applied = query
    try {
      const result = await listUpstreamChannels(query, next)
      if (count === countRequest && !query) total.value = result.total
      if (sequence !== request) return
      if (!result.items.length && next > 1) return load(1, query)
      channels.value = result.items
      matches.value = result.total
      page.value = next
    } catch {
      if (sequence !== request) return
      failed.value = true
      channels.value = []
      matches.value = 0
      if (!query) total.value = undefined
    } finally {
      if (sequence === request) loading.value = false
    }
  }
  function submit() {
    clearTimeout(timer)
    return load(1, search.value.trim())
  }
  watch(search, () => {
    clearTimeout(timer)
    timer = setTimeout(submit, 250)
  })
  async function loadProviders() {
    if (!directory || disposed) return
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    syncing.value = true
    const [links, wallets] = await Promise.allSettled([
      allPages(signal, n => listProfitProviders(n, signal), p => p.provider_id),
      allPages(signal, n => listProviders({ search: '', status: '', page: n, page_size: 20 }, signal), p => p.id),
    ])
    if (signal.aborted) return
    providers.value = links.status === 'fulfilled' ? links.value : undefined
    balances.value = wallets.status === 'fulfilled' ? new Map(wallets.value.map(p => [p.id, p])) : undefined
    syncing.value = false
    return providers.value
  }
  const linked = computed(() => providers.value?.filter(p => p.channel_id))
  const state = (p: ProfitProvider) => providerBalance(balances.value?.get(p.provider_id))
  const alerts = computed(() => balances.value ? linked.value?.filter(p => state(p) === 'low').length : undefined)
  const rows = computed(() => {
    const byChannel = new Map<number, ProfitProvider[]>()
    for (const provider of linked.value ?? []) {
      if (!provider.channel_id) continue
      const links = byChannel.get(provider.channel_id) ?? []
      links.push(provider)
      byChannel.set(provider.channel_id, links)
    }
    return channels.value.map(channel => {
      const links = byChannel.get(channel.id) ?? []
      const states = links.map(state)
      const balance = states.includes('low') ? 'low' : states.includes('unknown') ? 'unknown' : 'normal'
      return { ...channel, providerNames: links.map(p => p.provider_name).join(' · '), balance: links.length ? balance : undefined }
    })
  })
  function refresh() {
    if (disposed) return
    void load()
    if (applied && directory) {
      const sequence = ++countRequest
      void listUpstreamChannels().then(result => {
        if (sequence === countRequest) total.value = result.total
      }).catch(() => { if (sequence === countRequest) total.value = undefined })
    }
    void loadProviders()
  }
  onScopeDispose(() => {
    disposed = true
    clearTimeout(timer)
    request++
    countRequest++
    controller?.abort()
  })
  return { search, rows, total, matches, page, loading, failed, syncing, providers, linked, alerts,
    partial: computed(() => !syncing.value && (!providers.value || !balances.value)),
    refresh, load, submit, loadProviders }
}
