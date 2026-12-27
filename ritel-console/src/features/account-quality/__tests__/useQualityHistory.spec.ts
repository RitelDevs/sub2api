import { effectScope, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QualityOperation } from '@/api/admin/accountQuality'
import scheduledTests from '@/api/admin/scheduledTests'
import type { ScheduledTestPlan, ScheduledTestResult } from '@/types'
import { useQualityHistory } from '../useQualityHistory'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/stores/accountQuality', () => ({ useAccountQualityStore: () => ({ plans: [], groups: [] }) }))
vi.mock('@/api/admin/scheduledTests', () => ({ default: { listResults: vi.fn(), getResult: vi.fn() } }))

const plan: ScheduledTestPlan = {
  id: 5,
  account_id: 3,
  enabled: true,
  model_id: 'model',
  cron_expression: '*/30 * * * *',
  max_results: 100,
  last_run_at: null,
  next_run_at: null,
  auto_recover: false,
  created_at: '',
  updated_at: ''
}
const operation: QualityOperation = {
  id: 11,
  plan_id: 5,
  account_id: 3,
  account_name: 'Account 3',
  result_ids: [11, 10],
  passed_count: 2,
  total_count: 2,
  response_text: '',
  status: 'success',
  error_message: '',
  latency_ms: 15,
  started_at: '',
  finished_at: '',
  created_at: ''
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((finish) => {
    resolve = finish
  })
  return { promise, resolve }
}

describe('quality history queries', () => {
  let scope: ReturnType<typeof effectScope>
  beforeEach(() => {
    vi.resetAllMocks()
    scope = effectScope()
  })
  afterEach(() => scope.stop())

  function openDrawer() {
    return scope.run(() => useQualityHistory(ref([operation]), ref(0)))!
  }

  it('does not start loading answers for a closed history request', async () => {
    const list = deferred<ScheduledTestResult[]>()
    vi.mocked(scheduledTests.listResults).mockReturnValueOnce(list.promise)
    const drawer = openDrawer()
    const pending = drawer.openHistory(plan)
    expect(scheduledTests.listResults).toHaveBeenCalledWith(5, 100, false)
    drawer.closeDetails()
    list.resolve([operation])
    await pending
    expect(scheduledTests.getResult).not.toHaveBeenCalled()
    expect(drawer.results.value).toEqual([])
    expect(drawer.detailsLoading.value).toBe(false)
  })

  it('ignores superseded answers and caches only the currently reviewed round', async () => {
    const first = deferred<ScheduledTestResult>()
    vi.mocked(scheduledTests.getResult)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ ...operation, id: 10, response_text: 'second' })
      .mockResolvedValueOnce({ ...operation, response_text: 'fresh' })
      .mockResolvedValueOnce({ ...operation, response_text: 'reopened' })
    const drawer = openDrawer()
    const opening = drawer.operationDetails(operation)
    await drawer.selectResult(drawer.results.value[1])
    first.resolve({ ...operation, response_text: 'late' })
    await opening
    expect(drawer.selectedResult.value?.response_text).toBe('second')
    expect(drawer.hasAnswer(11)).toBe(false)
    await drawer.selectResult(drawer.results.value[0])
    expect(drawer.selectedResult.value?.response_text).toBe('fresh')
    await drawer.selectResult(drawer.results.value[1])
    expect(drawer.selectedResult.value?.response_text).toBe('second')
    expect(scheduledTests.getResult).toHaveBeenCalledTimes(3)
    drawer.closeDetails()
    expect(drawer.hasAnswer(10)).toBe(false)
    await drawer.operationDetails(operation)
    expect(drawer.selectedResult.value?.response_text).toBe('reopened')
  })

  it('retries only the failed answer and drops its response on disposal', async () => {
    const retry = deferred<ScheduledTestResult>()
    vi.mocked(scheduledTests.getResult)
      .mockRejectedValueOnce(new Error('answer failed'))
      .mockReturnValueOnce(retry.promise)
    const drawer = openDrawer()
    await drawer.operationDetails(operation)
    expect(drawer.detailsError.value).toBe('answer failed')
    drawer.retryDetails()
    expect(drawer.answerLoading.value).toBe(true)
    expect(drawer.detailsError.value).toBe('')
    expect(vi.mocked(scheduledTests.getResult).mock.calls).toEqual([
      [5, 11],
      [5, 11]
    ])
    expect(scheduledTests.listResults).not.toHaveBeenCalled()
    scope.stop()
    retry.resolve(operation)
    await retry.promise
    expect(drawer.selectedResult.value).toBeNull()
    expect(drawer.hasAnswer(11)).toBe(false)
  })
})
