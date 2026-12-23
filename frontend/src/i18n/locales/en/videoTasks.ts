import navigation from './navigation'

export default {
  description: 'View and download generated videos',
  allKeys: 'All keys',
  allStatuses: 'All statuses',
  keyID: 'Internal ID',
  title: navigation.videoTasks.title, taskID: 'Task ID', model: 'Model', status: 'Status', apiKey: 'API key', unnamedKey: 'Unnamed key',
  createdAfter: 'Created from', createdBefore: 'Created before', search: 'Search', reset: 'Reset', refresh: 'Refresh', details: 'Task details', copy: 'Copy ID', unknown: 'Unknown', empty: 'No video tasks', loading: 'Loading…', retry: 'Retry',
  invalidDates: 'The end must be later than the start.', readError: 'Could not load tasks. Try again.',
  statusUnavailable: 'Latest status is unavailable. Showing the last known one.',
  pollingPaused: 'Auto-refresh is paused.',
  endpoint: 'Request endpoint', resolution: 'Output resolution', requestedResolution: 'Requested resolution',
  videoDuration: 'Video duration', requestedDuration: 'Requested duration', generationDuration: 'Total generation time', createdAt: 'Created at',
  precharged: 'Reserved', review: 'Awaiting reconciliation', settling: 'Settling', released: 'Released', pending: 'Refund pending', refunded: 'Refunded', holdAmount: 'Precharge amount', refundAmount: 'Refund amount',
  actualCost: 'Actual wallet charge', settlement: 'Settlement', settled: 'Settled', refund: 'Refund status', refreshStatus: 'Refresh status', noMedia: 'No playable video yet.',
  output: 'Output {number}', preview: 'Load preview', download: 'Download', retryMedia: 'Retry reading video',
  mediaError: 'The video is not ready or has expired. Retrying only reloads it.',
  statuses: { submitted: 'Submitted', queued: 'Queued', in_progress: 'In progress', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled', unknown: 'Unknown' },
  columns: { task_id: 'Task', model: 'Model', status: 'Status', api_key_name: 'API key', created_at: 'Created at', generation_duration_ms: 'Generation time', actual_cost: 'Actual charge' }
}
