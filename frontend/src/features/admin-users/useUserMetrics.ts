import { onScopeDispose, ref, shallowReactive, watch, type Ref } from 'vue'
import { adminAPI } from '@/api/admin'
import type { BatchUserUsageStats } from '@/api/admin/dashboard'
import type { AdminUser, UserAttributeDefinition } from '@/types'

// The list can grow beyond a single batch. Append only the new IDs. A replaced
// window or changed definition set invalidates even requests without signal support.
function useBatch<T>(fetch: (ids: number[]) => Promise<Record<number, T>>) {
  const values = shallowReactive(new Map<number, T | undefined>())
  const failed = ref(new Set<number>())
  let revision = 0
  function reset() {
    revision++
    values.clear()
    failed.value.clear()
  }
  onScopeDispose(reset)
  async function load(ids: number[]) {
    const current = revision
    for (let i = 0; i < ids.length; i += 50) {
      if (current !== revision) return
      const chunk = ids.slice(i, i + 50)
      try {
        const data = await fetch(chunk)
        if (current !== revision) return
        for (const id of chunk) values.set(id, data[id])
      } catch {
        if (current === revision) chunk.forEach(id => failed.value.add(id))
      }
    }
  }
  function retry() {
    const ids = Array.from(failed.value)
    failed.value.clear()
    void load(ids)
  }
  return { values, failed, retry, load, reset }
}

export function formatAttribute(def: UserAttributeDefinition, raw?: string) {
  if (!raw) return '-'
  const label = (value: string) => def.options?.find(option => option.value === value)?.label || value
  if (def.type === 'select') return label(raw)
  if (def.type === 'multi_select') {
    try {
      const values = JSON.parse(raw)
      if (Array.isArray(values)) return values.map(label).join(', ')
    } catch { /* Preserve values saved before the definition changed. */ }
  }
  return raw
}

export function useUserMetrics(users: Ref<AdminUser[]>, definitions: Ref<UserAttributeDefinition[]>, liveEnabled: () => boolean) {
  const usage = useBatch<BatchUserUsageStats>(async ids => (await adminAPI.dashboard.getBatchUsersUsage(ids)).stats)
  const attributes = useBatch<Record<number, string>>(async ids => (await adminAPI.userAttributes.getBatchUserAttributes(ids)).attributes)
  const now = ref(Date.now())
  let poll: AbortController | undefined
  function stopPoll() {
    poll?.abort()
    poll = undefined
  }
  async function refreshLive() {
    now.value = Date.now()
    if (document.hidden || !liveEnabled() || poll || !users.value.length) return
    const controller = new AbortController()
    poll = controller
    const rows = users.value.slice()
    try {
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500)
        const { snapshots } = await adminAPI.users.getLiveUsage(chunk.map(row => row.id), controller.signal)
        if (controller.signal.aborted) return
        for (const row of chunk) {
          const sample = snapshots[row.id]
          if (!sample) continue
          row.live_usage = sample
          row.current_concurrency = sample.concurrency.value ?? 0
          row.concurrency_available = sample.concurrency.value != null
          row.current_rpm = sample.rpm.value
        }
      }
    } catch { /* Keep dated samples. They expire independently of the next success. */ }
    finally { if (poll === controller) poll = undefined }
  }
  const timer = setInterval(refreshLive, 5000)
  onScopeDispose(() => { clearInterval(timer); stopPoll() })
  watch(liveEnabled, enabled => { if (enabled) void refreshLive(); else stopPoll() })
  function concurrency(user: AdminUser) {
    if (!user.live_usage) return user.concurrency_available === false ? null : user.current_concurrency ?? null
    const sample = user.live_usage.concurrency
    return sample.sampled_at && now.value - Date.parse(sample.sampled_at) < 60_000 ? sample.value : null
  }
  watch(definitions, defs => {
    attributes.reset()
    if (defs.length) void attributes.load(users.value.map(row => row.id))
  }, { flush: 'sync' })
  function reset() {
    stopPoll()
    attributes.reset()
    usage.reset()
  }
  function loaded(rows: AdminUser[], operation: 'append' | 'refresh' | 'reset') {
    if (operation !== 'append') reset()
    const ids = rows.map(row => row.id)
    void usage.load(ids)
    if (definitions.value.length) void attributes.load(ids)
    void refreshLive()
  }
  return { usage, attributes, now, concurrency, reset, loaded }
}
