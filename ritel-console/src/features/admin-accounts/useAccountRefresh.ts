import { computed, onScopeDispose, reactive, ref, watch, type Ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { adminAPI } from '@/api/admin'
import { useAuthStore } from '@/stores/auth'
import { createAccountUpstreamModelAutoSync, type UpstreamModelSyncSummary } from '@/utils/accountUpstreamModelAutoSync'
import type { AccountListItem } from '@/types'

export const intervals = [5, 10, 15, 30] as const
export const syncTypes = ['oauth', 'apikey'] as const
type Interval = typeof intervals[number]
const storageKey = 'account-auto-refresh'

function loadSettings() {
  const settings = { enabled: false, seconds: 30 as Interval, sync: { oauth: false, apikey: false } }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}')
    settings.enabled = saved.enabled === true
    settings.seconds = intervals.find(value => value === Number(saved.interval_seconds)) ?? 30
    for (const type of syncTypes) {
      const value = saved[`sync_upstream_models_${type}`]
      settings.sync[type] = typeof value === 'boolean' ? value : saved.sync_upstream_models === true
    }
  } catch { /* Storage is optional. */ }
  return settings
}

export function useAccountRefresh(rows: Ref<AccountListItem[]>, paused: () => boolean,
  poll: (invalidate: boolean) => Promise<void>, cancelPoll: () => void) {
  const auth = useAuthStore()
  const settings = reactive(loadSettings())
  const countdown = ref(settings.enabled ? settings.seconds : 0)
  const summary = ref<UpstreamModelSyncSummary | null>(null)
  const discovery = createAccountUpstreamModelAutoSync({
    sync: (id, signal) => adminAPI.accounts.syncUpstreamModels(id, { apply: true, automatic: true }, { signal })
  })
  let silentUntil = 0
  let disposed = false
  const canRun = () => !disposed && settings.enabled && !document.hidden && !paused()
  const canDiscover = () => canRun() && auth.isAdmin && (settings.sync.oauth || settings.sync.apikey) && Date.now() >= silentUntil

  async function discover() {
    if (!canDiscover()) return
    const candidates = rows.value.filter(row => settings.sync[row.type === 'apikey' ? 'apikey' : 'oauth'])
    const result = await discovery.run(candidates, canDiscover)
    if (!result || !canDiscover()) return
    summary.value = result
    if (result.changed) await poll(true)
  }

  const clock = useIntervalFn(() => {
    if (!canRun()) return
    if (Date.now() < silentUntil) {
      countdown.value = Math.ceil((silentUntil - Date.now()) / 1000)
      return
    }
    // Discovery owns its own per-account cooldown, independent of the list cadence.
    void discover()
    if (countdown.value > 0) countdown.value--
    else {
      countdown.value = settings.seconds
      void poll(false)
    }
  }, 1000, { immediate: settings.enabled })

  function cancel() {
    discovery.cancel()
    cancelPoll()
  }
  function silence() {
    cancel()
    silentUntil = Date.now() + 15_000
    countdown.value = settings.seconds
  }
  watch(() => settings.enabled, enabled => {
    if (enabled) clock.resume()
    else { cancel(); clock.pause() }
  }, { flush: 'sync' })
  watch([() => settings.enabled, () => settings.seconds], () => {
    countdown.value = settings.enabled ? settings.seconds : 0
  })
  watch(settings.sync, () => { discovery.cancel(); summary.value = null }, { flush: 'sync' })
  watch(settings, () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        enabled: settings.enabled, interval_seconds: settings.seconds,
        sync_upstream_models_oauth: settings.sync.oauth, sync_upstream_models_apikey: settings.sync.apikey
      }))
    } catch { /* Keep the choices in memory. */ }
  })
  onScopeDispose(() => { disposed = true; cancel() })
  const display = computed(() => ({ ...settings, countdown: countdown.value, summary: summary.value }))
  return { display, settings, cancel, silence, cancelDiscovery: () => discovery.cancel() }
}
export type RefreshDisplay = ReturnType<typeof useAccountRefresh>['display']['value']
