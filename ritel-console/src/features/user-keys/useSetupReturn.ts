import { onScopeDispose } from 'vue'
import { useRouter, type RouteLocationNormalized, type Router } from 'vue-router'
import { readSetupId } from '@/data/connectHub'
import type { SetupSelection } from './setupNavigation'

interface CheckedSetup {
  owner: number
  session: string
  keyId: number
  primary: number
  choice: SetupSelection
}

// Distinguish Back to the original entry from a new explicit setup link. Keep
// neither URLs nor history payloads. Memory history has no numeric position.
function currentEntry(router: Router) {
  const { state } = router.options.history
  return typeof state.position === 'number' ? state.position : new WeakSet([state])
}
type Entry = ReturnType<typeof currentEntry>
interface Arrival {
  origin: Entry
  // A second Back via records must still require a pick if the first return failed validation.
  checked?: CheckedSetup
}
const arrivals = new WeakMap<RouteLocationNormalized, Arrival>()

// Only this short-lived listener survives unmount. It holds no component, key row or receipt.
function followRecords(router: Router, { origin, checked }: Arrival) {
  const stop = router.afterEach((to, _, failure) => {
    if (failure || to.path === '/usage') return
    stop()
    const { state } = router.options.history
    const back = typeof origin === 'number' ? state.position === origin : origin.has(state)
    if (to.path === '/connect' && (back || to.fullPath === '/connect')) arrivals.set(to, { origin, checked })
  })
}

export function useSetupReturn(read: () => CheckedSetup | undefined) {
  const router = useRouter()
  const arrival = () => arrivals.get(router.currentRoute.value)
  let origin = arrival()?.origin ?? currentEntry(router)
  onScopeDispose(router.afterEach((to, from, failure) => {
    if (failure) return
    if (to.path === '/connect') origin = currentEntry(router)
    if (from.path !== '/connect' || to.path !== '/usage' || to.query.view !== 'records') return
    const checked = read()
    if (checked && readSetupId(to.query.api_key_id) === checked.keyId) followRecords(router, { origin, checked })
    else if (arrivals.has(from)) followRecords(router, { origin })
  }))
  return arrival
}
