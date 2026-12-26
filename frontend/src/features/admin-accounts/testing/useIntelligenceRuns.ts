import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { consumeAccountTestStream } from '@/utils/accountTestStream'
import { consoleOwnedStorageKey } from '@/utils/centralAccount'
import { isTextAnswerKind, stateProbeVerdict, type IntelligenceQuestion, type StateProbeVerdict } from '@/utils/intelligenceTest'
import { extractPelicanHtml } from '@/utils/pelicanHtml'
import type { PelicanQuestion, PelicanTestConfig, ScheduledTestResult } from '@/types'
import { postAccountTest, type TestSession } from './useAccountTestSession'

export interface TestRun {
  id: string
  status: 'running' | 'success' | 'error'
  output: string
  html: string
  error: string
  questionKind?: PelicanTestConfig['question_kind']
  verdict?: StateProbeVerdict
  source?: 'manual' | 'scheduled'
  startedAt?: string
  finishedAt?: string
  durationMs?: number
  modelId?: string
  reasoningEffort?: string
}

export interface TestRecord {
  id: string
  createdAt: string
  questionKind?: IntelligenceQuestion
  prompt: string
  actualPrompt?: string
  pelicanQuestion?: PelicanQuestion
  modelId: string
  reasoningEffort: string
  runs: TestRun[]
}

type ManualRound = Omit<TestRecord, 'id' | 'createdAt' | 'runs'> & {
  questionKind: IntelligenceQuestion
  actualPrompt: string
}

export function scheduledRun(result: ScheduledTestResult): TestRun {
  const config = result.pelican_config
  return {
    id: `scheduled-${result.id}`,
    questionKind: config?.question_kind || 'pelican',
    verdict: stateProbeVerdict(result) ?? undefined,
    status: result.status === 'success' ? 'success' : 'error',
    output: result.response_text,
    html: isTextAnswerKind(config?.question_kind) ? '' : extractPelicanHtml(result.response_text),
    error: result.error_message,
    source: 'scheduled',
    startedAt: result.started_at,
    finishedAt: result.finished_at,
    durationMs: result.latency_ms,
    modelId: config?.model_id,
    reasoningEffort: config?.reasoning_effort
  }
}

export function downloadRun(run: TestRun) {
  const text = isTextAnswerKind(run.questionKind)
  const content = text ? run.output : run.html || extractPelicanHtml(run.output)
  if (!content) return
  const url = URL.createObjectURL(new Blob([content], { type: text ? 'text/plain;charset=utf-8' : 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `intelligence-test-${new Date().toISOString().replace(/[:.]/g, '-')}.${text ? 'txt' : 'html'}`
  link.click()
  URL.revokeObjectURL(url)
}

const storageKey = (accountId: number) => consoleOwnedStorageKey(`sub2api-pelican-test:${accountId}`)

export function useIntelligenceRuns() {
  const { t } = useI18n()
  const runs = ref<TestRun[]>([])
  const records = ref<TestRecord[]>([])
  const hasDownloadable = computed(() => runs.value.some(run => Boolean(run.output)))

  function readRecords(accountId: number) {
    runs.value = []
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey(accountId)) || '[]')
      records.value = Array.isArray(parsed) ? parsed : []
    } catch {
      records.value = []
    }
  }

  async function consumeRun(current: TestSession, run: TestRun, round: ManualRound) {
    const response = await postAccountTest(current, 'pelican-test', {
      model_id: round.modelId,
      prompt: round.actualPrompt,
      prompt_mode: round.pelicanQuestion ? 'random' : 'custom',
      pelican_question: round.pelicanQuestion,
      mode: 'default',
      ...(round.reasoningEffort ? { reasoning_effort: round.reasoningEffort } : {})
    })
    if (!response.ok) {
      if (round.pelicanQuestion && response.status === 400) {
        const error = await response.json().catch(() => null)
        if (error?.reason === 'PELICAN_QUESTION_STALE') throw new Error(t('pelicanTests.bank.staleRound'))
      }
      throw new Error(`HTTP ${response.status}`)
    }
    if (!response.body) throw new Error(t('admin.accounts.pelicanTest.noResponseBody'))

    // The shared decoder ignores malformed lines and callback exceptions. Stop
    // just this sample on an explicit failure, without canceling its siblings.
    const reader = new AbortController()
    const cancel = () => reader.abort()
    current.signal.addEventListener('abort', cancel, { once: true })
    if (current.signal.aborted) cancel()
    let completed = false
    let failure = ''
    try {
      await consumeAccountTestStream(response, reader.signal, event => {
        if (reader.signal.aborted) return
        if (event.type === 'content' && typeof event.text === 'string') run.output += event.text
        if (event.type === 'test_complete' && event.success) completed = true
        if (event.type === 'error' || (event.type === 'test_complete' && !event.success)) {
          failure = typeof event.error === 'string' && event.error ? event.error : t('admin.accounts.pelicanTest.failed')
          cancel()
        }
      })
    } catch (error) {
      if (!failure) throw error
    } finally {
      current.signal.removeEventListener('abort', cancel)
    }
    if (failure) throw new Error(failure)
    if (!completed || !run.output.trim()) throw new Error(t('admin.accounts.pelicanTest.emptyResponse'))
    if (!isTextAnswerKind(round.questionKind)) {
      run.html = extractPelicanHtml(run.output)
      if (!run.html) throw new Error(t('admin.accounts.pelicanTest.invalidHtml'))
    }
    run.status = 'success'
  }

  async function startOne(current: TestSession, run: TestRun, round: ManualRound) {
    const started = performance.now()
    run.startedAt = new Date().toISOString()
    try {
      await consumeRun(current, run, round)
    } catch (error) {
      if (current.signal.aborted) return
      run.status = 'error'
      run.error = error instanceof Error ? error.message : t('admin.accounts.pelicanTest.failed')
    } finally {
      run.durationMs = Math.max(0, Math.round(performance.now() - started))
      run.finishedAt = new Date().toISOString()
    }
  }

  async function runRound(current: TestSession, round: ManualRound, count: number) {
    const key = storageKey(current.accountId)
    runs.value = Array.from({ length: count }, (_, index) => ({
      id: `${Date.now()}-${index}`,
      questionKind: round.questionKind,
      status: 'running', output: '', html: '', error: '', source: 'manual',
      modelId: round.modelId, reasoningEffort: round.reasoningEffort
    }))
    const batch = runs.value
    await Promise.all(batch.map(run => startOne(current, run, round)))
    if (current.signal.aborted) return
    const record: TestRecord = {
      ...round, id: `${Date.now()}`, createdAt: new Date().toISOString(), runs: batch.map(run => ({ ...run }))
    }
    records.value = [record, ...records.value.filter(item => item.id !== record.id)]
    try {
      localStorage.setItem(key, JSON.stringify(records.value.slice(0, 8)))
    } catch {
      // Large outputs are still available to preview and download in the current dialog.
    }
  }

  function downloadAll() {
    runs.value.filter(run => run.output).forEach(downloadRun)
  }
  return { runs, records, readRecords, runRound, hasDownloadable, downloadAll }
}
