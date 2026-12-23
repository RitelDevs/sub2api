import { ref, shallowRef, watch } from 'vue'
import type { Account, ClaudeModel } from '@/types'
import { ADMIN_UI_REQUEST_HEADER } from '@/api/adminUIRequest'
import { buildApiUrl } from '@/api/client'
import { consoleAuthHeaders, consoleFetch } from '@/utils/centralAccount'

export interface TestSession {
  accountId: number
  signal: AbortSignal
}

// Reopening even the same account starts a new session. A late lookup, stream or
// finally block from the previous session must never update the current one.
export function useAccountTestSession(
  props: { show: boolean; account: Account | null },
  discover: (accountId: number) => Promise<ClaudeModel[]>
) {
  const session = shallowRef<TestSession | null>(null)
  const running = ref(false)
  const models = shallowRef<ClaudeModel[]>([])
  const loadingModels = ref(false)
  const modelFailure = ref<string | null>(null)
  let controller: AbortController | undefined

  function close() {
    controller?.abort()
    controller = undefined
    session.value = null
    running.value = false
    loadingModels.value = false
    modelFailure.value = null
  }

  async function loadModels() {
    const current = session.value
    if (!current || loadingModels.value) return
    loadingModels.value = true
    modelFailure.value = null
    try {
      const result = await discover(current.accountId)
      if (!current.signal.aborted) models.value = result
    } catch (error) {
      if (current.signal.aborted) return
      // Never render the raw upstream error or discard a manually entered model.
      modelFailure.value = error && typeof error === 'object' && 'reason' in error ? String(error.reason) : ''
    } finally {
      if (!current.signal.aborted) loadingModels.value = false
    }
  }

  watch([() => props.show, () => props.account?.id], ([visible, accountId], _, cleanup) => {
    if (!visible || accountId == null) return
    controller = new AbortController()
    cleanup(close)
    models.value = []
    session.value = { accountId, signal: controller.signal }
    void loadModels()
  }, { immediate: true })

  async function run(task: (current: TestSession) => Promise<void>) {
    const current = session.value
    if (!current || running.value) return
    running.value = true
    try {
      await task(current)
    } finally {
      if (!current.signal.aborted) running.value = false
    }
  }

  return { session, running, models, loadingModels, modelFailure, loadModels, run, close }
}

// Both streams are authenticated JSON POSTs. Their payloads, HTTP error handling
// and terminal events belong to the individual tests.
export function postAccountTest({ accountId, signal }: TestSession, endpoint: 'test' | 'pelican-test', body: object) {
  return consoleFetch(buildApiUrl(`/admin/accounts/${accountId}/${endpoint}`), {
    method: 'POST',
    headers: {
      ...consoleAuthHeaders('POST'),
      'Content-Type': 'application/json',
      [ADMIN_UI_REQUEST_HEADER]: '1'
    },
    body: JSON.stringify(body),
    signal
  })
}
