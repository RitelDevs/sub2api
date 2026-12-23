import type { BatchImageItem, BatchImageJob, BatchImageSubmitItem } from '@/api/batchImage'
import { formatTimestamp } from '@/utils/consoleDisplay'

// Keep ownership on each raw job. Never infer it from the key selected in the creation form.
export type Job = BatchImageJob & { keyId: number }
export interface JobRow {
  job: Job
  children: Job[]
  summary: BatchImageJob
}
export type DetailItem = BatchImageItem & { batch_id: string; source_task_name: string }

export const terminal = (job: BatchImageJob) => ['completed', 'failed', 'cancelled', 'output_deleted'].includes(job.status)
export const canDownload = (job: BatchImageJob) => job.status === 'completed' && job.success_count > 0
export const canRetry = (row: JobRow) => terminal(row.summary) && row.summary.fail_count > 0
export const jobName = (job: BatchImageJob) => job.task_name || formatTimestamp(job.created_at * 1000)
export const hasImage = (item: BatchImageItem) => ['succeeded', 'success'].includes(item.status) && item.image_count > 0
export const itemPreviewKey = (item: DetailItem) => `${encodeURIComponent(item.batch_id)}:${encodeURIComponent(item.custom_id)}:0`

function aggregate(job: Job, children: Job[]): BatchImageJob {
  if (!children.length) return job
  const summary = { ...job }
  let actual = job.actual_cost ?? 0
  let settledChildren = true
  for (const child of children) {
    summary.success_count += child.success_count
    summary.estimated_cost += child.estimated_cost
    summary.hold_amount += child.hold_amount
    actual += child.actual_cost ?? 0
    if (child.actual_cost === null) settledChildren = false
  }
  summary.success_count = Math.min(job.item_count, summary.success_count)
  summary.fail_count = job.item_count - summary.success_count
  summary.actual_cost = job.actual_cost !== null || settledChildren ? actual : null
  if (summary.fail_count === 0 && terminal(job)) summary.status = 'completed'
  return summary
}

export function groupJobs(jobs: Job[]) {
  const rows = new Map<string, JobRow>()
  for (const job of [...jobs].sort((a, b) => b.created_at - a.created_at)) {
    rows.set(job.id, { job, children: [], summary: job })
  }
  const roots: JobRow[] = []
  for (const row of rows.values()) {
    const parent = row.job.parent_batch_id && rows.get(row.job.parent_batch_id)
    // A status filter or a page boundary can leave the parent outside the loaded window.
    if (parent && !parent.job.parent_batch_id && parent.job.keyId === row.job.keyId) parent.children.push(row.job)
    else roots.push(row)
  }
  for (const row of roots) {
    row.children.sort((a, b) => a.created_at - b.created_at)
    row.summary = aggregate(row.job, row.children)
  }
  return { rows, roots }
}

export function cleanId(raw: string) {
  return raw.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '')
}

function sourceId(id: string) {
  return id.replace(/(?:_retry_[a-z0-9]+)+$/i, '')
}

export function recoveredIds(items: DetailItem[], rootId: string) {
  return new Set(items.filter(item => item.batch_id !== rootId && hasImage(item)).map(item => sourceId(item.custom_id)))
}

export function retryItems(job: Job, items: DetailItem[]): BatchImageSubmitItem[] {
  const recovered = recoveredIds(items, job.id)
  const suffix = Date.now().toString(36)
  const pending = new Map<string, BatchImageSubmitItem>()
  for (const item of items) {
    if (item.batch_id !== job.id || item.status !== 'failed') continue
    const prompt = item.prompt_preview?.trim()
    const id = item.custom_id
    if (!prompt || recovered.has(id) || pending.has(id)) continue
    pending.set(id, { custom_id: `${cleanId(id) || 'item'}_retry_${suffix}`, prompt })
  }
  return [...pending.values()]
}
