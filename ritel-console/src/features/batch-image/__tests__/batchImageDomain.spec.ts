import { describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { canDownload, canRetry, groupJobs, itemPreviewKey, retryItems, type DetailItem, type Job } from '../batchImageDomain'
import { referenceLimit, useBatchImageDraft } from '../useBatchImageDraft'
import { agentInstruction } from '../agentInstruction'
import { useBatchMessages } from '../messages'
import { useBatchPresentation } from '../presentation'
import en from '@/i18n/locales/en/batchImage'
import zh from '@/i18n/locales/zh/batchImage'
import hk from '@/i18n/locales/zh-Hant-HK/batchImage'

const messages = { en, zh, 'zh-Hant-HK': hk }
const locale = ref<keyof typeof messages>('en')
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale, t: (key: string, values?: Record<string, string>) => {
  const [, section, name] = key.split('.')
  const translations = messages[locale.value].batchImage[section as keyof typeof en.batchImage] as Record<string, string>
  return translations[name].replace(/\{(\w+)\}/g, (_, param) => values?.[param] ?? '')
} }) }))

function job(id: string, overrides: Partial<Job> = {}): Job {
  return { id, keyId: 10, object: 'job', task_name: id, model: 'gemini', provider: 'gemini_api', status: 'completed',
    item_count: 4, success_count: 2, fail_count: 2, estimated_cost: 2, hold_amount: 1, actual_cost: 1,
    created_at: 10, submitted_at: 10, settled_at: 10, ...overrides }
}
function item(id: string, status: string, batch_id: string): DetailItem {
  return { custom_id: id, status, batch_id, source_task_name: batch_id, image_count: status === 'success' ? 1 : 0,
    mime_type: null, file_extension: null, prompt_preview: `prompt ${id}` }
}

describe('batch image limits and identities', () => {
  it('allows exactly 200 outputs counting the pending prompt and blocks the 201st', () => {
    const scope = effectScope()
    const { draft, rows, items, add, outputs, issue } = scope.run(() => useBatchImageDraft(() => 'flash-image'))!
    for (let i = 0; i < 49; i++) {
      Object.assign(draft, { text: `prompt ${i}`, count: 4, id: 'repeated' })
      add()
    }
    Object.assign(draft, { text: 'last', count: 4, id: 'repeated' })
    expect(outputs.value).toBe(200)
    expect(issue.value).toBeNull()
    expect(new Set(items.value.map(row => row.custom_id)).size).toBe(50)
    add()
    draft.text = 'one too many'
    expect(outputs.value).toBe(201)
    expect(issue.value).toBe('tooManyOutputImages')
    add()
    expect(rows.value).toHaveLength(50)
    rows.value.pop()
    expect(issue.value).toBeNull()
    expect(outputs.value).toBe(197)
    scope.stop()
  })
  it('rechecks queued references against the new model and normalizes counts', () => {
    const model = ref('Gemini-3-Pro-Image')
    const scope = effectScope()
    const { draft, add, rows, issue } = scope.run(() => useBatchImageDraft(() => model.value))!
    expect(referenceLimit(model.value)).toBe(14)
    Object.assign(draft, { text: 'test', count: 12, references: Array(4).fill({ mime_type: 'image/png', data: 'YQ==' }) })
    add()
    expect(rows.value[0].output_count).toBe(4)
    model.value = 'gemini-flash-image'
    expect(referenceLimit(model.value)).toBe(3)
    expect(issue.value).toBe('tooManyReferenceImages')
    expect(referenceLimit('other')).toBe(0)
    model.value = 'pro-image'
    expect(issue.value).toBeNull()
    scope.stop()
  })
  it('keeps the preview identity unambiguous for reserved characters', () => {
    expect(itemPreviewKey(item('b:c', 'success', 'a'))).not.toBe(itemPreviewKey(item('c', 'success', 'a:b')))
  })
  it('normalizes the configured endpoint exactly once on all six API paths', () => {
    const text = agentInstruction(' https://demo.test/api/// ')
    expect(text.match(/https:\/\/demo\.test\/api\/v1\/images\/batches/g)).toHaveLength(6)
    expect(text).not.toContain('api//')
  })
})

describe('batch image records', () => {
  it('orders children separately, preserves raw costs and does not combine unrelated keys', () => {
    const parent = job('parent', { actual_cost: null })
    const child = job('child', { parent_batch_id: parent.id, success_count: 1, created_at: 14 })
    const pending = job('pending', { parent_batch_id: parent.id, success_count: 0, actual_cost: null, created_at: 12 })
    const unrelated = job('other', { keyId: 99, parent_batch_id: parent.id })
    const { roots, rows } = groupJobs([child, parent, unrelated, pending])
    expect(roots.map(row => row.job.id)).toEqual(['parent', 'other'])
    const row = rows.get('parent')!
    expect(row.children.map(child => child.id)).toEqual(['pending', 'child'])
    expect(row.summary).toMatchObject({ actual_cost: null, hold_amount: 3, estimated_cost: 6, success_count: 3, fail_count: 1 })
    expect(parent.success_count).toBe(2)
    expect(canRetry(row)).toBe(true)
    expect(canDownload(row.job)).toBe(true)
    expect(canDownload(job('deleted', { status: 'output_deleted' }))).toBe(false)
  })
  it('excludes successful, recovered, blank and unrelated items from a retry', () => {
    const result = retryItems(job('p'), [item('a', 'failed', 'p'), item('a_retry_b', 'success', 'child'),
      item('b', 'success', 'p'), item('b_retry_d', 'failed', 'child'), item('c', 'failed', 'p'),
      { ...item('d', 'failed', 'p'), prompt_preview: '   ' }])
    expect(result).toEqual([{ custom_id: expect.stringMatching(/^c_retry_/), prompt: 'prompt c' }])
  })
  it.each(['zh', 'zh-Hant-HK', 'en'] as const)('resolves status, result and error references in %s', lang => {
    locale.value = lang
    const { jobStatus, itemStatus, itemResult } = useBatchPresentation()
    const { errorMessage } = useBatchMessages()
    const copy = messages[lang].batchImage
    expect(jobStatus(job('test'))).toMatchObject({ label: copy.status.partialSuccess, tone: 'warning' })
    expect(jobStatus('indexing').label).toBe(copy.status.processingResults)
    expect(itemStatus(item('id', 'failed', 'p'), true).label).toBe(copy.itemStatus.recovered)
    expect(itemResult(item('id', 'failed', 'p'), true, false)).toBe(copy.itemResult.recoveredByRetry)
    expect(errorMessage({ code: 'BATCH_IMAGE_INSUFFICIENT_BALANCE' }, 'submitFailed')).toBe(copy.messages.insufficientBalance)
    const error = errorMessage({ code: 'BATCH_IMAGE_QUEUE_FAILED', requestId: 'request-01' }, 'submitFailed')
    expect(error).toContain(copy.messages.queueFailed)
    expect(error).toContain('request-01')
    expect(error).toContain(copy.messages.adminReference)
  })
})
