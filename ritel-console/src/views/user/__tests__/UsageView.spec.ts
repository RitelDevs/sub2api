import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'

import {createRouter, createMemoryHistory, type Router} from 'vue-router'
import UsageView from '../UsageView.vue'
import UsageRecordsPanel from '@/features/user-usage/UsageRecordsPanel.vue'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { apiClient } from '@/api/client'
import { listMyErrorRequests as requestUserErrors } from '@/api/usage'
import UsageApiGuide from '@/components/usage/UsageApiGuide.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import UserErrorRequestsTable from '@/components/user/UserErrorRequestsTable.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import UsageTable from '@/components/admin/usage/UsageTable.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import ExportProgressDialog from '@/components/common/ExportProgressDialog.vue'
import { requestTails } from '@/features/user-usage/usageLabels'
import { presetRange } from '@/features/user-usage/usageQuery'
import { EXPORT_PAGE_SIZE } from '@/utils/pagedExport'

const {
  query,
  getById,
  getStats,
  getDashboardModels,
  getDashboardSnapshotV2,
  listMyErrorRequests,
  list,
  getKey,
  getAvailable,
  showError,
  showWarning,
  showSuccess,
  showInfo,
} = vi.hoisted(() => ({
  query: vi.fn(),
  getById: vi.fn(),
  getStats: vi.fn(),
  getDashboardModels: vi.fn(),
  getDashboardSnapshotV2: vi.fn(),
  listMyErrorRequests: vi.fn(),
  list: vi.fn(),
  getKey: vi.fn(),
  getAvailable: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showSuccess: vi.fn(),
  showInfo: vi.fn(),
}))

const messages: Record<string, string> = {
  'admin.dashboard.timeRange': 'Time range',
  'admin.dashboard.granularity': 'Granularity',
  'admin.dashboard.day': 'Day',
  'admin.dashboard.hour': 'Hour',
  'admin.users.columnSettings': 'Columns',
  'admin.usage.group': 'Group',
  'admin.usage.billingType': 'Billing type',
  'admin.usage.billingMode': 'Billing mode',
  'admin.usage.allTypes': 'All types',
  'admin.usage.allBillingTypes': 'All billing types',
  'admin.usage.billingTypeBalance': 'Balance',
  'admin.usage.billingTypeSubscription': 'Subscription',
  'admin.usage.allBillingModes': 'All billing modes',
  'admin.usage.billingModeToken': 'Token',
  'admin.usage.billingModePerRequest': 'Per request',
  'admin.usage.billingModeImage': 'Image',
  'admin.usage.allGroups': 'All groups',
  'admin.usage.allModels': 'All models',
  'usage.allApiKeys': 'All API Keys',
  'usage.errors.allKeys': 'All API Keys',
  'usage.errors.allStatuses': 'All status codes',
  'usage.errors.allCategories': 'All categories',
  'usage.errors.categories.transport_error': 'Transport error',
  'usage.errors.http200StreamFailure': '200 — Stream failed after headers',
  'usage.personal.failures': 'Failures',
  'usage.personal.withoutCompaction': 'Exclude compaction',
  'usage.apiKeyFilter': 'API Key',
  'usage.model': 'Model',
  'usage.type': 'Type',
  'usage.ws': 'WS',
  'usage.stream': 'Stream',
  'usage.sync': 'Sync',
  'usage.compactionFilter': 'Request Kind',
  'usage.allCompactionTypes': 'All Requests',
  'usage.compactionOnly': 'Compaction Only',
  'usage.exporting': 'Exporting',
  'usage.exportCsv': 'Export CSV',
  'usage.failedToLoad': 'Failed to load',
  'usage.noDataToExport': 'No data',
  'usage.preparingExport': 'Preparing export',
  'usage.exportSuccess': 'Export success',
  'usage.exportFailed': 'Export failed',
  'common.refresh': 'Refresh',
  'common.reset': 'Reset',
}

vi.mock('@/api', () => ({
  usageAPI: {
    query,
    getById,
    getStats,
    getDashboardModels,
    getDashboardSnapshotV2,
    listMyErrorRequests,
  },
  keysAPI: {
    list,
    getById: getKey,
  },
  userGroupsAPI: {
    getAvailable,
  },
}))

const appStoreState = vi.hoisted(() => ({
  isAdmin: false,
  isSimpleMode: false,
  session: undefined as { pending: boolean; identity?: string } | undefined,
  cachedPublicSettings: { allow_user_view_error_requests: true } as Record<string, unknown>,
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    isAdmin: appStoreState.isAdmin, isSimpleMode: appStoreState.isSimpleMode, isObserver: false, user: { id: 41 },
    get sessionIdentity() { return appStoreState.session?.identity },
    get isSessionPending() { return appStoreState.session?.pending ?? false },
  }),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError, showWarning, showSuccess, showInfo,
    get cachedPublicSettings() {
      return appStoreState.cachedPublicSettings
    },
  }),
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => messages[key] ?? key,
    }),
  }
})

const simpleStub = { template: '<div><slot /></div>' }
const chartStub = { template: '<div />' }
const signalConfig = { signal: expect.any(AbortSignal) }

function pendingPage<Page = { items: { id: number }[]; total: number }>() {
  let resolve!: (page: Page) => void
  let reject!: (error: Error) => void
  const promise = new Promise<Page>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const usageLog = {
  id: 1,
  request_id: 'req-user-export',
  actual_cost: 0.092883,
  total_cost: 0.092883,
  rate_multiplier: 1,
  service_tier: 'priority',
  input_cost: 0.020285,
  output_cost: 0.00303,
  cache_creation_cost: 0.000001,
  cache_read_cost: 0.069568,
  input_tokens: 4057,
  output_tokens: 101,
  cache_creation_tokens: 4,
  cache_read_tokens: 278272,
  cache_creation_5m_tokens: 0,
  cache_creation_1h_tokens: 0,
  image_count: 0,
  image_size: null,
  first_token_ms: 12,
  duration_ms: 345,
  created_at: '2026-03-08T00:00:00Z',
  model: 'gpt-5.4',
  reasoning_effort: null,
  ip_address: '203.0.113.10',
  api_key: { name: 'demo-key' },
  billing_mode: 'token',
  request_type: 'sync',
  stream: false,
  native_compaction_v2: false,
}

function mountUsageView(router?: Router, realSelect = false) {
  return mount(UsageView, {
    attachTo: realSelect ? document.body : undefined,
    global: {
      plugins: router ? [router] : [],
      stubs: {
        AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
        Select: !realSelect,
        RouterLink: !router,
        DateRangePicker: true,
        Icon: true,
        UsageTable: { ...chartStub, props: ['columns', 'data', 'loading', 'expandRowKey', 'error'] },
        UserErrorRequestsTable: true,
        UsageApiGuide: true,
        NewFeatureBadge: true,
        ModelDistributionChart: chartStub,
        GroupDistributionChart: chartStub,
        EndpointDistributionChart: chartStub,
        TokenUsageTrend: chartStub,
      },
    },
  })
}

async function usageRouter(url: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/usage', component: simpleStub }, { path: '/teams', component: simpleStub }] })
  await router.push(url)
  return router
}

function keySelect(wrapper: Pick<ReturnType<typeof mountUsageView>, 'findAllComponents'>) {
  return wrapper.findAllComponents(Select).find(select =>
    (select.props('options') as SelectOption[]).some(option => option.label === 'All API Keys')
  )!
}

function choose(select: { vm: unknown }, value: unknown) {
  const vm = select.vm as { $emit: (event: string, value: unknown) => void }
  vm.$emit('update:modelValue', value)
  vm.$emit('change', value)
}

async function openTools(wrapper: ReturnType<typeof mountUsageView>) {
  await wrapper.get('.filter-bar-tools [data-testid="usage-tools"] button').trigger('click')
  return new DOMWrapper(document.body).get('.more-actions-panel')
}

async function openGuide(wrapper: ReturnType<typeof mountUsageView>) {
  const menu = await openTools(wrapper)
  const guide = menu.get('[data-testid="open-api"]')
  expect(guide.text()).toBe('usageApi.title')
  await guide.trigger('click')
}

async function startExport(wrapper: ReturnType<typeof mountUsageView>) {
  const menu = await openTools(wrapper)
  const button = menu.get('[data-testid="export-csv"]')
  expect(button.text()).toBe('Export CSV')
  await button.trigger('click')
}

function compactionFilter(wrapper: ReturnType<typeof mountUsageView>) {
  return wrapper.get<HTMLSelectElement>('select[name="native_compaction_v2"]')
}

function recordActions(wrapper: ReturnType<typeof mountUsageView>) {
  return ['usage', 'errors'].map(task => wrapper.get(`[data-testid="open-${task}"]`))
}

function choosePeriod(wrapper: ReturnType<typeof mountUsageView>, preset: string) {
  const { start, end } = presetRange(preset)!
  wrapper.getComponent(DateRangePicker).vm.$emit('change', { startDate: start, endDate: end, preset })
}

describe('user UsageView', () => {
  beforeEach(() => {
    localStorage.clear()
    getById.mockReset()
    getById.mockResolvedValue({ ...usageLog, id: 42, user_id: 41, api_key_id: 1 })
    appStoreState.isAdmin = false
    appStoreState.isSimpleMode = false
    appStoreState.cachedPublicSettings = { allow_user_view_error_requests: true }
    query.mockReset()
    getStats.mockReset()
    getDashboardModels.mockReset()
    getDashboardSnapshotV2.mockReset()
    listMyErrorRequests.mockReset()
    list.mockReset()
    getKey.mockReset().mockImplementation(async (id: number) => ({ id, name: id === 1 ? 'demo-key' : `key-${id}` }))
    getAvailable.mockReset()
    showError.mockReset()
    showWarning.mockReset()
    showSuccess.mockReset()
    showInfo.mockReset()

    query.mockResolvedValue({ items: [usageLog], total: 1, pages: 1 })
    getStats.mockResolvedValue({
      total_requests: 1,
      total_input_tokens: 10,
      total_output_tokens: 20,
      total_cache_tokens: 0,
      total_tokens: 30,
      total_cost: 0.1,
      total_actual_cost: 0.08,
      average_duration_ms: 12,
      endpoints: [],
      upstream_endpoints: [],
      endpoint_paths: [],
    })
    getDashboardModels.mockResolvedValue({
      models: [{ model: 'gpt-5.4', requests: 1, input_tokens: 10, output_tokens: 20, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 30, cost: 0.1, actual_cost: 0.08 }],
      start_date: '2026-03-08',
      end_date: '2026-03-08',
    })
    getDashboardSnapshotV2.mockResolvedValue({
      generated_at: '2026-03-08T00:00:00Z',
      start_date: '2026-03-08',
      end_date: '2026-03-08',
      granularity: 'hour',
      trend: [],
      groups: [],
    })
    listMyErrorRequests.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20, pages: 0 })
    list.mockResolvedValue({ items: [{ id: 1, name: 'demo-key' }], total: 1, page: 1, page_size: 100, pages: 1 })
    getAvailable.mockResolvedValue([{ id: 1, name: 'default' }])
  })

  it('changes the chart and ranking from the totals with the keyboard without fetching data again', async () => {
    const router = await usageRouter('/usage?view=analysis&range=7days&api_key_id=2')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const charged = wrapper.get('[data-testid="metric-actual_cost"]')
      expect(charged.attributes('aria-checked')).toBe('true')
      await charged.trigger('keydown', { key: 'End' })
      await flushPromises()
      expect(wrapper.get('[data-testid="metric-total_tokens"]').attributes('aria-checked')).toBe('true')
      expect(wrapper.get('.usage-rank-value').text()).toBe('30')
      expect(router.currentRoute.value.query).toMatchObject({ metric: 'total_tokens', api_key_id: '2' })
      for (const read of [getStats, getDashboardSnapshotV2, getDashboardModels]) expect(read).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it('reopens a shared group breakdown after drilling into its requests without mixing query scopes', async () => {
    const router = await usageRouter('/usage?view=analysis&api_key_id=2&metric=requests&breakdown=groups')
    getDashboardSnapshotV2.mockImplementation(async params => params.include_trend ? { trend: [] }
      : { groups: [{ group_id: 7, group_name: 'Studio', total_tokens: 60, requests: 2, actual_cost: 0.2 }] })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(wrapper.get<HTMLSelectElement>('.usage-by').element.value).toBe('groups')
      await wrapper.get('.usage-ranking button').trigger('click')
      await flushPromises()
      expect(query.mock.lastCall![0]).toMatchObject({ api_key_id: 2, group_id: 7 })
      expect(query.mock.lastCall![0]).not.toHaveProperty('breakdown')
      expect(router.currentRoute.value.query.breakdown).toBe('groups')
      router.back()
      await flushPromises()
      expect(wrapper.get('.usage-ranking').text()).toContain('Studio')
      await wrapper.get('.usage-by').setValue('models')
      await flushPromises()
      expect(router.currentRoute.value.query.breakdown).not.toBe('groups')
      expect(wrapper.get('.usage-ranking').text()).toContain('gpt-5.4')
    } finally { wrapper.unmount() }
  })

  it('restores the default model breakdown on Back and keeps ungrouped totals read-only', async () => {
    const router = await usageRouter('/usage?view=analysis')
    getDashboardSnapshotV2.mockResolvedValue({ trend: [], groups: [
      { group_id: 0, group_name: 'Ungrouped', requests: 1, total_tokens: 30, actual_cost: 0.08 },
    ] })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      await wrapper.get('.usage-by').setValue('groups')
      await flushPromises()
      expect(wrapper.get('.usage-ranking').text()).toContain('Ungrouped')
      expect(wrapper.find('.usage-ranking button:not(:disabled)').exists()).toBe(false)
      router.back()
      await flushPromises()
      expect(wrapper.get<HTMLSelectElement>('.usage-by').element.value).toBe('models')
      expect(wrapper.get('.usage-ranking').text()).toContain('gpt-5.4')
    } finally { wrapper.unmount() }
  })

  it('cancels a pending metric change when the user immediately returns to the current URL', async () => {
    const router = await usageRouter('/usage?view=analysis')
    const guard = pendingPage<boolean>()
    router.beforeEach(to => to.query.metric === 'requests' ? guard.promise : true)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const tokens = wrapper.get('[data-testid="metric-total_tokens"]')
      await tokens.trigger('click')
      await flushPromises()
      await wrapper.get('[data-testid="metric-requests"]').trigger('click')
      await flushPromises()
      await tokens.trigger('click')
      guard.resolve(true)
      await flushPromises()
      expect(router.currentRoute.value.query.metric).toBe('total_tokens')
      expect(tokens.attributes('aria-checked')).toBe('true')
      expect(getStats).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it('distinguishes unavailable standard costs from free requests and avoids partial percentages', async () => {
    const router = await usageRouter('/usage?view=analysis&metric=cost&start_date=2026-03-08&end_date=2026-03-08')
    const row = { requests: 1, total_tokens: 30, actual_cost: 0.08 }
    getDashboardSnapshotV2.mockResolvedValue({ trend: [{ date: '2026-03-08', ...row }] })
    getDashboardModels.mockResolvedValue({ models: [{ model: 'Unknown', ...row }, { model: 'Known', ...row, cost: 3 }] })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(wrapper.get('.day-bar').attributes('aria-label')).toContain('—')
      expect(wrapper.get('.usage-distribution').text()).toContain('Unknown')
      expect(wrapper.get('.usage-distribution').text()).not.toContain('100%')
      expect(wrapper.get('.usage-distribution').text()).toContain('$3.00')
    } finally { wrapper.unmount() }
  })

  it('uses a single task switch and carries the chart and filters across lists and reloads', async () => {
    const router = await usageRouter('/usage?view=analysis&range=today&metric=total_tokens&api_key_id=2&group_id=1&billing_type=0')
    let wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const metric = () => wrapper.get('.usage-metrics [aria-checked=true] [data-metric]').attributes('data-metric')
      expect(wrapper.findAll('.usage-tabs [role="radiogroup"]')).toHaveLength(1)
      expect(metric()).toBe('total_tokens')
      await wrapper.get('[data-testid=metric-requests]').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.query.metric).toBe('requests')
      expect(getStats).toHaveBeenCalledOnce()
      await wrapper.get('[data-testid="open-errors"]').trigger('click')
      await flushPromises()
      const call = listMyErrorRequests.mock.lastCall![0]
      expect(call.api_key_id).toBe(2)
      expect(call).not.toHaveProperty('group_id')
      expect(call).not.toHaveProperty('billing_type')
      const url = router.currentRoute.value.fullPath
      wrapper.unmount()
      wrapper = mountUsageView(await usageRouter(url))
      await wrapper.get('[data-testid="open-analysis"]').trigger('click')
      await flushPromises()
      expect(metric()).toBe('requests')
      expect(getStats.mock.lastCall![0]).toMatchObject({ api_key_id: 2, group_id: 1, billing_type: 0 })
    } finally { wrapper.unmount() }
  })

  it('opens a specific failure without refreshing the rolling list and compares charges on its local day', async () => {
    const router = await usageRouter('/usage?tab=errors&api_key_id=2&status_code=200&category=transport_error')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const failures = () => wrapper.getComponent(UserErrorRequestsTable)
      failures().vm.$emit('inspect', 731)
      await flushPromises()
      expect(router.currentRoute.value.query.error_id).toBe('731')
      expect(failures().props('linkedId')).toBe(731)
      failures().vm.$emit('inspect')
      await flushPromises()
      expect(router.currentRoute.value.query.error_id).toBeUndefined()
      expect(listMyErrorRequests).toHaveBeenCalledOnce()
      router.forward()
      await flushPromises()
      expect(failures().props('linkedId')).toBe(731)
      const failure = { id: 731, created_at: new Date(2026, 2, 8, 23, 50).toISOString(), model: 'gpt-5.4' }
      failures().vm.$emit('compare', failure)
      await flushPromises()
      expect(query.mock.lastCall![0]).toMatchObject({ start_date: '2026-03-08', end_date: '2026-03-08', api_key_id: 2, model: failure.model })
      for (const key of ['category', 'status_code', 'error_id', 'usage_id']) expect(router.currentRoute.value.query[key]).toBeUndefined()
      router.back()
      await flushPromises()
      expect(failures().props('linkedId')).toBe(731)
      expect(listMyErrorRequests.mock.lastCall![0]).toMatchObject({ status_code: 200, category: 'transport_error' })
    } finally { wrapper.unmount() }
  })

  it('never offers diagnostics or reads failures when the feature is disabled, even from an error link', async () => {
    appStoreState.cachedPublicSettings = { allow_user_view_error_requests: false }
    const router = await usageRouter('/usage?tab=errors&error_id=99&usage_id=20')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(wrapper.find('[data-testid="open-errors"]').exists()).toBe(false)
      expect(wrapper.findComponent(UserErrorRequestsTable).exists()).toBe(false)
      expect(wrapper.getComponent(UsageRecordsPanel).props('allowErrors')).toBe(false)
      expect(listMyErrorRequests).not.toHaveBeenCalled()
      expect(getById).not.toHaveBeenCalled()
      expect(query).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it.each(['offline', 'mismatched ID'])('retries just the linked request without replacing the current results (%s)', async reason => {
    if (reason === 'offline') getById.mockRejectedValueOnce(new Error('offline'))
    else getById.mockResolvedValueOnce({ ...usageLog, id: 43 })
    const router = await usageRouter('/usage?view=records&usage_id=42')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const table = wrapper.getComponent(UsageTable)
      expect(table.props('data')).toEqual([usageLog])
      await wrapper.get('[data-testid="retry-request"]').trigger('click')
      await flushPromises()
      expect(getById).toHaveBeenCalledTimes(2)
      expect(query).toHaveBeenCalledOnce()
      expect(table.props('expandRowKey')).toBe(42)
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('keeps a pending receipt in the URL through refresh and cancels it on back', async () => {
    const path = '/usage?view=records&start_date=2026-03-01&end_date=2026-03-08'
    const router = await usageRouter(`${path}#requests`)
    const detail = pendingPage<unknown>()
    getById.mockReturnValueOnce(detail.promise)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      await router.push(`${path}&usage_id=42#requests`)
      await flushPromises()
      const signal = getById.mock.calls[0][1].signal
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.query.usage_id).toBe('42')
      expect(router.currentRoute.value.hash).toBe('#requests')
      expect(getById).toHaveBeenCalledOnce()
      expect(signal.aborted).toBe(false)
      router.back()
      await flushPromises()
      expect(router.currentRoute.value.query.usage_id).toBe('42')
      expect(getById).toHaveBeenCalledOnce()
      router.back()
      await flushPromises()
      expect(signal.aborted).toBe(true)
      detail.resolve({ ...usageLog, id: 42 })
      await flushPromises()
      expect(wrapper.getComponent(UsageTable).props()).toMatchObject({ expandRowKey: undefined, data: [usageLog] })
      expect(query).toHaveBeenCalledTimes(2)
    } finally { wrapper.unmount() }
  })

  it.each([
    { tab: 'errors', sort: 'status_code', target: 'usage' },
    { tab: 'usage', sort: 'actual_cost', target: 'errors' },
  ])('keeps $sort from a $tab deep link out of $target requests', async ({ tab, sort, target }) => {
    const router = await usageRouter(`/usage?view=records&tab=${tab}&sort_by=${sort}&sort_order=asc`)
    const current = tab === 'usage' ? query : listMyErrorRequests
    const other = tab === 'usage' ? listMyErrorRequests : query
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(current.mock.lastCall![0]).toMatchObject({ sort_by: sort, sort_order: 'asc' })
      await wrapper.get(`[data-testid="open-${target}"]`).trigger('click')
      await flushPromises()
      const defaults = { sort_by: 'created_at', sort_order: 'desc' }
      expect(other.mock.lastCall![0]).toMatchObject(defaults)
      expect(router.currentRoute.value.query).toMatchObject({ tab: target, ...defaults })
      router.back()
      await flushPromises()
      expect(current.mock.lastCall![0]).toMatchObject({ sort_by: sort, sort_order: 'asc' })
      expect(other).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it('retains only the last matching group ranking while revalidating after drill-down', async () => {
    const router = await usageRouter('/usage?view=analysis&start_date=2026-03-01&end_date=2026-03-08')
    const groups = (name: string) => ({ groups: [{ group_id: 4, group_name: name, total_tokens: 10, requests: 1, actual_cost: 0.1 }] })
    const previous = pendingPage<unknown>()
    const refresh = pendingPage<unknown>()
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      getDashboardSnapshotV2.mockResolvedValueOnce(groups('original'))
      await wrapper.get('.usage-by').setValue('groups')
      await flushPromises()
      getDashboardSnapshotV2.mockResolvedValueOnce({ trend: [] }).mockReturnValueOnce(previous.promise)
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      const signal = getDashboardSnapshotV2.mock.lastCall![1].signal
      await wrapper.get('.usage-ranking button').trigger('click')
      await flushPromises()
      expect(signal.aborted).toBe(true)
      expect(query.mock.lastCall![0]).toMatchObject({ group_id: 4 })
      getDashboardSnapshotV2.mockClear().mockResolvedValueOnce({ trend: [] }).mockReturnValueOnce(refresh.promise)
      router.back()
      await flushPromises()
      expect(getDashboardSnapshotV2.mock.calls.map(([params]) => params.include_group_stats)).toEqual([false, true])
      expect(wrapper.get('.usage-ranking').text()).toContain('original')
      expect(wrapper.get('.usage-distribution').attributes('aria-busy')).toBe('true')
      refresh.resolve(groups('current'))
      await flushPromises()
      previous.resolve(groups('obsolete'))
      await flushPromises()
      expect(wrapper.get('.usage-ranking').text()).toContain('current')
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('cancels pending filter reads when entering the API guide and ignores late results', async () => {
    const router = await usageRouter('/usage?view=records&group_id=1')
    const models = pendingPage<unknown>()
    const groups = pendingPage<unknown>()
    getDashboardModels.mockReturnValueOnce(models.promise)
    getAvailable.mockReturnValueOnce(groups.promise)
    const wrapper = mountUsageView(router)
    try {
      wrapper.findAllComponents(Select)[1].vm.$emit('open')
      await flushPromises()
      const modelSignal = getDashboardModels.mock.lastCall![1].signal
      const groupSignal = getAvailable.mock.lastCall![0]
      await openGuide(wrapper)
      await flushPromises()
      expect(modelSignal.aborted).toBe(true)
      expect(groupSignal.aborted).toBe(true)
      models.resolve({ models: [{ model: 'stale' }] })
      groups.reject(new Error('stale group failure'))
      window.dispatchEvent(new Event('online'))
      await flushPromises()
      expect(getAvailable).toHaveBeenCalledOnce()
      expect(getDashboardModels).toHaveBeenCalledOnce()
      expect(query).toHaveBeenCalledOnce()
      router.back()
      await flushPromises()
      const model = wrapper.findAllComponents(Select)[1]
      expect(model.props('options')).toEqual([{ label: 'All models', value: null }])
      expect(getAvailable).toHaveBeenCalledTimes(2)
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(showError).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })

  it('changes only the trend when granularity changes and when undoing it', async () => {
    const router = await usageRouter('/usage?view=analysis&start_date=2026-03-01&end_date=2026-03-08&granularity=day')
    const pending = pendingPage<unknown>()
    getDashboardModels.mockReturnValueOnce(pending.promise)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const granularity = wrapper.get('select[name="granularity"]')
      expect(granularity.attributes('aria-label')).toBe('Granularity')
      await granularity.setValue('hour')
      await flushPromises()
      expect(router.currentRoute.value.query.granularity).toBe('hour')
      router.back()
      await flushPromises()
      expect(getDashboardSnapshotV2.mock.calls.map(([params]) => params.granularity)).toEqual(['day', 'hour', 'day'])
      expect(getStats).toHaveBeenCalledOnce()
      expect(getDashboardModels).toHaveBeenCalledOnce()
      expect(getDashboardModels.mock.lastCall![1].signal.aborted).toBe(false)
      pending.resolve({ models: [{ model: 'current', requests: 1, total_tokens: 15, actual_cost: 0.05 }] })
      await flushPromises()
      expect(wrapper.get('.usage-ranking').text()).toContain('current')
      expect(query).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })

  it('defers all deep-link reads until the session is ready and follows the latest receipt', async () => {
    const session = reactive({ pending: true })
    appStoreState.session = session
    const router = await usageRouter('/usage?view=records&usage_id=42&api_key_id=1&group_id=1')
    const wrapper = mountUsageView(router)
    try {
      await router.push('/usage?view=records&usage_id=43&api_key_id=2&group_id=1')
      window.dispatchEvent(new Event('online'))
      await flushPromises()
      for (const read of [getById, query, getKey, getAvailable]) expect(read).not.toHaveBeenCalled()
      expect(wrapper.findComponent(InfiniteListSentinel).exists()).toBe(false)
      getById.mockResolvedValueOnce({ ...usageLog, id: 43, user_id: 41, api_key_id: 2 })
      session.pending = false
      await flushPromises()
      for (const read of [getById, query, getKey, getAvailable]) expect(read).toHaveBeenCalledOnce()
      expect(getById).toHaveBeenCalledWith(43, signalConfig)
      expect(getKey).toHaveBeenCalledWith(2, signalConfig)
      expect(query.mock.lastCall![0]).toMatchObject({ api_key_id: 2, group_id: 1 })
      expect(wrapper.getComponent(UsageTable).props('expandRowKey')).toBe(43)
    } finally {
      wrapper.unmount()
      appStoreState.session = undefined
    }
  })

  it('discards the previous session’s key lookup and receipt even at the same URL', async () => {
    const session = reactive({ pending: false, identity: 'first' })
    appStoreState.session = session
    const router = await usageRouter('/usage?view=records&usage_id=42&api_key_id=1')
    const key = pendingPage<unknown>()
    const detail = pendingPage<unknown>()
    getKey.mockReturnValueOnce(key.promise)
    getById.mockReturnValueOnce(detail.promise)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      session.identity = 'next'
      await flushPromises()
      for (const read of [getById, getKey]) {
        expect(read).toHaveBeenCalledTimes(2)
        expect(read.mock.calls[0][1].signal.aborted).toBe(true)
      }
      key.resolve({ id: 1, name: 'old key' })
      detail.resolve({ ...usageLog, id: 42, model: 'old receipt' })
      await flushPromises()
      expect(wrapper.findAllComponents(Select)[0].props('placeholder')).toBe('demo-key')
      expect(wrapper.getComponent(UsageTable).props('data')[0]).toMatchObject({ id: 42, model: usageLog.model })
      expect(query).toHaveBeenCalledTimes(2)
    } finally {
      wrapper.unmount()
      appStoreState.session = undefined
    }
  })

  it('keeps the advanced filter disclosure across the guide and the error list', async () => {
    const router = await usageRouter('/usage?view=records&billing_type=0&native_compaction_v2=false')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const details = () => wrapper.get('.filter-bar-toggle')
      expect(details().attributes('aria-expanded')).toBe('true')
      expect(compactionFilter(wrapper).element.value).toBe('false')
      expect(wrapper.get<HTMLSelectElement>('select[name="billing_type"]').element.value).toBe('0')
      const [records, errors] = recordActions(wrapper)
      await errors.trigger('click')
      await openGuide(wrapper)
      await records.trigger('click')
      expect(details().attributes('aria-expanded')).toBe('true')
      await details().trigger('click')
      await errors.trigger('click')
      await records.trigger('click')
      expect(details().attributes('aria-expanded')).toBe('false')
      expect(wrapper.findAll('[data-filter]')).toHaveLength(2)
    } finally { wrapper.unmount() }
  })

  it('moves the selected date by keyboard and opens the matching request window', async () => {
    const router = await usageRouter('/usage?view=analysis&start_date=2026-03-01&end_date=2026-03-03')
    getDashboardSnapshotV2.mockResolvedValue({ trend: [
      { date: '2026-03-01', requests: 3, total_tokens: 30, actual_cost: 0.08 },
      { date: '2026-03-03', requests: 2, total_tokens: 20, actual_cost: 0.04 },
    ] })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const bars = wrapper.findAll('.day-bar')
      await bars[0].trigger('keydown', { key: 'End' })
      expect(bars[2].attributes('aria-pressed')).toBe('true')
      await bars[2].trigger('keydown', { key: 'ArrowLeft' })
      expect(bars[1].attributes('aria-pressed')).toBe('true')
      await wrapper.get('.usage-day-open').trigger('click')
      await flushPromises()
      expect(query.mock.lastCall![0].start_date).toBe(new Date(2026, 2, 2).toISOString())
      expect(query.mock.lastCall![0].end_date).toBe(new Date(2026, 2, 3).toISOString())
      expect(wrapper.get('.usage-tabs [role="status"]').text()).toBe('1 request')
      router.back()
      await flushPromises()
      expect(wrapper.findAll('.day-bar')[1].attributes('aria-pressed')).toBe('true')
      router.forward()
      await flushPromises()
      await wrapper.get('[data-testid="open-errors"]').trigger('click')
      await flushPromises()
      expect(wrapper.get('.usage-tabs [role="status"]').text()).toBe('0 requests')
    } finally { wrapper.unmount() }
  })

  it('shares one exact window across tabs and pages until refreshed, and keeps calendar dates', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-08T16:30:12.345Z'))
    query.mockResolvedValueOnce({ items: [usageLog], pages: 2, total: 2 })
      .mockResolvedValueOnce({ items: [{ ...usageLog, id: 2 }], pages: 2, total: 2 })
    const wrapper = mountUsageView()
    try {
      await flushPromises()
      const picker = wrapper.findComponent(DateRangePicker)
      expect(picker.props('rolling24Hours')).toBe(true)
      const range = { start_date: '2026-03-07T16:30:12.345Z', end_date: '2026-03-08T16:30:12.345Z' }
      expect(query.mock.calls[0][0]).toMatchObject(range)
      expect(getStats).not.toHaveBeenCalled()
      vi.setSystemTime(new Date('2026-03-08T16:30:42.789Z'))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(query).toHaveBeenCalledOnce()
      vi.setSystemTime(new Date('2026-03-08T17:30:12.345Z'))
      await wrapper.getComponent(InfiniteListSentinel).get('button').trigger('click')
      await flushPromises()
      expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ ...range, page: 2 })
      await wrapper.get('[data-testid="open-errors"]').trigger('click')
      await flushPromises()
      expect(listMyErrorRequests.mock.calls.at(-1)?.[0]).toMatchObject(range)
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      expect(listMyErrorRequests.mock.calls.at(-1)?.[0].end_date).toBe('2026-03-08T17:30:12.345Z')
      await wrapper.get('[data-testid="open-usage"]').trigger('click')
      await flushPromises()
      picker.vm.$emit('change', { startDate: '2026-03-01', endDate: '2026-03-08', preset: null })
      await flushPromises()
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: '2026-03-01', end_date: '2026-03-08' })
      await wrapper.get('.filter-bar-actions button').trigger('click')
      await flushPromises()
      expect(query.mock.calls.at(-1)?.[0].start_date).toBe('2026-03-07T17:30:12.345Z')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('uses the exact rolling window for all visible analysis sections', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-08T16:30:12.345Z'))
    const router = await usageRouter('/usage?view=analysis&range=last24Hours')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(query).not.toHaveBeenCalled()
      for (const read of [getStats, getDashboardModels, getDashboardSnapshotV2]) {
        expect(read.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: '2026-03-07T16:30:12.345Z', end_date: '2026-03-08T16:30:12.345Z' })
      }
      expect(getDashboardSnapshotV2.mock.calls.at(-1)?.[0].granularity).toBe('hour')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('selects HTTP200 transport errors through the actual error-tab controls and submits both API filters', async () => {
    const wrapper = mountUsageView(undefined, true)
    try {
      await flushPromises()
      await wrapper.get('[data-testid="open-errors"]').trigger('click')
      await flushPromises()
      await wrapper.get('.filter-bar-toggle').trigger('click')
      const selects = wrapper.findAllComponents(Select)
      const category = selects.find(select => (select.props('options') as SelectOption[]).some(option => option.value === 'transport_error'))!
      await category.get('button').trigger('click')
      await flushPromises()
      const transport = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(option => option.textContent?.trim() === 'Transport error')!
      transport.click()
      await flushPromises()

      const status = selects.find(select => (select.props('options') as SelectOption[]).some(option => option.value === 502))!
      expect(status.props('options'), 'HTTP200 must be selectable from the real error status control').toContainEqual({ value: 200, label: '200 — Stream failed after headers' })
      await status.get('button').trigger('click')
      await flushPromises()
      const http200 = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(option => option.textContent?.trim() === '200 — Stream failed after headers')!
      http200.click()
      await flushPromises()
      expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'transport_error', status_code: 200, page: 1 }), { signal: expect.any(AbortSignal) })

      await status.get('button').trigger('click')
      await flushPromises()
      Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(option => option.textContent?.trim() === '502')!.click()
      await flushPromises()
      expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'transport_error', status_code: 502 }), { signal: expect.any(AbortSignal) })
      await wrapper.get('[data-testid="open-usage"]').trigger('click')
      expect(query.mock.calls.every(([params]) => params.status_code === undefined && params.category === undefined)).toBe(true)
    } finally {
      wrapper.unmount()
    }
  })


  it('shows all usage columns, persists reordering, and resets to the useful default order', async () => {
    const wrapper = mountUsageView()
    await flushPromises()
    expect(query).toHaveBeenCalled()
    for (const request of [getStats, getDashboardModels, getDashboardSnapshotV2, list, getAvailable]) {
      expect(request).not.toHaveBeenCalled()
    }
    const table = wrapper.findComponent(UsageTable)
    const originalKeys = table.props('columns').map((column: { key: string }) => column.key)
    expect(originalKeys).toEqual([
      'created_at', 'model', 'api_key', 'cost', 'tokens', 'latency', 'group',
      'reasoning_effort', 'endpoint', 'stream', 'billing_mode', 'request_id',
      'ip_address', 'user_agent',
    ])
    const reordered = [...originalKeys].reverse()
    table.vm.$emit('column-reorder', reordered)
    await nextTick()
    expect(table.props('columns').map((column: { key: string }) => column.key)).toEqual(reordered)
    wrapper.findComponent(ColumnSettings).vm.$emit('reset')
    await nextTick()
    expect(table.props('columns').map((column: { key: string }) => column.key)).toEqual(originalKeys)
    wrapper.unmount()
  })

  it('keeps error column preferences independent from successful requests', async () => {
    localStorage.setItem('user-usage-error-hidden-columns', '["user_agent"]')
    const wrapper = mountUsageView()
    await flushPromises()
    const usageKeys = wrapper.findComponent(UsageTable).props('columns').map((column: { key: string }) => column.key)
    await wrapper.get('[data-testid="open-errors"]').trigger('click')
    await flushPromises()
    const table = wrapper.findComponent(UserErrorRequestsTable)
    const errorKeys = table.props('columns').map(column => column.key)
    expect(errorKeys).toEqual([
      'created_at', 'model', 'key_name', 'message', 'status', 'category', 'group',
      'type', 'platform', 'endpoint', 'client_ip', 'user_agent',
    ])
    table.vm.$emit('column-reorder', [...errorKeys].reverse())
    await nextTick()
    expect(table.props('columns').map(column => column.key)).toEqual([...errorKeys].reverse())
    expect(JSON.parse(localStorage.getItem('table-columns:user-errors:v1')!).order).toEqual([...errorKeys].reverse())
    await wrapper.get('[data-testid="open-usage"]').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(UsageTable).props('columns').map((column: { key: string }) => column.key)).toEqual(usageKeys)
    wrapper.unmount()
  })

  it('reads the Spectrum key and model directories only when opened and scopes models to the selected key', async () => {
    const router = await usageRouter('/usage?view=records&start_date=2026-10-10&end_date=2026-10-10')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(query).toHaveBeenCalledOnce()
      expect(getStats).not.toHaveBeenCalled()
      expect(getDashboardSnapshotV2).not.toHaveBeenCalled()
      expect(getDashboardModels).not.toHaveBeenCalled()
      expect(list).not.toHaveBeenCalled()
      expect(getKey).not.toHaveBeenCalled()
      expect(getAvailable).not.toHaveBeenCalled()

      const [keys, models] = wrapper.findAllComponents(Select)
      keys.vm.$emit('open')
      models.vm.$emit('open')
      await flushPromises()
      expect(getDashboardModels).toHaveBeenLastCalledWith(expect.objectContaining({ start_date: '2026-10-10', end_date: '2026-10-10' }), signalConfig)
      keys.vm.$emit('close')
      models.vm.$emit('close')
      keys.vm.$emit('open')
      models.vm.$emit('open')
      await flushPromises()
      expect(getDashboardModels).toHaveBeenCalledOnce()
      expect(list).toHaveBeenCalledOnce()
      expect(getAvailable).not.toHaveBeenCalled()
      keys.vm.$emit('close')
      models.vm.$emit('close')

      await router.push('/usage?view=records&api_key_id=2')
      await flushPromises()
      expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 2 }), expect.anything())
      expect(getDashboardModels).toHaveBeenCalledOnce()
      expect(getKey).not.toHaveBeenCalled()
      getDashboardModels.mockResolvedValueOnce({ models: [{ model: 'second-key-model' }] })
      models.vm.$emit('open')
      await flushPromises()
      expect(getDashboardModels).toHaveBeenCalledTimes(2)
      expect(getDashboardModels).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 2, model_source: 'requested' }), signalConfig)
      expect(models.props('options').map((option: SelectOption) => option.value)).toEqual([null, 'second-key-model'])
      expect(list).toHaveBeenCalledOnce()
    } finally {
      wrapper.unmount()
    }
  })

  it('stops a closed Spectrum model menu and ignores its late error after reopening', async () => {
    const router = await usageRouter('/usage?view=records')
    const previous = pendingPage()
    getDashboardModels.mockReturnValueOnce(previous.promise)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const model = wrapper.findAllComponents(Select)[1]
      model.vm.$emit('open')
      model.vm.$emit('close')
      expect(getDashboardModels.mock.calls[0][1].signal.aborted).toBe(true)
      model.vm.$emit('open')
      previous.reject(new Error('obsolete query'))
      await flushPromises()
      expect(getDashboardModels).toHaveBeenCalledTimes(2)
      expect(model.props('options')).toContainEqual({ value: usageLog.model, label: usageLog.model })
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it.each([true, false])('returns keyboard focus after retrying the filtered model menu (open = %s)', async open => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = await usageRouter('/usage?view=records&model=alpha')
    const retry = pendingPage<{ models: { model: string }[] }>()
    getDashboardModels.mockRejectedValueOnce(new Error('Unavailable')).mockReturnValueOnce(retry.promise)
    const wrapper = mountUsageView(router, true)
    try {
      await flushPromises()
      const panel = wrapper.get('.usage-filters')
      await panel.get('.filter-bar-toggle').trigger('click')
      const model = wrapper.findAllComponents(Select)[1]
      const trigger = model.get<HTMLButtonElement>('.select-trigger')
      await trigger.trigger('click')
      await flushPromises()
      if (!open) await trigger.trigger('click')
      const button = panel.get<HTMLButtonElement>('[role="alert"] button')
      button.element.focus()
      await button.trigger('click')
      await flushPromises()
      expect(getDashboardModels.mock.calls[1][1].signal.aborted).toBe(false)
      expect(document.activeElement).toBe(open ? document.querySelector('.select-search-input') : trigger.element)
      retry.resolve({ models: [{ model: 'beta' }] })
      await flushPromises()
      expect(trigger.attributes('aria-expanded')).toBe(String(open))
      expect(model.props('options').map((option: SelectOption) => option.value)).toEqual([null, 'alpha', 'beta'])
      expect(getDashboardModels).toHaveBeenCalledTimes(2)
      expect(query).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it('reuses model choices from analysis through record filters and history, and refreshes on demand', async () => {
    const router = await usageRouter('/usage?view=analysis&api_key_id=2&range=7days')
    const row = (model: string) => ({ model, requests: 1, total_tokens: 30, actual_cost: 0.08 })
    getDashboardModels.mockResolvedValueOnce({ models: [row('alpha'), row('beta')] })
    const wrapper = mountUsageView(router)
    expect(wrapper.findComponent(UsageTable).exists()).toBe(false)
    const openModel = async () => {
      const model = wrapper.findAllComponents(Select)[1]
      model.vm.$emit('open')
      await flushPromises()
      return model.props('options').map((option: SelectOption) => option.value)
    }
    try {
      await flushPromises()
      await wrapper.get('.usage-ranking button').trigger('click')
      await flushPromises()
      expect(await openModel()).toEqual([null, 'alpha', 'beta'])
      wrapper.findAllComponents(Select)[1].vm.$emit('update:modelValue', 'beta')
      await flushPromises()
      expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ model: 'beta', api_key_id: 2 }), signalConfig)
      await wrapper.get('[data-testid="open-errors"]').trigger('click')
      await flushPromises()
      router.back()
      await flushPromises()
      expect(await openModel()).toEqual([null, 'alpha', 'beta'])
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      expect(getDashboardModels).toHaveBeenCalledOnce()
      getDashboardModels.mockResolvedValueOnce({ models: [row('gamma')] })
      expect(await openModel()).toEqual([null, 'beta', 'gamma'])
      expect(getDashboardModels.mock.calls[1][0]).toMatchObject({ api_key_id: 2, model_source: 'requested' })
      expect(getDashboardModels.mock.calls[1][0].model).toBeUndefined()
    } finally { wrapper.unmount() }
  })

  it('opens the same local day as the chart even with a different server timezone', async () => {
    const router = await usageRouter('/usage?view=analysis&granularity=day&start_date=2026-12-09&end_date=2026-12-11&api_key_id=2')
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    appStoreState.cachedPublicSettings.server_timezone = zone === 'Asia/Shanghai' ? 'UTC' : 'Asia/Shanghai'
    getDashboardSnapshotV2.mockResolvedValueOnce({ trend: [{ date: '2026-12-10', requests: 1, total_tokens: 30, actual_cost: 0.08 }] })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(getDashboardSnapshotV2.mock.lastCall![0].timezone).toBe(zone)
      expect(wrapper.get('.usage-zone').text()).toContain(zone)
      await wrapper.get('.usage-day-open').trigger('click')
      await flushPromises()
      expect(query).toHaveBeenCalledWith(expect.objectContaining({
        api_key_id: 2, timezone: zone,
        start_date: new Date(2026, 11, 10).toISOString(), end_date: new Date(2026, 11, 11).toISOString(),
      }), signalConfig)
    } finally { wrapper.unmount() }
  })

  it('stops paging a closed Spectrum key menu and resumes at the interrupted page', async () => {
    const router = await usageRouter('/usage?view=records')
    const tail = pendingPage<{ items: { id: number; name: string }[]; pages: number }>()
    list.mockResolvedValueOnce({ items: [{ id: 1, name: 'First' }], pages: 2 }).mockReturnValueOnce(tail.promise)
      .mockResolvedValueOnce({ items: [{ id: 2, name: 'Last' }], pages: 2 })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const panel = wrapper.get('.usage-filters')
      const keys = wrapper.findAllComponents(Select)[0]
      keys.vm.$emit('open')
      await flushPromises()
      keys.vm.$emit('close')
      expect(list.mock.calls[1][3].signal.aborted).toBe(true)
      keys.vm.$emit('open')
      tail.reject(new Error('Late failure'))
      await flushPromises()
      expect(list.mock.calls.map(([page]) => page)).toEqual([1, 2, 2])
      expect(keys.props('options').map((key: SelectOption) => key.value)).toEqual([null, 1, 2])
      expect(panel.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('keeps completed key pages selectable through failure and resumes with the missing page', async () => {
    type ApiKeyOption = { id: number; name: string }
    const tail = pendingPage<{ items: ApiKeyOption[]; pages: number }>()
    const first = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `Key ${i + 1}` }))
    list.mockResolvedValueOnce({ items: first, pages: 2 }).mockReturnValueOnce(tail.promise)
      .mockResolvedValueOnce({ items: [{ id: 100, name: 'Updated' }, { id: 101, name: 'Last' }], pages: 2 })
    const wrapper = mountUsageView()
    try {
      await flushPromises()
      const keys = wrapper.findAllComponents(Select)[0]
      keys.vm.$emit('open')
      await flushPromises()
      expect(keys.props('options')).toHaveLength(101)
      expect(keys.props('searchable')).toBe(true)
      tail.reject(new Error('Offline'))
      await flushPromises()
      expect(keys.props('options')).toHaveLength(101)
      await wrapper.get('.usage-filters [role="alert"] button').trigger('click')
      await flushPromises()
      expect(list.mock.calls.map(([page]) => page)).toEqual([1, 2, 2])
      expect(keys.props('options')).toHaveLength(102)
      expect(keys.props('options').slice(-2)).toEqual([{ value: 100, label: 'Updated' }, { value: 101, label: 'Last' }])
      expect(query).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it('keeps the loaded pages visible until the entire rolling window is refreshed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T08:44:17Z'))
    const page = (id: number) => ({ items: [{ ...usageLog, id }], pages: 2, total: 2 })
    const lastPage = pendingPage()
    query.mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(2))
      .mockResolvedValueOnce(page(3)).mockReturnValueOnce(lastPage.promise)
    const wrapper = mountUsageView()
    try {
      await flushPromises()
      await wrapper.getComponent(InfiniteListSentinel).get('button').trigger('click')
      await flushPromises()
      vi.setSystemTime(new Date('2026-12-12T09:04:17Z'))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      const table = wrapper.getComponent(UsageTable)
      expect(table.props()).toMatchObject({ data: [{ id: 1 }, { id: 2 }], loading: false })
      expect(query.mock.calls.map(([params]) => params.page)).toEqual([1, 2, 1, 2])
      expect(query.mock.calls[3][0].end_date).toBe('2026-12-12T09:04:17.000Z')
      lastPage.resolve(page(4))
      await flushPromises()
      expect(table.props('data')).toMatchObject([{ id: 3 }, { id: 4 }])
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('drops a pending receipt when the today preset moves to a disjoint day', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 26, 23, 59, 59))
    const detail = pendingPage<unknown>()
    getById.mockReturnValueOnce(detail.promise)
    const router = await usageRouter('/usage?view=records&range=today&usage_id=42#requests')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      query.mockResolvedValue({ items: [], total: 0, pages: 0 })
      await vi.advanceTimersByTimeAsync(1000)
      detail.resolve({ ...usageLog, id: 42 })
      await flushPromises()
      expect(wrapper.getComponent(UsageTable).props('data')).toEqual([])
      expect(router.currentRoute.value.fullPath).toBe('/usage?view=records&range=today#requests')
      expect(query).toHaveBeenCalledTimes(2)
    } finally { wrapper.unmount(); vi.useRealTimers() }
  })

  it('reads the final total once when an open fixed day ends without changing dates', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 26, 23, 59, 59))
    const router = await usageRouter('/usage?view=analysis&start_date=2026-12-26&end_date=2026-12-26&api_key_id=2')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      await vi.advanceTimersByTimeAsync(1000)
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(getStats).toHaveBeenCalledTimes(2)
      expect(getStats.mock.lastCall![0]).toMatchObject({ start_date: '2026-12-26', end_date: '2026-12-26', api_key_id: 2, nocache: 1 })
    } finally { wrapper.unmount(); vi.useRealTimers() }
  })

  it('rolls today at local midnight and drops yesterday’s records even if the new read fails', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 12, 23, 58))
    const router = await usageRouter('/usage?view=records&range=today')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const table = wrapper.getComponent(UsageTable)
      expect(table.props('data')).toHaveLength(1)
      query.mockRejectedValueOnce(new Error('offline'))
      await vi.advanceTimersByTimeAsync(2 * 60_000)
      expect(query.mock.calls.at(-1)?.[0].start_date).toBe('2026-12-13')
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(2)
      expect(table.props('data')).toEqual([])
      expect(wrapper.getComponent(InfiniteListSentinel).props('error')).toEqual(new Error('offline'))
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('resumes live analysis once even when a model query is still pending', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 12, 12))
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    const models = pendingPage<{ models: [] }>()
    getDashboardModels.mockReturnValueOnce(models.promise)
    const router = await usageRouter('/usage?view=analysis')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      hidden.mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      vi.setSystemTime(Date.now() + 10 * 60_000)
      hidden.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(getDashboardModels.mock.calls[0][1].signal.aborted).toBe(true)
      for (const read of [getStats, getDashboardModels, getDashboardSnapshotV2]) expect(read).toHaveBeenCalledTimes(2)
    } finally {
      models.resolve({ models: [] })
      wrapper.unmount()
      hidden.mockRestore()
      vi.useRealTimers()
    }
  })

  it('bypasses backend live cache across stats, models, and snapshot-v2 on manual refresh', async () => {
    const router = await usageRouter('/usage?view=analysis')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      for (const fn of [getStats, getDashboardModels, getDashboardSnapshotV2]) fn.mockClear()
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      expect(getStats).toHaveBeenCalledWith(expect.objectContaining({ nocache: 1 }), undefined, signalConfig)
      expect(getDashboardModels).toHaveBeenCalledWith(expect.objectContaining({ nocache: 1 }), signalConfig)
      expect(getDashboardSnapshotV2).toHaveBeenCalledWith(expect.objectContaining({ nocache: 1 }), signalConfig)
    } finally {
      wrapper.unmount()
    }
  })

  it('revalidates the fixed day opened from today’s dashboard until that day is complete', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 12, 23, 40))
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    const router = await usageRouter('/usage?view=records&start_date=2026-12-12&end_date=2026-12-12')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      for (const reads of [1, 2, 3]) {
        hidden.mockReturnValue(true)
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(10 * 60_000)
        expect(query).toHaveBeenCalledTimes(reads)
        hidden.mockReturnValue(false)
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('pageshow'))
        await flushPromises()
      }
      expect(query).toHaveBeenCalledTimes(3)
      for (const [params] of query.mock.calls) expect(params).toMatchObject({start_date: '2026-12-12', end_date: '2026-12-12'})
    } finally {
      wrapper.unmount()
      hidden.mockRestore()
      vi.useRealTimers()
    }
  })

  it('advances the visible rolling error list once on return without adding a history entry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T23:56:30Z'))
    const router = await usageRouter('/usage?view=records&api_key_id=2')
    await router.push('/usage?view=records&tab=errors&api_key_id=2&status_code=429')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      vi.setSystemTime(new Date('2026-12-13T03:18:30Z'))
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('pageshow'))
      await flushPromises()
      expect(listMyErrorRequests).toHaveBeenCalledTimes(2)
      expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({
        start_date: '2026-12-12T03:18:30.000Z', end_date: '2026-12-13T03:18:30.000Z', api_key_id: 2, status_code: 429,
      }), signalConfig)
      expect(query).not.toHaveBeenCalled()
      expect(getStats).not.toHaveBeenCalled()
      router.back()
      await flushPromises()
      expect(query).toHaveBeenCalledOnce()
      expect(query.mock.calls[0][0].end_date).toBe('2026-12-13T03:18:30.000Z')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('recovers only failed fixed-date readings after the connection returns in a hidden tab', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-10T18:00:00Z'))
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    const router = await usageRouter('/usage?view=analysis&start_date=2026-11-08&end_date=2026-11-08')
    getStats.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ total_actual_cost: 0, total_requests: 0, total_tokens: 0 })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      hidden.mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      vi.setSystemTime(Date.now() + 9 * 60 * 60_000)
      window.dispatchEvent(new Event('online'))
      await flushPromises()
      expect(getStats).toHaveBeenCalledOnce()
      hidden.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(getStats).toHaveBeenCalledTimes(2)
      expect(getStats).toHaveBeenLastCalledWith(expect.objectContaining({ start_date: '2026-11-08', end_date: '2026-11-08' }))
      expect(wrapper.get('.usage-metrics [data-metric="actual_cost"] strong').text()).toBe('$0.00')
      expect(getDashboardModels).toHaveBeenCalledOnce()
      expect(getDashboardSnapshotV2).toHaveBeenCalledOnce()
    } finally {
      wrapper.unmount()
      hidden.mockRestore()
      vi.useRealTimers()
    }
  })

  it('restores relative calendar presets but keeps a fixed drill-down on browser back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 13, 9))
    const router = await usageRouter('/usage?view=records&start_date=2026-11-08&end_date=2026-11-08')
    await router.push('/usage?view=records&range=today&start_date=2026-12-12&end_date=2026-12-12')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(wrapper.getComponent(DateRangePicker).props('preset')).toBe('today')
      expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: '2026-12-13', end_date: '2026-12-13' })
      router.back()
      await flushPromises()
      vi.setSystemTime(new Date(2026, 11, 14, 9))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(2)
      expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: '2026-11-08', end_date: '2026-11-08' })
      router.forward()
      await flushPromises()
      expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: '2026-12-14', end_date: '2026-12-14' })
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('restores the selected period after refreshing an unchanged URL and going back then forward', async () => {
    const router = await usageRouter('/usage?view=analysis&api_key_id=2')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const picker = wrapper.getComponent(DateRangePicker)
      choosePeriod(wrapper, '30days')
      await flushPromises()
      const thirtyDays = router.currentRoute.value.query.start_date
      expect(router.currentRoute.value.query.range).toBe('30days')
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      expect(getStats).toHaveBeenCalledTimes(3)
      router.back()
      await flushPromises()
      expect(picker.props('preset')).toBe('7days')
      router.forward()
      await flushPromises()
      expect(router.currentRoute.value.query.range).toBe('30days')
      expect(picker.props('preset')).toBe('30days')
      for (const section of [getStats, getDashboardModels, getDashboardSnapshotV2]) {
        expect(section.mock.calls.at(-1)?.[0]).toMatchObject({ start_date: thirtyDays, api_key_id: 2 })
      }
    } finally {
      wrapper.unmount()
    }
  })

  it('keeps granularity and pending reads when reapplying the same range from the date picker', async () => {
    const router = await usageRouter('/usage?view=analysis&granularity=hour')
    const models = pendingPage()
    getDashboardModels.mockReturnValueOnce(models.promise)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const original = router.currentRoute.value.fullPath
      choosePeriod(wrapper, '7days')
      const picker = wrapper.getComponent(DateRangePicker)
      picker.vm.$emit('change', picker.props())
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe(original)
      expect(getDashboardModels.mock.calls[0][1].signal.aborted).toBe(false)
      expect(getDashboardModels).toHaveBeenCalledOnce()
      expect(getStats).toHaveBeenCalledOnce()
      expect(getDashboardSnapshotV2).toHaveBeenCalledOnce()
      picker.vm.$emit('update:startDate', '2026-08-01')
      picker.vm.$emit('update:endDate', '2026-08-07')
      picker.vm.$emit('change', { startDate: '2026-08-01', endDate: '2026-08-07', preset: null })
      await flushPromises()
      expect(getDashboardSnapshotV2.mock.calls[1][0]).toMatchObject({ start_date: '2026-08-01', end_date: '2026-08-07', granularity: 'day' })
    } finally {
      models.resolve({ items: [], total: 0 })
      wrapper.unmount()
    }
  })

  it('stores a preset for matching fixed dates without discarding the granularity or reloading', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 12, 12))
    const router = await usageRouter('/usage?view=analysis&start_date=2026-12-06&end_date=2026-12-12&granularity=hour&group_id=1')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const group = wrapper.findAllComponents(Select).find(select => select.attributes('aria-label') === 'Group')!
      group.vm.$emit('update:modelValue', null)
      await flushPromises()
      expect(getDashboardModels.mock.lastCall![0].group_id).toBeNull()
      const reads = [getStats, getDashboardModels, getDashboardSnapshotV2]
      for (const read of reads) expect(read).toHaveBeenCalledTimes(2)
      choosePeriod(wrapper, '7days')
      await flushPromises()
      expect(router.currentRoute.value.query).toMatchObject({ range: '7days', granularity: 'hour' })
      for (const read of reads) expect(read).toHaveBeenCalledTimes(2)
      router.back()
      await flushPromises()
      expect(wrapper.getComponent(DateRangePicker).props('preset')).toBeNull()
      expect(wrapper.get('.usage-ranking').text()).toContain('gpt-5.4')
      for (const read of reads) expect(read).toHaveBeenCalledTimes(2)
      vi.setSystemTime(new Date(2026, 11, 13, 12))
      router.forward()
      await flushPromises()
      for (const read of reads) expect(read).toHaveBeenCalledTimes(3)
      expect(getDashboardSnapshotV2.mock.lastCall![0]).toMatchObject({ start_date: '2026-12-07', end_date: '2026-12-13', granularity: 'hour' })
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('avoids a second default reset but still clears zero-valued filters and allows refresh', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const router = await usageRouter('/usage?view=analysis&range=last24Hours&billing_type=0&native_compaction_v2=false')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const refresh = wrapper.get('.refresh-button')
      const reset = wrapper.get('.filter-bar-actions button')
      await reset.trigger('click')
      await flushPromises()
      expect(getStats.mock.lastCall![0]).toMatchObject({ billing_type: null, native_compaction_v2: null })
      await reset.trigger('click')
      await flushPromises()
      for (const read of [getStats, getDashboardModels, getDashboardSnapshotV2]) expect(read).toHaveBeenCalledTimes(2)
      await refresh.trigger('click')
      await flushPromises()
      expect(getStats).toHaveBeenCalledTimes(3)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('keeps model choices only within the active date and group scope, including while a new query is slow', async () => {
    const path = '/usage?view=analysis&api_key_id=2&start_date=2026-12-01&end_date=2026-12-12'
    const router = await usageRouter(path)
    const row = (model: string) => ({ model, requests: 1, total_tokens: 30, actual_cost: 0.08 })
    getDashboardModels.mockResolvedValueOnce({ models: [row('model-a'), row('model-b')] })
    const wrapper = mountUsageView(router)
    const values = () => wrapper.findAllComponents(Select).find(select => select.attributes('aria-label') === 'Model')!
      .props('options').map((item: SelectOption) => item.value)
    try {
      await flushPromises()
      expect(values()).toEqual([null, 'model-a', 'model-b'])
      getDashboardModels.mockResolvedValueOnce({ models: [row('model-a')] })
      await router.push(path + '&model=model-a')
      await flushPromises()
      expect(values()).toEqual([null, 'model-a', 'model-b'])
      let resolve!: (value: unknown) => void
      getDashboardModels.mockReturnValueOnce(new Promise(done => { resolve = done }))
      await router.push(path + '&group_id=9&model=model-a')
      await flushPromises()
      expect(values()).toEqual([null, 'model-a'])
      resolve({ models: [row('model-c')] })
      await flushPromises()
      expect(values()).toEqual([null, 'model-a', 'model-c'])
      getDashboardModels.mockResolvedValueOnce({ models: [row('model-d')] })
      await router.push(path.replace('2026-12-01', '2026-12-10') + '&group_id=9')
      await flushPromises()
      expect(values()).toEqual([null, 'model-d'])
    } finally {
      wrapper.unmount()
    }
  })

  it('keeps the active error key and model in the summary, guide and browser history', async () => {
    const router = await usageRouter('/usage?view=records&api_key_id=1&group_id=1')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const [records, errors] = recordActions(wrapper)
      await errors.trigger('click')
      await flushPromises()
      const [key, model] = wrapper.findAllComponents(Select)
      getKey.mockRejectedValueOnce(new Error('Key no longer available'))
      choose(key, 2)
      await flushPromises()
      choose(model, 'gpt-example')
      await flushPromises()
      const scope = { api_key_id: '2', model: 'gpt-example' }
      expect(router.currentRoute.value.query).toMatchObject(scope)
      expect(key.props('placeholder')).toBe('#2')
      expect(model.props('modelValue')).toBe('gpt-example')
      expect(wrapper.findAllComponents(Select).some(select => select.attributes('aria-label') === 'Group')).toBe(false)
      const count = listMyErrorRequests.mock.calls.length
      await errors.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.query).toMatchObject(scope)
      expect(listMyErrorRequests).toHaveBeenCalledTimes(count)
      await openGuide(wrapper)
      await flushPromises()
      expect(router.currentRoute.value.query).toMatchObject({ ...scope, tab: 'api' })
      await records.trigger('click')
      await flushPromises()
      expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 2, model: 'gpt-example' }), signalConfig)
      router.back()
      await flushPromises()
      router.back()
      await flushPromises()
      expect(router.currentRoute.value.query).toMatchObject({ ...scope, tab: 'errors' })
      expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 2, model: 'gpt-example' }), signalConfig)
    } finally {
      wrapper.unmount()
    }
  })

  it.each(['loaded', 'pending', 'rejected'])('drops a %s receipt when moving from records to errors', async state => {
    const detail = pendingPage()
    if (state !== 'loaded') getById.mockReturnValueOnce(detail.promise.then(page => page.items[0]))
    const router = await usageRouter('/usage?view=records&usage_id=42&api_key_id=1')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const [records, errors] = recordActions(wrapper)
      await errors.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.query.usage_id).toBeUndefined()
      if (state === 'rejected') detail.reject(new Error('late receipt failure'))
      else detail.resolve({ items: [{ id: 42 }], total: 1 })
      await flushPromises()
      const key = wrapper.findAllComponents(Select)[0]
      choose(key, 2)
      await flushPromises()
      await records.trigger('click')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(router.currentRoute.value.query.usage_id).toBeUndefined()
      expect(wrapper.getComponent(UsageTable).props('data')).toEqual([usageLog])
      expect(wrapper.getComponent(UsageTable).props('expandRowKey')).toBeUndefined()
    } finally {
      wrapper.unmount()
    }
  })

  it('discards a late key name after navigation and uses the full list once expanded', async () => {
    const router = await usageRouter('/usage?key=2')
    const pending = pendingPage()
    getKey.mockReturnValueOnce(pending.promise.then(() => ({ id: 2, name: 'old-key' })))
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(getKey).toHaveBeenCalledWith(2, signalConfig)
      expect(wrapper.findAllComponents(Select)[0].props('placeholder')).toBe('#2')
      await router.push('/usage?view=records&api_key_id=1')
      await flushPromises()
      expect(getKey.mock.calls[0][1].signal.aborted).toBe(true)
      pending.resolve({ items: [], total: 0 })
      await flushPromises()
      expect(wrapper.findAllComponents(Select)[0].props('placeholder')).toBe('demo-key')
      expect(list).not.toHaveBeenCalled()

      list.mockResolvedValueOnce({ items: [{ id: 1, name: 'renamed' }, { id: 2, name: 'other' }], pages: 1 })
      wrapper.findAllComponents(Select)[0].vm.$emit('open')
      await vi.waitFor(() => expect(wrapper.findAllComponents(Select)[0].props('placeholder')).toBe('renamed'))
      expect(wrapper.findAllComponents(Select)[0].props('options')).toHaveLength(3)
      expect(list).toHaveBeenCalledOnce()
      expect(getKey).toHaveBeenCalledTimes(2)
    } finally { wrapper.unmount() }
  })

  it('keeps the current key visible when groups fail and retries only the missing options', async () => {
    getAvailable.mockRejectedValueOnce(new Error('groups unavailable'))
    const router = await usageRouter('/usage?view=records&api_key_id=1')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const filters = wrapper.get('.usage-filters')
      const keyName = () => wrapper.findAllComponents(Select)[0].props('placeholder')
      expect(keyName()).toBe('demo-key')
      expect(getKey).toHaveBeenCalledWith(1, signalConfig)
      expect(list).not.toHaveBeenCalled()
      expect(getAvailable).not.toHaveBeenCalled()
      wrapper.findAllComponents(Select)[2].vm.$emit('open')
      await vi.waitFor(() => expect(filters.find('[role="alert"]').exists()).toBe(true))
      expect(keyName()).toBe('demo-key')
      await filters.get('[role="alert"] button').trigger('click')
      await flushPromises()
      expect(list).not.toHaveBeenCalled()
      expect(getAvailable).toHaveBeenCalledTimes(2)
      expect(query).toHaveBeenCalledOnce()
      expect(filters.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.findAllComponents(Select)[2].props('options')).toContainEqual({ value: 1, label: 'default' })
    } finally {
      wrapper.unmount()
    }
  })

  it('retries only failed model choices while keeping the current records visible', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    getDashboardModels.mockRejectedValueOnce(new Error('models unavailable'))
    const wrapper = mountUsageView()
    try {
      await flushPromises()
      const model = wrapper.findAllComponents(Select).find(select => select.attributes('aria-label') === 'Model')!
      model.vm.$emit('open')
      await flushPromises()
      const alert = wrapper.get('.usage-filters [role="alert"]')
      expect(alert.text()).toContain('usage.modelOptionsUnavailable')
      expect(model.props('disabled')).toBe(true)
      expect(wrapper.getComponent(UsageTable).props('data')).toEqual([usageLog])
      await alert.get('button').trigger('click')
      await flushPromises()
      expect(wrapper.find('.usage-filters [role="alert"]').exists()).toBe(false)
      expect(model.props('options')).toContainEqual({ value: usageLog.model, label: usageLog.model })
      expect(getDashboardModels).toHaveBeenCalledTimes(2)
      expect(query).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it('refreshes the visible Spectrum aggregates when returning from the error tab', async () => {
    const router = await usageRouter('/usage?view=records')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const [records, errors] = recordActions(wrapper)
      await errors.trigger('click')
      await flushPromises()
      const key = keySelect(wrapper)
      choose(key, 2)
      await flushPromises()
      getDashboardModels.mockClear()
      getStats.mockClear()
      getDashboardSnapshotV2.mockClear()
      await records.trigger('click')
      await flushPromises()
      const scope = expect.objectContaining({ api_key_id: 2 })
      expect(query).toHaveBeenLastCalledWith(scope, expect.anything())
      expect(getDashboardModels).not.toHaveBeenCalled()
      wrapper.findAllComponents(Select)[1].vm.$emit('open')
      await flushPromises()
      expect(getDashboardModels).toHaveBeenCalledOnce()
      expect(getDashboardModels).toHaveBeenCalledWith(scope, signalConfig)
      expect(getStats).not.toHaveBeenCalled()
      expect(getDashboardSnapshotV2).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
    }
  })

  it('loads only the active Spectrum error list on entry, refresh and reset', async () => {
    const router = await usageRouter('/usage?view=records&tab=errors&api_key_id=1&status_code=429')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(listMyErrorRequests).toHaveBeenCalledOnce()
      expect(listMyErrorRequests).toHaveBeenCalledWith(expect.objectContaining({ api_key_id: 1, status_code: 429 }), expect.anything())
      await wrapper.get('.refresh-button').trigger('click')
      await flushPromises()
      expect(listMyErrorRequests).toHaveBeenCalledTimes(2)
      await wrapper.get('.filter-bar-actions button').trigger('click')
      await flushPromises()
      expect(listMyErrorRequests).toHaveBeenCalledTimes(3)
      expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: undefined, status_code: undefined }), expect.anything())
      expect(query).not.toHaveBeenCalled()
      expect(getDashboardModels).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
    }
  })

  it('restores error filters on refresh, supports successful records and restores browser back', async () => {
    const router = await usageRouter('/usage?view=records&tab=errors&api_key_id=1&model=gpt-6&status_code=429&category=rate_limit&page=3&page_size=50&start_date=2026-10-10&end_date=2026-10-12')
    const wrapper = mountUsageView(router)
    await flushPromises()
    expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({api_key_id:1,model:'gpt-6',status_code:429,category:'rate_limit',page:1,page_size:50,start_date:'2026-10-10'}), { signal: expect.any(AbortSignal) })
    const button=wrapper.get('[data-testid="open-usage"]')
    await button.trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({view:'records',tab:'usage',api_key_id:'1',model:'gpt-6'})
    expect(query).toHaveBeenLastCalledWith(expect.objectContaining({api_key_id:1,model:'gpt-6'}),expect.anything())
    router.back(); await flushPromises()
    expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({page:1,status_code:429}), { signal: expect.any(AbortSignal) })
    wrapper.unmount()
  })
  it('opens billed-usage analysis without a request table and restores a real requested detail', async () => {
    const router = await usageRouter('/usage?view=analysis&key=1')
    const wrapper=mountUsageView(router); await flushPromises()
    expect(wrapper.findComponent(UsageTable).exists()).toBe(false)
    await vi.dynamicImportSettled()
    expect(getStats).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 1, nocache: 1 }), undefined, signalConfig)
    expect(getDashboardSnapshotV2).toHaveBeenCalledWith(expect.objectContaining({
      include_trend: true, include_model_stats: false, include_group_stats: false,
    }), signalConfig)
    expect(query).not.toHaveBeenCalled()
    await router.push('/usage?view=records&usage_id=42'); await flushPromises()
    expect(getById).toHaveBeenCalledWith(42, signalConfig)
    expect(wrapper.findComponent(UsageTable).props('data')).toEqual(expect.arrayContaining([expect.objectContaining({id:42})]))
    expect(wrapper.findComponent(UsageTable).props('expandRowKey')).toBe(42)
    expect(wrapper.findComponent({name:'UserUsageRequestDetail'}).exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps real request suffixes distinct even when only the prefix differs', () => {
    const ids = ['req_1a12345678', 'req_2b12345678', 'req_abcdefgh', 'a-123456789abc', 'b-123456789abc']
    const tails = requestTails(ids.map(request_id => ({ request_id })))
    expect([...tails.values()]).toEqual(['…q_1a12345678', '…q_2b12345678', '…abcdefgh', ids[3], ids[4]])
  })

  it('revisits the last checked receipt only for the same history entry, key and session', async () => {
    const saved = window.history.state
    const path = '/usage?view=records&api_key_id=2&usage_id=42'
    const router = await usageRouter(path)
    const row = { ...usageLog, id: 43, user_id: 41, api_key_id: 2, created_at: new Date(Date.now() - 1000).toISOString() }
    appStoreState.session = { pending: false, identity: 'session-a' }
    window.history.replaceState({ current: path, position: 7, other: 'keep' }, '')
    getById.mockImplementation(async id => ({ ...row, id }))
    query.mockResolvedValue({ items: [row], total: 1, pages: 1 })
    let wrapper = mountUsageView(router)
    try {
      await flushPromises()
      wrapper.getComponent(UsageRecordsPanel).vm.$emit('reviewed', row)
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe(path)
      expect(window.history.state).toMatchObject({ current: path, position: 7, other: 'keep' })
      expect(JSON.stringify(window.history.state)).not.toMatch(/session-a|req-user-export|demo-key/)
      wrapper.unmount()
      await router.push(path)
      wrapper = mountUsageView(router)
      await flushPromises()
      expect(wrapper.getComponent(UsageTable).props('expandRowKey')).toBe(43)
      expect(query.mock.lastCall![0].api_key_id).toBe(2)
      wrapper.unmount()
      appStoreState.session = { pending: false, identity: 'session-b' }
      await router.push(path)
      wrapper = mountUsageView(router)
      await flushPromises()
      expect(wrapper.getComponent(UsageTable).props('expandRowKey')).toBe(42)
    } finally {
      wrapper.unmount()
      appStoreState.session = undefined
      window.history.replaceState(saved, '')
    }
  })

  it.each([{ api_key_id: 1 }, { user_id: 77 }, { api_key_id: undefined }, { user_id: undefined }])(
    'rejects a mismatched receipt on return and retries only that record (%o)', async mismatch => {
      const saved = window.history.state
      const path = '/usage?view=records&api_key_id=2&usage_id=42'
      const router = await usageRouter(path)
      const row = { ...usageLog, id: 43, user_id: 41, api_key_id: 2, created_at: new Date(Date.now() - 1000).toISOString() }
      appStoreState.session = { pending: false, identity: 'same-session' }
      window.history.replaceState({ current: path }, '')
      query.mockResolvedValueOnce({ items: [row], total: 1, pages: 1 })
      getById.mockResolvedValueOnce({ ...row, id: 42 }).mockResolvedValueOnce({ ...row, ...mismatch }).mockResolvedValueOnce(row)
      let wrapper = mountUsageView(router)
      try {
        await flushPromises()
        wrapper.getComponent(UsageRecordsPanel).vm.$emit('reviewed', row)
        wrapper.unmount()
        await router.push(path)
        wrapper = mountUsageView(router)
        await flushPromises()
        const table = wrapper.getComponent(UsageTable)
        expect(table.props('data')).toEqual([usageLog])
        expect(table.props('expandRowKey')).toBeUndefined()
        await wrapper.get('[data-testid="retry-request"]').trigger('click')
        await flushPromises()
        expect(getById).toHaveBeenLastCalledWith(43, signalConfig)
        expect(table.props('expandRowKey')).toBe(43)
        expect(query).toHaveBeenCalledTimes(2)
        expect(router.currentRoute.value.fullPath).toBe(path)
      } finally {
        wrapper.unmount()
        appStoreState.session = undefined
        window.history.replaceState(saved, '')
      }
    },
  )

  it('retires the previous key lookup even when the linked usage number stays the same', async () => {
    const path = '/usage?view=records&usage_id=42&api_key_id='
    const router = await usageRouter(path + '1')
    const stale = pendingPage<unknown>()
    const row = { ...usageLog, id: 42, user_id: 41, api_key_id: 2 }
    getById.mockReturnValueOnce(stale.promise).mockResolvedValueOnce(row)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      await router.push(path + '2')
      await flushPromises()
      stale.resolve({ ...row, api_key_id: 1 })
      await flushPromises()
      expect(getById.mock.calls[0][1].signal.aborted).toBe(true)
      expect(wrapper.getComponent(UsageTable).props('data')[0]).toMatchObject({ id: 42, api_key_id: 2 })
    } finally { wrapper.unmount() }
  })

  it('keeps the loaded list through receipt history and reloads when the key changes', async () => {
    const router = await usageRouter('/usage?api_key_id=1')
    query.mockResolvedValueOnce({ items: [{ ...usageLog, user_id: 41, api_key_id: 1 }], total: 1, pages: 1 })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const table = wrapper.getComponent(UsageTable)
      await router.push('/usage?api_key_id=1&view=records&usage_id=1')
      await flushPromises()
      expect(table.props('expandRowKey')).toBe(1)
      router.back()
      await flushPromises()
      expect(table.props('expandRowKey')).toBeUndefined()
      router.forward()
      await flushPromises()
      const [key, model] = wrapper.findAllComponents(Select)
      choose(key, 1)
      choose(model, null)
      await flushPromises()
      expect(table.props('expandRowKey')).toBe(1)
      expect(query).toHaveBeenCalledOnce()
      expect(getById).not.toHaveBeenCalled()

      await router.push('/usage?api_key_id=2&view=records')
      await flushPromises()
      expect(table.props('expandRowKey')).toBeUndefined()
      expect(query).toHaveBeenCalledTimes(2)
      expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 2 }), signalConfig)
    } finally { wrapper.unmount() }
  })

  it.each(['loaded', 'pending'])('clears a %s deep-linked request when filters change', async state => {
    let resolveDetail: ((record: unknown) => void) | undefined
    if (state === 'pending') getById.mockReturnValueOnce(new Promise(resolve => { resolveDetail = resolve }))
    const router = await usageRouter('/usage?view=records&usage_id=42')
    const wrapper = mountUsageView(router)
    await flushPromises()
    const table = wrapper.findComponent(UsageTable)
    if (state === 'loaded') {
      expect(table.props('expandRowKey')).toBe(42)
      expect(table.props('data').map((row: { id: number }) => row.id)).toContain(42)
    }
    const keys = keySelect(wrapper)
    choose(keys, 1)
    await flushPromises()
    if (state === 'pending') expect(getById.mock.calls[0][1].signal.aborted).toBe(true)
    resolveDetail?.({ ...usageLog, id: 42 })
    await flushPromises()
    expect(router.currentRoute.value.query.usage_id).toBeUndefined()
    expect(router.currentRoute.value.query.api_key_id).toBe('1')
    expect(table.props('expandRowKey')).toBeUndefined()
    expect(table.props('data').map((row: { id: number }) => row.id)).toEqual([usageLog.id])
    expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 1 }), expect.anything())
    expect(getById).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('keeps current error results when an older filter request finishes last', async () => {
    let oldResolve!: (result: unknown) => void
    let newResolve!: (result: unknown) => void
    listMyErrorRequests.mockReturnValueOnce(new Promise(resolve => oldResolve=resolve)).mockReturnValueOnce(new Promise(resolve => newResolve=resolve))
    const wrapper=mountUsageView(); await flushPromises()
    await wrapper.get('[data-testid="open-errors"]').trigger('click')
    const status = wrapper.findAllComponents(Select).find(select =>
      (select.props('options') as SelectOption[]).some(option => option.value === 502)
    )!
    status.vm.$emit('update:modelValue', 502)
    await flushPromises()
    expect(listMyErrorRequests).toHaveBeenLastCalledWith(expect.objectContaining({ status_code: 502 }), signalConfig)
    newResolve({items:[{id:2,model:'latest'}],total:1}); await flushPromises()
    oldResolve({items:[{id:1,model:'obsolete'}],total:10}); await flushPromises()
    expect(wrapper.getComponent(UserErrorRequestsTable).props('rows')).toEqual([{id:2,model:'latest'}])
    wrapper.unmount()
  })
  it('loads Spectrum groups on expansion and retries them independently of the visible analysis', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = await usageRouter('/usage?view=analysis&api_key_id=2')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(getDashboardSnapshotV2).toHaveBeenCalledOnce()
      expect(getDashboardSnapshotV2.mock.calls[0][0]).toMatchObject({ include_trend: true, include_group_stats: false })
      const details = wrapper.get('.usage-distribution')
      const toggle = async (groups: boolean) => {
        await wrapper.get('.usage-by').setValue(groups ? 'groups' : 'models')
        await flushPromises()
      }
      getDashboardSnapshotV2.mockRejectedValueOnce(new Error('groups unavailable'))
      await toggle(true)
      expect(wrapper.find('.usage-chart [role="alert"]').exists()).toBe(false)
      await details.get('[role="alert"] button').trigger('click')
      await flushPromises()
      expect(details.find('[role="alert"]').exists()).toBe(false)
      await toggle(false)
      await toggle(true)
      expect(getDashboardSnapshotV2).toHaveBeenCalledTimes(3)
      for (const [params] of getDashboardSnapshotV2.mock.calls.slice(1)) {
        expect(params).toMatchObject({ api_key_id: 2, include_trend: false, include_model_stats: false, include_group_stats: true })
      }
      expect(getStats).toHaveBeenCalledOnce()
      expect(getDashboardModels).toHaveBeenCalledOnce()
    } finally { wrapper.unmount() }
  })

  it('stops a collapsed group query and keeps the completed empty result on reopen', async () => {
    const router = await usageRouter('/usage?view=analysis')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const details = wrapper.get('.usage-distribution')
      const toggle = async (groups: boolean) => {
        await wrapper.get('.usage-by').setValue(groups ? 'groups' : 'models')
        await flushPromises()
      }
      const pending = pendingPage()
      getDashboardSnapshotV2.mockReturnValueOnce(pending.promise)
      await toggle(true)
      const refresh = wrapper.get('.refresh-button')
      expect(refresh.attributes('disabled')).toBeDefined()
      await toggle(false)
      expect(getDashboardSnapshotV2.mock.calls[1][1].signal.aborted).toBe(true)
      expect(refresh.attributes('disabled')).toBeUndefined()
      await toggle(true)
      pending.reject(new Error('late group failure'))
      await toggle(false)
      await toggle(true)
      expect(getDashboardSnapshotV2).toHaveBeenCalledTimes(3)
      expect(details.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('discards a late group failure after the selected key changes', async () => {
    const router = await usageRouter('/usage?view=analysis&api_key_id=1')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const previous = pendingPage()
      getDashboardSnapshotV2.mockReturnValueOnce(previous.promise)
      await wrapper.get('.usage-by').setValue('groups')
      await flushPromises()
      const [params, config] = getDashboardSnapshotV2.mock.calls[1]
      expect(params).toMatchObject({ api_key_id: 1, include_trend: false, include_group_stats: true })
      choose(keySelect(wrapper), 2)
      await flushPromises()
      expect(router.currentRoute.value.query).toMatchObject({ api_key_id: '2', breakdown: 'groups' })
      expect(config.signal.aborted).toBe(true)
      expect(getDashboardSnapshotV2).toHaveBeenLastCalledWith(expect.objectContaining({
        api_key_id: 2, include_trend: false, include_group_stats: true,
      }), signalConfig)
      previous.reject(new Error('old key'))
      await flushPromises()
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it.each(['unavailable', 'incomplete', 'actual_cost', 'requests', 'total_tokens'])('retains Spectrum readings and disclosures on refresh failure (%s) and retries only the failed section', async failure => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = await usageRouter('/usage?view=analysis&api_key_id=2&start_date=2026-03-01&end_date=2026-03-08')
    const point = { date: '2026-03-08', requests: 1, total_tokens: 30, actual_cost: 0.08 }
    getDashboardSnapshotV2.mockResolvedValueOnce({ trend: [point] }).mockResolvedValueOnce({ groups: [{ ...point, group_id: 1 }] })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      await wrapper.get('.usage-by').setValue('groups')
      await flushPromises()
      const trend = wrapper.get('.usage-plot').element
      const group = wrapper.get('.usage-ranking').element
      const pending = pendingPage<unknown>()
      for (const request of [getDashboardModels, getStats, getDashboardSnapshotV2]) request.mockReturnValueOnce(pending.promise)
      getDashboardSnapshotV2.mockReturnValueOnce(pending.promise)
      const refresh = wrapper.get('.refresh-button')
      await refresh.trigger('click')
      await flushPromises()
      expect(refresh.attributes('disabled')).toBeDefined()
      expect(wrapper.get('.usage-plot').element).toBe(trend)
      expect(wrapper.get('.usage-ranking').element).toBe(group)
      expect(wrapper.get('.usage-ranking').text()).toContain('#1')
      expect(wrapper.get('.usage-metrics [data-metric="actual_cost"] strong').text()).toBe('$0.08')
      if (failure === 'unavailable') pending.reject(new Error('slow refresh failed'))
      else if (failure === 'incomplete') pending.resolve({ total_requests: 1, total_tokens: 30, groups: null })
      else {
        const partial = { ...point, [failure]: undefined }
        pending.resolve({ trend: [partial], groups: [{ ...partial, group_id: 1 }], models: [{ ...partial, model: 'gpt-5.4' }] })
      }
      await flushPromises()
      expect(wrapper.get('.usage-plot').element).toBe(trend)
      expect(wrapper.get('.usage-ranking').element).toBe(group)
      expect(wrapper.get('.usage-ranking').text()).toContain('#1')
      expect(wrapper.get('.usage-metrics [data-metric="actual_cost"] strong').text()).toBe('$0.08')
      const failed = wrapper.findAll('[role="alert"]')
      expect(failed).toHaveLength(3)
      for (const notice of failed) expect(notice.text()).toContain(consoleUiMessages('en').refreshFailed)
      getStats.mockResolvedValueOnce({ total_requests: 0, total_tokens: 0, total_actual_cost: 0 })
      await wrapper.get('.usage-metrics + [role="alert"] button').trigger('click')
      await flushPromises()
      expect(wrapper.get('.usage-metrics [data-metric="actual_cost"] strong').text()).toBe('$0.00')
      expect(getStats).toHaveBeenCalledTimes(3)
      expect(getDashboardModels).toHaveBeenCalledTimes(2)
      expect(getDashboardSnapshotV2).toHaveBeenCalledTimes(4)
      choosePeriod(wrapper, 'last24Hours')
      await flushPromises()
      expect(wrapper.find('.usage-plot').exists()).toBe(false)
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('keeps a tiny positive debit distinct from zero across analysis readings', async () => {
    const router = await usageRouter('/usage?view=analysis')
    const point = { date: '2026-03-08', requests: 1, total_tokens: 1, actual_cost: 1e-9 }
    getStats.mockResolvedValueOnce({ total_requests: point.requests, total_tokens: point.total_tokens, total_actual_cost: point.actual_cost })
    getDashboardModels.mockResolvedValueOnce({ models: [{ ...point, model: 'tiny' }] })
    getDashboardSnapshotV2.mockResolvedValueOnce({ trend: [point] })
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(wrapper.get('[data-testid=metric-actual_cost]').attributes('aria-checked')).toBe('true')
      for (const selector of ['.usage-metrics [data-metric="actual_cost"] strong', '.usage-reading', '.usage-rank-value']) {
        expect(wrapper.get(selector).text()).toBe('<$0.00000001')
      }
    } finally { wrapper.unmount() }
  })

  it('shows an analysis error and reloads the real endpoints on retry', async () => {
    vi.spyOn(console,'error').mockImplementation(()=>{})
    getStats.mockRejectedValueOnce(new Error('unavailable'))
    const router = await usageRouter('/usage?view=analysis')
    const wrapper=mountUsageView(router); await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    await wrapper.find('[role="alert"] button').trigger('click'); await flushPromises()
    expect(getStats).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('keeps totals and a slow snapshot when retrying failed models', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = await usageRouter('/usage?view=analysis&api_key_id=2')
    let finishSnapshot!: (snapshot: { trend: []; groups: [] }) => void
    getDashboardSnapshotV2.mockReturnValueOnce(new Promise(resolve => { finishSnapshot = resolve }))
    getDashboardModels.mockRejectedValueOnce(new Error('models unavailable'))
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const originalQuery = router.currentRoute.value.fullPath
      const listCalls = query.mock.calls.length
      await wrapper.get('[role="alert"] button').trigger('click')
      await flushPromises()
      expect(getDashboardModels).toHaveBeenCalledTimes(2)
      expect(getDashboardModels.mock.calls[1][0]).toEqual(getDashboardModels.mock.calls[0][0])
      expect(getStats).toHaveBeenCalledOnce()
      expect(getDashboardSnapshotV2).toHaveBeenCalledOnce()
      expect(getDashboardSnapshotV2.mock.calls[0][1].signal.aborted).toBe(false)
      expect(query).toHaveBeenCalledTimes(listCalls)
      expect(router.currentRoute.value.fullPath).toBe(originalQuery)
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      finishSnapshot({ trend: [], groups: [] })
      await flushPromises()
      expect(wrapper.get('.usage-chart').attributes('aria-busy')).toBe('false')
      expect(wrapper.get('.usage-ranking').text()).toContain('gpt-5.4')
    } finally {
      wrapper.unmount()
    }
  })

  it.each(['classic', 'prism'])('aborts old %s aggregates when filtering and ignores late failures', async appearance => {
    const router = await usageRouter(`/usage?appearance=${appearance}&view=analysis`)
    const previous = pendingPage()
    for (const request of [getStats, getDashboardModels, getDashboardSnapshotV2]) request.mockReturnValueOnce(previous.promise)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const key = wrapper.findAllComponents(Select).find(select => select.attributes('aria-label') === 'API Key')!
      choose(key, 2)
      await flushPromises()
      for (const request of [getStats, getDashboardModels, getDashboardSnapshotV2]) {
        expect(request).toHaveBeenCalledTimes(2)
        expect(request.mock.calls[0].at(-1).signal?.aborted).toBe(true)
        expect(request.mock.calls[1].at(-1).signal?.aborted).toBe(false)
        expect(request.mock.calls[1][0]).toMatchObject({ api_key_id: 2 })
      }
      previous.reject(new Error('superseded filters'))
      await flushPromises()
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(showError).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
    }
  })

  it.each(['[data-testid="open-usage"]', '.usage-ranking button', '.usage-day-open'])('keeps the matching analysis while revalidating after a drill-down from %s', async selector => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = await usageRouter('/usage?view=analysis&start_date=2026-03-01&end_date=2026-03-08&api_key_id=2')
    const point = { date: '2026-03-08', requests: 1, total_tokens: 30, actual_cost: 0.08 }
    getDashboardSnapshotV2.mockResolvedValue({ trend: [point] })
    const wrapper = mountUsageView(router)
    const cost = '.usage-metrics [data-metric="actual_cost"]'
    try {
      await flushPromises()
      await wrapper.get('[data-testid=metric-total_tokens]').trigger('click')
      await wrapper.get('[data-testid=metric-actual_cost]').trigger('click')
      if (selector === '[data-testid="open-usage"]') {
        wrapper.findAllComponents(Select)[0].vm.$emit('update:modelValue', null)
        await flushPromises()
      }
      await wrapper.get(selector).trigger('click')
      await flushPromises()
      expect(wrapper.getComponent(UsageTable).props('data')).toEqual([usageLog])
      const refresh = pendingPage<unknown>()
      const requests = [getStats, getDashboardModels, getDashboardSnapshotV2]
      for (const request of requests) request.mockClear().mockReturnValueOnce(refresh.promise)
      router.back()
      await flushPromises()
      expect(wrapper.get('.usage-metrics').attributes('aria-busy')).toBe('true')
      expect(wrapper.get(`${cost} strong`).text()).toBe('$0.08')
      expect(wrapper.find('.usage-chart-head [role="status"]').exists()).toBe(true)
      expect(wrapper.get('[data-testid=metric-actual_cost]').attributes('aria-checked')).toBe('true')
      expect(wrapper.get('.usage-reading').text()).toContain('$0.08')
      expect(wrapper.get('.usage-ranking').text()).toContain('gpt-5.4')
      refresh.reject(new Error('temporary outage'))
      await flushPromises()
      expect(wrapper.find('.usage-chart-head [role="status"]').exists()).toBe(false)
      const alerts = wrapper.findAll('[role="alert"]')
      expect(alerts).toHaveLength(3)
      for (const alert of alerts) expect(alert.text()).toContain(consoleUiMessages('en').refreshFailed)
      getStats.mockResolvedValueOnce({ total_actual_cost: 0, total_requests: 0, total_tokens: 0 })
      await wrapper.get('.usage-metrics + [role="alert"] button').trigger('click')
      await flushPromises()
      expect(wrapper.get(`${cost} strong`).text()).toBe('$0.00')
      expect(requests.map(request => request.mock.calls.length)).toEqual([2, 1, 1])
    } finally { wrapper.unmount() }
  })

  it('keeps drill-down data out of unrelated record filters and analysis results', async () => {
    const range = 'start_date=2026-03-01&end_date=2026-03-08'
    const router = await usageRouter(`/usage?${range}&view=analysis&api_key_id=2`)
    const wrapper = mountUsageView(router)
    const pending = pendingPage<unknown>()
    try {
      await flushPromises()
      await router.push(`/usage?${range}&view=records&api_key_id=1`)
      await flushPromises()
      expect(wrapper.findAllComponents(Select)[1].props('options')).toEqual([{ label: 'All models', value: null }])
      for (const request of [getStats, getDashboardModels, getDashboardSnapshotV2]) request.mockReturnValueOnce(pending.promise)
      await wrapper.get('[data-testid="open-analysis"]').trigger('click')
      await flushPromises()
      expect(wrapper.get('.usage-metrics [data-metric="actual_cost"] strong').text()).toBe('—')
      expect(wrapper.find('.usage-ranking').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      pending.resolve({})
    }
  })

  it('stops pending Spectrum records and analytics when switching views in the same component', async () => {
    const router = await usageRouter('/usage?view=records')
    const records = pendingPage()
    const aggregates = pendingPage()
    query.mockReturnValueOnce(records.promise)
    for (const request of [getStats, getDashboardModels, getDashboardSnapshotV2]) request.mockReturnValueOnce(aggregates.promise)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      await wrapper.get('[data-testid="open-analysis"]').trigger('click')
      await flushPromises()
      expect(query.mock.calls[0][1].signal.aborted).toBe(true)
      records.reject(new Error('late list error'))
      await wrapper.get('[data-testid="open-usage"]').trigger('click')
      await flushPromises()
      for (const request of [getStats, getDashboardModels, getDashboardSnapshotV2]) {
        expect(request).toHaveBeenCalledOnce()
        expect(request.mock.calls[0].at(-1).signal.aborted).toBe(true)
      }
      aggregates.reject(new Error('late analysis error'))
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(wrapper.getComponent(UsageTable).props('data')).toEqual([usageLog])
    } finally {
      wrapper.unmount()
    }
  })

  it('opens a direct API guide link without loading records and restores the guide on back', async () => {
    const router = await usageRouter('/usage?tab=api')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      expect(wrapper.getComponent(UsageApiGuide).exists()).toBe(true)
      expect(query).not.toHaveBeenCalled()
      expect(listMyErrorRequests).not.toHaveBeenCalled()
      await wrapper.get('[data-testid="open-usage"]').trigger('click')
      await flushPromises()
      expect(query).toHaveBeenCalledTimes(1)
      router.back()
      await flushPromises()
      expect(wrapper.getComponent(UsageApiGuide).exists()).toBe(true)
      expect(query).toHaveBeenCalledTimes(1)
    } finally {
      wrapper.unmount()
    }
  })

  it.each([
    { enabled: true, simple: false, visible: true },
    { enabled: false, simple: false, visible: false },
    { enabled: true, simple: true, visible: false },
  ])('gates the team shortcut and keeps export exclusive to records ($enabled, $simple)', async ({ enabled, simple, visible }) => {
    appStoreState.isSimpleMode = simple
    appStoreState.cachedPublicSettings.teams_enabled = enabled
    const router = await usageRouter('/usage')
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      const menu = await openTools(wrapper)
      expect(menu.find('[data-testid="export-csv"]').exists()).toBe(false)
      const team = menu.find('[data-testid="team-usage-shortcut"]')
      expect(team.exists()).toBe(visible)
      if (visible) {
        await team.trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.fullPath).toBe('/teams?tab=usage')
        expect(document.querySelector('.more-actions-panel')).toBeNull()
      }
    } finally { wrapper.unmount() }
  })

  it.each([false, true])('opens the API guide from the tools menu without loading data (admin=%s)', async (admin) => {
    appStoreState.isAdmin = admin
    const wrapper = mountUsageView()
    await flushPromises()
    const tabs = recordActions(wrapper)
    expect(wrapper.findAll('[role="radio"]').map(button => button.text())).toEqual(['Analysis', 'Requests', 'Failures'])
    expect(wrapper.find('[data-testid="open-api"]').exists()).toBe(false)
    const badge = wrapper.findComponent(NewFeatureBadge)
    expect(badge.exists()).toBe(admin)
    if (admin) expect(badge.props()).toMatchObject({ noticeId: NEW_FEATURE_NOTICES.usageRecordsApi, userId: 41 })
    const calls = query.mock.calls.length
    const statCalls = getStats.mock.calls.length
    await openGuide(wrapper)
    expect(wrapper.findComponent(UsageApiGuide).exists()).toBe(true)
    expect(wrapper.findComponent(UsageTable).exists()).toBe(false)
    expect(wrapper.findComponent(DateRangePicker).exists()).toBe(false)

    expect(wrapper.text()).not.toContain('Export CSV')
    expect(query).toHaveBeenCalledTimes(calls)
    expect(getStats).toHaveBeenCalledTimes(statCalls)
    await tabs[0].trigger('click')
    expect(wrapper.findComponent(UsageTable).exists()).toBe(true)
    wrapper.unmount()
  })

  it('stops pending pagination and ignores stale errors when the guide opens', async () => {
    let finishKeys!: (page: unknown) => void
    let failLogs!: (reason: Error) => void
    let failErrors!: (reason: Error) => void
    list.mockReturnValueOnce(new Promise(resolve => { finishKeys = resolve }))
    query.mockReturnValueOnce(new Promise((_, reject) => { failLogs = reject }))
    listMyErrorRequests.mockReturnValueOnce(new Promise((_, reject) => { failErrors = reject }))
    const wrapper = mountUsageView()
    wrapper.findAllComponents(Select)[0].vm.$emit('open')
    const tabs = recordActions(wrapper)
    await flushPromises()
    expect(query.mock.calls[0][1].signal.aborted).toBe(false)
    await tabs[1].trigger('click')
    expect(query.mock.calls[0][1].signal.aborted).toBe(true)
    await openGuide(wrapper)
    expect(wrapper.findComponent(UsageApiGuide).exists()).toBe(true)
    expect(list.mock.calls[0][3].signal.aborted).toBe(true)
    expect(listMyErrorRequests.mock.calls[0][1].signal.aborted).toBe(true)
    finishKeys({ items: [{ id: 1 }], pages: 3 })
    failLogs(new Error('old usage request'))
    failErrors(new Error('old error request'))
    await flushPromises()
    expect(list).toHaveBeenCalledTimes(1)
    expect(showError).not.toHaveBeenCalled()
    await tabs[0].trigger('click')
    await flushPromises()
    expect(query).toHaveBeenCalledTimes(2)
    expect(wrapper.findComponent(UsageTable).exists()).toBe(true)
    wrapper.unmount()
  })

  it.each(['success', 'failure'])('clears an in-flight usage append and reloads the filtered list from page one (%s)', async outcome => {
    const page1 = { items: [{ ...usageLog, id: 1 }], pages: 2, total: 51 }
    const fresh = { items: [{ ...usageLog, id: 21 }], pages: 1, total: 1 }
    const stale = pendingPage()
    const reload = pendingPage()
    query.mockResolvedValue(page1)
    const wrapper = mountUsageView()
    const [usage] = recordActions(wrapper)
    const table = () => wrapper.getComponent(UsageTable)
    try {
      await flushPromises()
      query.mockClear()
      const keys = keySelect(wrapper)
      choose(keys, 1)
      await flushPromises()
      expect(table().props()).toMatchObject({ data: page1.items, loading: false })
      const sentinel = wrapper.getComponent(InfiniteListSentinel)
      expect(sentinel.props('hasMore')).toBe(true)
      query.mockReturnValueOnce(stale.promise).mockReturnValueOnce(reload.promise)
      await sentinel.get('button').trigger('click')
      await openGuide(wrapper)
      expect(query.mock.calls[1][1].signal.aborted).toBe(true)
      await usage.trigger('click')
      await flushPromises()
      const params = query.mock.calls.map(([request]) => request)
      expect(params.map(request => request.page)).toEqual([1, 2, 1])
      expect(params[1]).toMatchObject({ api_key_id: 1, page: 2 })
      expect(params[2]).toEqual(params[0])
      expect(table().props()).toMatchObject({ data: [], loading: true })
      stale.resolve({ items: [{ id: 99 }], total: 99 })
      await flushPromises()
      expect(table().props()).toMatchObject({ data: [], loading: true })

      if (outcome === 'success') {
        reload.resolve(fresh)
        await flushPromises()
        expect(wrapper.getComponent(InfiniteListSentinel).props('hasMore')).toBe(false)
        expect(table().props()).toMatchObject({ data: fresh.items, loading: false })
        expect(showError).not.toHaveBeenCalled()
      } else {
        reload.reject(new Error('usage unavailable'))
        await flushPromises()
        expect(wrapper.getComponent(InfiniteListSentinel).props('error')).toEqual(new Error('usage unavailable'))
        expect(table().props()).toMatchObject({ data: [], loading: false, error: new Error('usage unavailable') })
        expect(showError).not.toHaveBeenCalled()
      }
    } finally {
      wrapper.unmount()
    }
  })

  it.each([
    { path: 'directly', viaUsage: false },
    { path: 'through usage details', viaUsage: true },
  ] as const)('restarts the error list after canceling an append and returning from the guide $path', async ({ viaUsage }) => {
    const page = (id: number) => ({ items: [{ id }], pages: 2, total: 60 })
    let finishStale!: (response: ReturnType<typeof page>) => void
    let finishCurrent!: (response: ReturnType<typeof page>) => void
    listMyErrorRequests
      .mockResolvedValueOnce(page(1))
      .mockReturnValueOnce(new Promise(resolve => { finishStale = resolve }))
      .mockReturnValueOnce(new Promise(resolve => { finishCurrent = resolve }))
    const wrapper = mountUsageView()
    const [usage, errors] = recordActions(wrapper)
    const table = () => wrapper.getComponent(UserErrorRequestsTable)
    try {
      await errors.trigger('click')
      await flushPromises()
      expect(table().props()).toMatchObject({ hasMore: true, rows: [{ id: 1 }], loading: false })
      table().vm.$emit('load-more')
      await flushPromises()
      await openGuide(wrapper)
      expect(listMyErrorRequests.mock.calls[1][1].signal.aborted).toBe(true)
      if (viaUsage) await usage.trigger('click')
      await errors.trigger('click')
      await flushPromises()
      expect(listMyErrorRequests.mock.calls.map(([params]) => params.page)).toEqual([1, 2, 1])
      expect(table().props()).toMatchObject({ rows: [], loading: true })
      finishStale(page(99))
      await flushPromises()
      expect(table().props()).toMatchObject({ rows: [], loading: true })
      finishCurrent(page(21))
      await flushPromises()
      expect(table().props()).toMatchObject({ rows: [{ id: 21 }], hasMore: true, loading: false })
    } finally {
      wrapper.unmount()
    }
  })

  it('keeps the selected error filter when an old response arrives after the reload', async () => {
    let finishStale!: (result: { items: { id: number }[]; total: number }) => void
    listMyErrorRequests
      .mockResolvedValueOnce({ items: [{ id: 1 }], total: 1 })
      .mockReturnValueOnce(new Promise(resolve => { finishStale = resolve }))
      .mockResolvedValueOnce({ items: [{ id: 3 }], total: 1 })
    const wrapper = mountUsageView()
    const [usage, errors] = recordActions(wrapper)
    try {
      await errors.trigger('click')
      const status = wrapper.findAllComponents(Select).find(select =>
        (select.props('options') as SelectOption[]).some(option => option.value === 502)
      )!
      choose(status, 502)
      await flushPromises()
      await usage.trigger('click')
      expect(listMyErrorRequests.mock.calls[1][1].signal.aborted).toBe(true)
      await openGuide(wrapper)
      await errors.trigger('click')
      await nextTick()
      expect(listMyErrorRequests.mock.calls.map(([params]) => params.status_code)).toEqual([undefined, 502, 502])
      finishStale({ items: [{ id: 2 }], total: 1 })
      await flushPromises()
      expect(wrapper.getComponent(UserErrorRequestsTable).props()).toMatchObject({ rows: [{ id: 3 }], loading: false })
    } finally {
      wrapper.unmount()
    }
  })

  it.each(['resolve', 'reject'])('aborts the error request on unmount and ignores a late %s', async outcome => {
    const pending = pendingPage()
    const httpGet = vi.spyOn(apiClient, 'get').mockReturnValueOnce(pending.promise.then(data => ({ data })))
    listMyErrorRequests.mockImplementationOnce(requestUserErrors)
    const wrapper = mountUsageView()
    const errors = wrapper.getComponent(UsageRecordsPanel).props('errors')
    let signal: AbortSignal
    try {
      await wrapper.get('[data-testid="open-errors"]').trigger('click')
      signal = listMyErrorRequests.mock.calls[0][1].signal
      expect(httpGet).toHaveBeenCalledWith('/usage/errors', { params: expect.objectContaining({ page: 1 }), signal })
      expect(signal.aborted).toBe(false)
    } finally {
      wrapper.unmount()
      httpGet.mockRestore()
    }
    expect(signal.aborted).toBe(true)
    const snapshot = { errorLoading: errors.loading, errorRows: errors.items }
    if (outcome === 'resolve') pending.resolve({ items: [{ id: 99 }], total: 99 })
    else pending.reject(new Error('late error'))
    await flushPromises()
    expect(errors.loading).toBe(snapshot.errorLoading)
    expect(errors.items).toBe(snapshot.errorRows)
    expect(showError).not.toHaveBeenCalled()
  })

  it('scrolls the tab row into view after rendering the guide only', async () => {
    const wrapper = mountUsageView()
    const [usage, errors] = recordActions(wrapper)
    const row = wrapper.get('.usage-tabs').element
    const scrollIntoView = vi.fn(() => {
      expect(wrapper.findComponent(UsageApiGuide).exists()).toBe(true)
      expect(wrapper.findComponent(DateRangePicker).exists()).toBe(false)
    })
    row.scrollIntoView = scrollIntoView
    try {
      await errors.trigger('click')
      await usage.trigger('click')
      expect(scrollIntoView).not.toHaveBeenCalled()
      await openGuide(wrapper)
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      await errors.trigger('click')
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
    } finally {
      wrapper.unmount()
    }
  })

  it('clears Spectrum totals on filter changes, retries failed totals and shows an actual zero', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    getStats.mockResolvedValueOnce({ total_actual_cost: .00000014, total_tokens: 1, total_requests: 1 })
    const router = await usageRouter('/usage?view=analysis')
    const wrapper = mountUsageView(router)
    try {
      const amount = () => wrapper.get('.usage-metrics [data-metric="actual_cost"] strong').text()
      await vi.dynamicImportSettled()
      await flushPromises()
      expect(amount()).toBe('$0.00000014')
      let fail!: (error: Error) => void
      getStats.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
      const key = keySelect(wrapper)
      choose(key, 1)
      await flushPromises()
      expect(amount()).toBe('—')
      expect(wrapper.find('.usage-plot').exists()).toBe(false)
      fail(new Error('timeout'))
      await flushPromises()
      expect(amount()).toBe('—')
      getStats.mockResolvedValueOnce({ total_requests: 0, total_tokens: 0, total_actual_cost: 0 })
      await wrapper.get('.usage-problem [type="button"]').trigger('click')
      await flushPromises()
      expect(getStats).toHaveBeenLastCalledWith(expect.objectContaining({ api_key_id: 1 }), undefined, signalConfig)
      expect(amount()).toBe('$0.00')
      expect(wrapper.find('.usage-problem').exists()).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })

  it('only accepts the current error page response and loading state', async () => {
    const wrapper = mountUsageView()
    await flushPromises()
    let resolveFirst!: (result: unknown) => void
    let rejectSecond!: (error: Error) => void
    let resolveLatest!: (result: unknown) => void
    listMyErrorRequests
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve }))
      .mockReturnValueOnce(new Promise((_, reject) => { rejectSecond = reject }))
      .mockReturnValueOnce(new Promise((resolve) => { resolveLatest = resolve }))
    await wrapper.get('[data-testid="open-errors"]').trigger('click')
    const table = wrapper.getComponent({ name: 'UserErrorRequestsTable' })
    const keys = keySelect(wrapper)
    for (const key of [1, 2]) {
      choose(keys, key)
      await flushPromises()
    }
    rejectSecond(new Error('obsolete request'))
    await flushPromises()
    expect(table.props('loading')).toBe(true)
    expect(showError).not.toHaveBeenCalled()

    resolveLatest({ items: [{ id: 3 }], total: 55 })
    await flushPromises()
    resolveFirst({ items: [{ id: 1 }], total: 10 })
    await flushPromises()
    expect(table.props()).toMatchObject({ rows: [{ id: 3 }], hasMore: true, loading: false })
    wrapper.unmount()
  })

  it('includes API keys after the first page in both record filters and queries by the selected key', async () => {
    const firstPageKeys = Array.from({ length: 100 }, (_, index) => ({
      id: index + 1,
      name: `key-${index + 1}`,
    }))
    const laterKey = { id: 101, name: 'key-from-second-page' }
    list
      .mockResolvedValueOnce({ items: firstPageKeys, total: 101, page: 1, page_size: 100, pages: 2 })
      .mockResolvedValueOnce({ items: [laterKey], total: 101, page: 2, page_size: 100, pages: 2 })

    const wrapper = mountUsageView()
    await flushPromises()
    const filters = wrapper.get('.usage-filters')
    const usageKeySelect = keySelect(filters)
    usageKeySelect.vm.$emit('open')
    await flushPromises()

    expect(list.mock.calls.map(([page, size]) => [page, size])).toEqual([[1, 100], [2, 100]])
    expect(usageKeySelect.props('options')).toHaveLength(102)
    expect(usageKeySelect.props('options')).toContainEqual({ value: laterKey.id, label: laterKey.name })

    query.mockClear()
    choose(usageKeySelect, laterKey.id)
    await flushPromises()

    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ api_key_id: laterKey.id, page: 1 }),
      expect.anything()
    )

    await wrapper.get('[data-testid="open-errors"]').trigger('click')
    await flushPromises()

    const errorKeySelect = keySelect(wrapper)
    expect(errorKeySelect.props('options')).toHaveLength(102)
    expect(errorKeySelect.props('options')).toContainEqual({ value: laterKey.id, label: laterKey.name })
    expect(listMyErrorRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ api_key_id: laterKey.id, page: 1 }), signalConfig
    )

    listMyErrorRequests.mockClear()
    choose(errorKeySelect, laterKey.id)
    await flushPromises()
    expect(listMyErrorRequests).not.toHaveBeenCalled()

    errorKeySelect.vm.$emit('update:modelValue', null)
    await flushPromises()
    expect(listMyErrorRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ api_key_id: undefined, page: 1 }), signalConfig
    )
    errorKeySelect.vm.$emit('update:modelValue', laterKey.id)
    await flushPromises()
    expect(listMyErrorRequests).toHaveBeenLastCalledWith(
      expect.objectContaining({ api_key_id: laterKey.id, page: 1 }), signalConfig
    )
    expect(list).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('does not request another API key page when the user has no keys', async () => {
    list.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100, pages: 0 })

    const wrapper = mountUsageView()
    await flushPromises()
    const keys = keySelect(wrapper)
    keys.vm.$emit('open')
    await flushPromises()

    expect(list.mock.calls.map(([page, size]) => [page, size])).toEqual([[1, 100]])
    expect(keys.props('options')).toEqual([{ value: null, label: 'All API Keys' }])
    wrapper.unmount()
  })

  it('stops loading API keys when a later page is empty despite an outdated page count', async () => {
    const firstPageKeys = Array.from({ length: 100 }, (_, index) => ({
      id: index + 1,
      name: `key-${index + 1}`,
    }))
    list
      .mockResolvedValueOnce({ items: firstPageKeys, total: 201, page: 1, page_size: 100, pages: 3 })
      .mockResolvedValueOnce({ items: [], total: 201, page: 2, page_size: 100, pages: 3 })

    const wrapper = mountUsageView()
    await flushPromises()
    const keys = keySelect(wrapper)
    keys.vm.$emit('open')
    await flushPromises()

    expect(list.mock.calls.map(([page, size]) => [page, size])).toEqual([[1, 100], [2, 100]])
    expect(keys.props('options')).toHaveLength(101)
    expect(keys.props('options')).toContainEqual({ value: 100, label: 'key-100' })
    wrapper.unmount()
  })

  it.each(['records', 'analysis'])('applies and resets the compaction filter only for visible %s queries', async view => {
    const router = await usageRouter(`/usage?view=${view}`)
    const wrapper = mountUsageView(router)
    try {
      await flushPromises()
      await wrapper.get('.filter-bar-toggle').trigger('click')
      const compaction = compactionFilter(wrapper)
      expect(compaction.attributes('aria-label')).toBe('Request Kind')
      expect(Array.from(compaction.element.options, option => [option.value, option.label])).toEqual([
        ['', 'All Requests'], ['true', 'Compaction Only'], ['false', 'Exclude compaction'],
      ])
      for (const value of [true, null]) {
        for (const request of [query, getStats, getDashboardModels, getDashboardSnapshotV2]) request.mockClear()
        if (value) await compaction.setValue('true')
        else await wrapper.get('.filter-bar-actions button').trigger('click')
        await flushPromises()
        const params = expect.objectContaining({ native_compaction_v2: value })
        expect(compaction.element.value).toBe(value ? 'true' : '')
        if (view === 'records') {
          expect(query).toHaveBeenCalledWith(params, signalConfig)
          expect(getDashboardModels).not.toHaveBeenCalled()
          expect(getStats).not.toHaveBeenCalled()
          expect(getDashboardSnapshotV2).not.toHaveBeenCalled()
        } else {
          expect(query).not.toHaveBeenCalled()
          expect(getDashboardModels).toHaveBeenCalledWith(params, signalConfig)
          expect(getStats).toHaveBeenCalledWith(params, undefined, signalConfig)
          expect(getDashboardSnapshotV2).toHaveBeenCalledWith(params, signalConfig)
        }
      }
    } finally { wrapper.unmount() }
  })

  describe('CSV export', () => {
    const originalCreateObjectURL = window.URL.createObjectURL
    const originalRevokeObjectURL = window.URL.revokeObjectURL
    let csvContent = ''
    let clickSpy: MockInstance

    beforeEach(() => {
      csvContent = ''
      const OriginalBlob = globalThis.Blob
      vi.stubGlobal('Blob', vi.fn((parts: BlobPart[], options?: BlobPropertyBag) => {
        csvContent = parts.map((part) => String(part)).join('')
        return new OriginalBlob(parts, options)
      }))
      window.URL.createObjectURL = vi.fn(() => 'blob:usage-export')
      window.URL.revokeObjectURL = vi.fn()
      clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    })

    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
      window.URL.createObjectURL = originalCreateObjectURL
      window.URL.revokeObjectURL = originalRevokeObjectURL
      clickSpy.mockRestore()
    })

    it('exports csv with current filters and without admin-only fields', async () => {
      query.mockResolvedValue({ items: [{ ...usageLog, actual_cost: 0.001953125 }], total: 1, pages: 1 })
      const wrapper = mountUsageView()
      await flushPromises()
      await wrapper.get('.filter-bar-toggle').trigger('click')
      await compactionFilter(wrapper).setValue('true')
      await flushPromises()

      await startExport(wrapper)
      await flushPromises()

      expect(window.URL.createObjectURL).toHaveBeenCalled()
      const { start_date, end_date } = query.mock.calls[0][0]
      expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ start_date, end_date })
      expect((clickSpy.mock.contexts[0] as HTMLAnchorElement).download).not.toContain(':')
      expect(query).toHaveBeenCalledWith(expect.objectContaining({
        page_size: EXPORT_PAGE_SIZE,
        sort_by: 'created_at',
        sort_order: 'desc',
        native_compaction_v2: true,
      }), expect.objectContaining({ signal: expect.any(AbortSignal) }))
      expect(clickSpy).toHaveBeenCalled()
      expect(showSuccess).toHaveBeenCalled()
      expect(csvContent.startsWith('\uFEFF')).toBe(true)
      expect(csvContent.slice(1)).toBe([
        'Time,API Key Name,Model,Reasoning Effort,Inbound Endpoint,IP Address,Type,Billing Mode,Input Tokens,Output Tokens,Cache Read Tokens,Cache Creation Tokens,Rate Multiplier,Billed Cost,Original Cost,First Token (ms),Duration (ms)',
        '2026-03-08T00:00:00Z,demo-key,gpt-5.4,-,,203.0.113.10,Sync,Token,4057,101,278272,4,1,0.00195313,0.09288300,12,345',
      ].join('\n'))
    })

    it('keeps unrelated key labels out of records, related failures and CSV', async () => {
      const row = { ...usageLog, user_id: 41, api_key_id: 2 }
      query.mockResolvedValue({ items: [
        { ...row, api_key: { id: 2, user_id: 42, name: 'wrong-owner' } },
        { ...row, id: 2, api_key: { id: 3, user_id: 41, name: 'wrong-id' } },
        { ...row, id: 3, api_key: { id: 2, user_id: 41, name: 'my-key' } },
      ], total: 3, pages: 1 })
      const router = await usageRouter('/usage?view=records')
      const wrapper = mountUsageView(router)
      try {
        await flushPromises()
        const rows = wrapper.getComponent(UsageTable).props('data')
        expect(rows.map(row => row.api_key?.name)).toEqual([undefined, undefined, 'my-key'])
        await startExport(wrapper)
        await flushPromises()
        expect(csvContent).not.toContain('wrong-')
        expect(csvContent).toContain(',my-key,')
        wrapper.getComponent(UsageRecordsPanel).vm.$emit('related', rows[0])
        await flushPromises()
        expect(listMyErrorRequests.mock.lastCall![0].api_key_id).toBeUndefined()
      } finally { wrapper.unmount() }
    })

    it('keeps labels containing credentials out of the personal list, comparison URL and export', async () => {
      const secret = 'private-fixture-91678'
      const row = { ...usageLog, model: `Vendor/${secret}`, response_model: 'sk-private-other',
        api_key: { id: 2, name: 'sk-private-label', key: secret } }
      query.mockResolvedValue({ items: [row], total: 1, pages: 1 })
      const router = await usageRouter('/usage?view=records')
      const wrapper = mountUsageView(router)
      try {
        await flushPromises()
        await startExport(wrapper)
        await flushPromises()
        expect(csvContent).toContain('0.09288300')
        expect(csvContent).not.toMatch(/private-fixture|sk-private/)
        const item = wrapper.getComponent(UsageTable).props('data')[0]
        expect([item.model, item.response_model, item.api_key?.name].join(' ')).not.toMatch(/private-fixture|sk-private/)
        wrapper.getComponent(UsageRecordsPanel).vm.$emit('related', item)
        await flushPromises()
        expect(router.currentRoute.value.query.tab).toBe('errors')
        expect(router.currentRoute.value.query.model).toBeUndefined()
      } finally { wrapper.unmount() }
    })

    it('exports a blank standard cost for incomplete history and keeps actual zeroes', async () => {
      query.mockResolvedValue({ items: [
        { ...usageLog, actual_cost: 0.0072, total_cost: null },
        { ...usageLog, id: 2, actual_cost: 0, total_cost: 0 },
      ], total: 2, pages: 1 })
      const wrapper = mountUsageView()
      try {
        await flushPromises()
        await startExport(wrapper)
        await flushPromises()
        expect(csvContent).toContain(',0.00720000,,12,345')
        expect(csvContent).toContain(',0.00000000,0.00000000,12,345')
      } finally { wrapper.unmount() }
    })

    it('includes cache rate in csv only when users are allowed to see it', async () => {
      appStoreState.cachedPublicSettings = { allow_user_view_error_requests: true, usage_show_cache_rate_to_users: true }
      const wrapper = mountUsageView()
      await flushPromises()

      await startExport(wrapper)
      await flushPromises()

      expect(csvContent).toContain('Cache Rate')
      expect(csvContent).toContain('98.6%')
      expect(csvContent).not.toContain('Upstream Response Model')
    })

    it('includes the upstream response model in csv only when users are allowed to see it', async () => {
      query.mockResolvedValue({
        items: [{ ...usageLog, upstream_response_model: 'gpt-5.4-actual' }],
        total: 1,
        pages: 1,
      })
      appStoreState.cachedPublicSettings = { usage_show_upstream_response_model_to_users: true }
      const wrapper = mountUsageView()
      await flushPromises()

      await startExport(wrapper)
      await flushPromises()

      expect(csvContent).toContain('Upstream Response Model')
      expect(csvContent).toContain('gpt-5.4,gpt-5.4-actual,')
      expect(csvContent).not.toContain('upstream_model')
    })

    it('keeps formula-injection protection for dangerous exported values', async () => {
      query.mockResolvedValue({
        items: [{ ...usageLog, api_key: { name: '-1+1' } }],
        total: 1,
        pages: 1,
      })
      const wrapper = mountUsageView()
      await flushPromises()

      await startExport(wrapper)
      await flushPromises()

      expect(csvContent).toContain(',"\'-1+1",gpt-5.4,-,')
      expect(showSuccess).toHaveBeenCalled()
    })

    it('keeps the initial filters, sort, and filename while exporting multiple pages', async () => {
      const pageResponse = { items: [usageLog], total: EXPORT_PAGE_SIZE + 1, pages: 2 }
      const fullFirstPage = {
        items: Array.from({ length: EXPORT_PAGE_SIZE }, (_, index) => ({ ...usageLog, id: index + 1 })),
        total: EXPORT_PAGE_SIZE + 1,
        pages: 2,
      }
      query.mockResolvedValue(pageResponse)
      const wrapper = mountUsageView()
      await flushPromises()

      const datePicker = wrapper.findComponent(DateRangePicker)
      datePicker.vm.$emit('change', { startDate: '2026-03-01', endDate: '2026-03-08', preset: null })
      await flushPromises()

      let resolveFirstPage!: (value: typeof pageResponse) => void
      const firstPage = new Promise<typeof pageResponse>((resolve) => { resolveFirstPage = resolve })
      query.mockClear()
      query.mockImplementation((params) =>
        params.page_size === EXPORT_PAGE_SIZE && params.page === 1 ? firstPage : Promise.resolve(pageResponse)
      )
      try {
        await startExport(wrapper)
        const initialParams = { ...query.mock.calls[0][0] }
        expect(initialParams).toMatchObject({
          page: 1, page_size: EXPORT_PAGE_SIZE, start_date: '2026-03-01', end_date: '2026-03-08',
          sort_by: 'created_at', sort_order: 'desc',
        })

        const keys = keySelect(wrapper)
        choose(keys, 1)
        datePicker.vm.$emit('change', { startDate: '2026-04-01', endDate: '2026-04-08', preset: null })
        wrapper.findComponent(UsageTable).vm.$emit('sort', 'actual_cost', 'asc')
        await flushPromises()
        expect(query).toHaveBeenCalledWith(expect.objectContaining({
          api_key_id: 1, start_date: '2026-04-01', end_date: '2026-04-08',
          sort_by: 'actual_cost', sort_order: 'asc',
        }), expect.anything())

        resolveFirstPage(fullFirstPage)
        await flushPromises()

        const exportCalls = query.mock.calls.filter(([params]) => params.page_size === EXPORT_PAGE_SIZE)
        expect.soft(exportCalls.map(([params]) => params)).toEqual([initialParams, { ...initialParams, page: 2 }])
        expect.soft((clickSpy.mock.contexts[0] as HTMLAnchorElement).download).toBe('usage_2026-03-01_to_2026-03-08.csv')
        expect(showSuccess).toHaveBeenCalledWith('Export success')
        expect(showError).not.toHaveBeenCalled()
      } finally {
        wrapper.unmount()
      }
    })

    it('waits out a panel rate limit and finishes the export instead of failing', async () => {
      const wrapper = mountUsageView()
      await flushPromises()

      const fullFirstPage = {
        items: Array.from({ length: EXPORT_PAGE_SIZE }, (_, index) => ({ ...usageLog, id: index + 1 })),
        total: EXPORT_PAGE_SIZE + 1,
        pages: 2,
      }
      let secondPageAttempts = 0
      query.mockClear()
      query.mockImplementation((params) => {
        if (params.page_size !== EXPORT_PAGE_SIZE) return Promise.resolve({ items: [usageLog], total: EXPORT_PAGE_SIZE + 1, pages: 2 })
        if (params.page === 1) return Promise.resolve(fullFirstPage)
        secondPageAttempts++
        return secondPageAttempts === 1
          ? Promise.reject({ status: 429, code: 'RATE_LIMITED', retry_after_seconds: 2 })
          : Promise.resolve({ items: [{ ...usageLog, id: EXPORT_PAGE_SIZE + 1 }], total: EXPORT_PAGE_SIZE + 1, pages: 2 })
      })
      vi.useFakeTimers()

      try {
        await startExport(wrapper)
        await vi.advanceTimersByTimeAsync(0)
        expect(wrapper.getComponent(ExportProgressDialog).props()).toMatchObject({
          show: true,
          current: EXPORT_PAGE_SIZE,
          total: EXPORT_PAGE_SIZE + 1,
          notice: 'usage.exportRateLimitedWait',
        })
        expect(clickSpy).not.toHaveBeenCalled()

        await vi.advanceTimersByTimeAsync(2_000)
        await nextTick()

        const exportPages = query.mock.calls.filter(([params]) => params.page_size === EXPORT_PAGE_SIZE).map(([params]) => params.page)
        expect(exportPages).toEqual([1, 2, 2])
        expect(csvContent.split('\n')).toHaveLength(EXPORT_PAGE_SIZE + 2)
        expect(clickSpy).toHaveBeenCalledTimes(1)
        expect(showSuccess).toHaveBeenCalledWith('Export success')
        expect(showError).not.toHaveBeenCalled()
        expect(wrapper.getComponent(ExportProgressDialog).props('show')).toBe(false)
      } finally {
        wrapper.unmount()
      }
    })

    it('cancels an export from the progress dialog without downloading or reporting a failure', async () => {
      const wrapper = mountUsageView()
      await flushPromises()

      query.mockClear()
      query.mockImplementation((params) => params.page_size !== EXPORT_PAGE_SIZE
        ? Promise.resolve({ items: [usageLog], total: 1, pages: 1 })
        : Promise.reject({ status: 429, code: 'RATE_LIMITED', retry_after_seconds: 30 }))
      vi.useFakeTimers()

      try {
        await startExport(wrapper)
        await vi.advanceTimersByTimeAsync(0)
        expect(wrapper.getComponent(ExportProgressDialog).props('notice')).toBe('usage.exportRateLimitedWait')

        wrapper.findComponent(ExportProgressDialog).vm.$emit('cancel')
        await vi.advanceTimersByTimeAsync(0)
        await nextTick()

        expect(query.mock.calls.filter(([params]) => params.page_size === EXPORT_PAGE_SIZE)).toHaveLength(1)
        expect(clickSpy).not.toHaveBeenCalled()
        expect(showError).not.toHaveBeenCalled()
        expect(showInfo).toHaveBeenCalledWith('usage.exportCancelled')
        const exportButton = (await openTools(wrapper)).get('[data-testid="export-csv"]')
        expect(exportButton.attributes('disabled')).toBeUndefined()
        expect(exportButton.text()).toBe('Export CSV')
        expect(wrapper.getComponent(ExportProgressDialog).props('show')).toBe(false)
      } finally {
        wrapper.unmount()
      }
    })

    it('exports historical image rows with image billing mode derived from image_count', async () => {
      query.mockResolvedValue({
        items: [
          {
            ...usageLog,
            request_id: 'req-user-export-legacy-image',
            actual_cost: 0.2,
            total_cost: 0.2,
            input_cost: 0,
            output_cost: 0,
            cache_creation_cost: 0,
            cache_read_cost: 0,
            input_tokens: 0,
            output_tokens: 0,
            cache_creation_tokens: 0,
            cache_read_tokens: 0,
            image_count: 1,
            model: 'gpt-image-2',
            billing_mode: null,
            ip_address: null,
          },
        ],
        total: 1,
        pages: 1,
      })

      const wrapper = mountUsageView()
      await flushPromises()

      await startExport(wrapper)
      await flushPromises()

      expect(csvContent).toContain('Billing Mode')
      expect(csvContent).toContain('Image')
      expect(csvContent).not.toContain(',Token,0,0,0,0,')
    })
  })
})

describe('UsageView subscription feature flag', () => {
  afterEach(() => {
    appStoreState.cachedPublicSettings = { allow_user_view_error_requests: true }
  })

  function billingTypeSelect(wrapper: ReturnType<typeof mountUsageView>) {
    return wrapper.findAll('select[name="billing_type"]').find(select => select.text().includes('Subscription'))
  }

  it.each([true, false])('offers the balance / subscription billing-type filter only when subscriptions are enabled (%s)', async (enabled) => {
    if (!enabled) appStoreState.cachedPublicSettings = { allow_user_view_error_requests: true, subscription_enabled: false }

    const wrapper = mountUsageView()
    await flushPromises()

    expect(billingTypeSelect(wrapper) !== undefined).toBe(enabled)
    expect(billingTypeSelect(wrapper)?.attributes('aria-label')).toBe(enabled ? 'Billing type' : undefined)
    if (!enabled) expect(wrapper.text()).not.toContain('Billing type')
    wrapper.unmount()
  })
})
