import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { computed, nextTick, reactive, ref } from 'vue'
import { createPinia } from 'pinia'

import type { ApiKey, ApiKeyConcurrencySnapshot, Group } from '@/types'
import { keysAPI } from '@/api'
import KeysView from '../KeysView.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { formatDateLocalInput, getBrowserTimeZone } from '@/utils/format'

enableAutoUnmount(afterEach)

const {
  listKeys,
  getKeyById,
  routeState,
  routerPush,
  routerReplace,
  createKey,
  updateKey,
  getConcurrency,
  getPublicSettings,
  getDashboardApiKeysUsage,
  getAvailableGroups,
  getUserGroupRates,
  showError,
  showSuccess,
  copyToClipboard,
  isCurrentStep,
  nextStep,
  auth,
} = vi.hoisted(() => ({
  listKeys: vi.fn(),
  getKeyById: vi.fn(),
  routeState: { path: '/keys', query: {} as Record<string, string> },
  routerPush: vi.fn(),
  routerReplace: vi.fn(),
  createKey: vi.fn(),
  updateKey: vi.fn(),
  getConcurrency: vi.fn(),
  getPublicSettings: vi.fn(),
  getDashboardApiKeysUsage: vi.fn(),
  getAvailableGroups: vi.fn(),
  getUserGroupRates: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  copyToClipboard: vi.fn(),
  isCurrentStep: vi.fn(),
  nextStep: vi.fn(),
  auth: { isAdmin: false, isAuthenticated: true, isSessionPending: false, isSimpleMode: false, user: { id: 41 } },
}))

const messages: Record<string, string> = {
  'common.actions': 'Actions',
  'consoleUi.navigation.connect': 'Connect an app',
  'consoleUi.navigation.analysis': 'Usage analytics',
  'common.name': 'Name',
  'common.refresh': 'Refresh',
  'common.status': 'Status',
  'keys.apiKey': 'API Key',
  'keys.allGroups': 'All Groups',
  'keys.allStatus': 'All Status',
  'keys.columnSettings': 'Column Settings',
  'keys.clickToChangeGroup': 'Change group',
  'keys.createKey': 'Create API Key',
  'keys.created': 'Created',
  'keys.expiresAt': 'Expires',
  'keys.group': 'Group',
  'keys.selectGroup': 'Select group',
  'keys.multiGroupCount': '{count} groups',
  'keys.id': 'ID',
  'keys.currentConcurrency': 'Current Concurrency',
  'keys.concurrencyAndWaiting': 'Concurrency / Waiting',
  'keys.concurrencyCount': 'Concurrency',
  'keys.waitingCount': 'Waiting',
  'keys.queueFull': 'Full',
  'keys.queueOff': 'Queuing globally disabled',
  'keys.queuePolicy': 'This key allows {max} waiting requests for up to {seconds} seconds.',
  'keys.queuePolicyOff': 'Queuing globally disabled; new requests are rejected at the key limit.',
  'keys.queueNotApplicable': 'No key-level queue.',
  'keys.queuePolicyLoading': 'Loading shared queue settings…',
  'keys.queuePolicyUnavailable': 'Shared queue settings unavailable.',
  'keys.concurrencyLoading': 'Loading',
  'keys.concurrencyUnavailable': 'Statistics unavailable',
  'keys.concurrencyStale': 'Not updated',
  'keys.noAdditionalConcurrencyLimit': 'No additional limit',
  'keys.concurrencyLimitInvalid': 'Enter a nonnegative whole number for the concurrency limit.',
  'keys.lastUsedAt': 'Last Used',
  'keys.lastUsedIP': 'Last Used IP',
  'keys.rateLimitColumn': 'Rate Limit',
  'keys.searchPlaceholder': 'Search name or key...',
  'keys.status.active': 'Active',
  'keys.status.expired': 'Expired',
  'keys.status.inactive': 'Inactive',
  'keys.status.quota_exhausted': 'Quota exhausted',
  'keys.usage': 'Usage',
  'keys.today': 'Today',
  'keys.total': 'Last 30 days',
  'keys.selectedPeriod': 'Selected period',
  'keys.quota': 'Quota',
  'keys.dailyQuota': 'Daily quota',
  'keys.dailyCap': '{amount} daily',
  'keys.dailyResetIn': 'Resets in {time}',
  'keys.resetDailyConfirm': 'Reset {name} (${used})?',
}

vi.mock('@/api', () => ({
  keysAPI: {
    list: listKeys,
    getById: getKeyById,
    create: createKey,
    update: updateKey,
    getConcurrency,
    delete: vi.fn(),
    toggleStatus: vi.fn(),
  },
  usageAPI: {
    getDashboardApiKeysUsage,
  },
  userGroupsAPI: {
    getAvailable: getAvailableGroups,
    getUserGroupRates,
  },
}))

vi.mock('vue-router', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-router')>(),
  useRoute: () => routeState,
  useRouter: () => ({ push: routerPush, replace: routerReplace }),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    fetchPublicSettings: getPublicSettings,
    showError,
    showSuccess,
  }),
}))

vi.mock('@/stores/auth', () => ({ useAuthStore: () => reactive(auth) }))

const destinations = reactive(new Set<string>())
vi.mock('@/navigation/consoleContext', () => ({
  useConsoleDestination: (path: string) => computed(() => destinations.has(path)),
}))

vi.mock('@/stores/onboarding', () => ({
  useOnboardingStore: () => ({
    isCurrentStep,
    nextStep,
  }),
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({
    copyToClipboard,
  }),
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      locale: ref('en'),
      t: (key: string, params: Record<string, unknown> = {}) =>
        (messages[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? name)),
    }),
  }
})

const createApiKey = (): ApiKey => ({
  id: 1,
  user_id: 1,
  key: 'sk-test-key',
  name: 'test-key',
  group_id: null,
  status: 'active',
  ip_whitelist: [],
  ip_blacklist: [],
  last_used_at: null,
  last_used_ip: null,
  quota: 0,
  quota_used: 0,
  expires_at: null,
  created_at: '2026-06-27T00:00:00Z',
  updated_at: '2026-06-27T00:00:00Z',
  current_concurrency: 3,
  concurrency_limit: 0,
  rate_limit_5h: 0,
  rate_limit_1d: 0,
  rate_limit_7d: 0,
  usage_5h: 0,
  usage_1d: 0,
  usage_7d: 0,
  window_5h_start: null,
  window_1d_start: null,
  window_7d_start: null,
  reset_5h_at: null,
  reset_1d_at: null,
  reset_7d_at: null,
})

const AppLayoutStub = {
  template: '<div><header><slot name="actions" /></header><slot /></div>',
}

const TablePageLayoutStub = {
  template: `
    <div>
      <slot name="filters" />
      <slot name="actions" />
      <slot name="table" />
      <slot name="pagination" />
    </div>
  `,
}

const DataTableStub = {
  name: 'DataTable',
  props: { columns: Array, data: Array, selectedKeys: Array, selectable: { type: Boolean, default: true }, busyKeys: Object, rename: Function, sortKey: String, sortOrder: String, loading: Boolean },
  emits: ['sort', 'update:selectedKeys', 'column-reorder'],
  template: `
    <div>
      <div data-test="columns">{{ columns.map((col) => col.key).join(',') }}</div>
      <div data-test="columns-meta">{{ JSON.stringify(columns.map((col) => ({ key: col.key, sortable: !!col.sortable }))) }}</div>
      <button data-test="sort-current-concurrency" @click="$emit('sort', 'current_concurrency', 'asc')">
        Sort Current Concurrency
      </button>
      <div v-for="row in data" :key="row.id">
        <div
          v-if="columns.some((col) => col.key === 'id')"
          data-test="key-id"
        >
          <slot name="cell-id" :value="row.id" :row="row" />
        </div>
        <slot name="cell-key" :value="row.key" :row="row" />
        <slot name="cell-name" :value="row.name" :row="row">{{ row.name }}</slot>
        <div data-test="key-status"><slot name="cell-status" :value="row.status" :row="row" /></div>
        <div data-test="key-group"><slot name="cell-group" :row="row" /></div>
        <slot name="cell-actions" :row="row" />
        <div data-test="current-concurrency">
          <slot name="cell-current_concurrency" :value="row.current_concurrency" :row="row" />
        </div>
        <div data-test="key-usage"><slot name="cell-usage" :row="row" /></div>
        <div data-test="key-details"><slot name="details-extra" :row="row" /></div>
        <div
          v-if="columns.some((col) => col.key === 'last_used_ip')"
          data-test="last-used-ip"
        >
          <slot name="cell-last_used_ip" :value="row.last_used_ip" :row="row" />
        </div>
      </div>
      <slot name="empty" />
    </div>
  `,
}

const SelectStub = {
  name: 'Select',
  props: ['modelValue', 'options'],
  emits: ['update:modelValue', 'open'],
  template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"></select>',
}

const InfiniteListSentinelStub = {
  name: 'InfiniteListSentinel',
  props: ['loading', 'error', 'hasMore'],
  emits: ['load-more', 'retry'],
  template: `
    <div>
      <button data-test="retry-page" @click="$emit('retry')">Retry</button>
      <button data-test="load-more" @click="$emit('load-more')">More</button>
    </div>
  `,
}

const IconStub = {
  props: ['name'],
  template: '<span data-test="icon" :data-icon="name" />',
}

const mountView = async (renderConnection = false, realDatePicker = false) => {
  const wrapper = mount(KeysView, {
    global: {
      plugins: [createPinia()],
      stubs: {
        RouterLink: RouterLinkStub,
        UserKeyRiskNotices: true,
        AppLayout: AppLayoutStub,
        TablePageLayout: TablePageLayoutStub,
        DataTable: DataTableStub,
        KeyWorkspaceTable: DataTableStub,
        ColumnSettings: {
          name: 'ColumnSettings',
          props: ['columns', 'hiddenColumns', 'requiredColumns'],
          emits: ['toggle', 'reorder', 'reset'],
          template: '<div data-test="column-settings" />'
        },
        InfiniteListSentinel: InfiniteListSentinelStub,
        BaseDialog: {
          props: ['show', 'title'],
          emits: ['close'],
          template: '<div v-if="show" role="dialog"><button data-test="close-dialog" @click="$emit(\'close\')">Close</button><slot /><slot name="footer" /></div>',
        },
        ConfirmDialog: true,
        Select: SelectStub,
        DateRangePicker: !realDatePicker,
        Icon: IconStub,
        UseKeyModal: !renderConnection,
        BulkEditKeysModal: true,
        ApiKeyModelPolicyDialog: true,
        EndpointPopover: true,
        GroupOptionItem: true,
        Teleport: true,
      },
    },
  })
  await flushPromises()
  await nextTick()
  return wrapper
}

const visibleColumnKeys = (wrapper: VueWrapper) =>
  wrapper.get('[data-test="columns"]').text().split(',').filter(Boolean)

const visibleColumnMeta = (wrapper: VueWrapper): Array<{ key: string; sortable: boolean }> =>
  JSON.parse(wrapper.get('[data-test="columns-meta"]').text())

const getButtonByText = (wrapper: VueWrapper, text: string) => {
  if (text === 'Create API Key') {
    const createBtn = wrapper.find('[data-testid="keys-create-btn"]')
    if (createBtn.exists()) return createBtn
  }
  const button = wrapper.findAll('button').find((item) => item.text().includes(text))
  if (!button) {
    throw new Error(`Button not found: ${text}`)
  }
  return button
}

const snapshot = (max = 7, waiting = 2): ApiKeyConcurrencySnapshot => ({
  queue_policy: { max_waiting: max, timeout_seconds: 12 },
  items: [{ id: 1, current_concurrency: 3, current_waiting: waiting }],
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const setKeys = (...keys: ApiKey[]) => listKeys.mockResolvedValue({
  items: keys, total: keys.length, page: 1, page_size: 20, pages: 2,
})

function setConnectionKey(platform: Group['platform'] = 'openai') {
  const group = { id: 42, name: 'Personal', platform, status: 'active', subscription_type: 'standard' } as Group
  getAvailableGroups.mockResolvedValue([group])
  setKeys({ ...createApiKey(), group_id: group.id, group })
  return group
}

const submitKeyForm = async (wrapper: VueWrapper) => {
  await wrapper.get('#key-form').trigger('submit')
  await flushPromises()
}

const fillNewKey = async (wrapper: VueWrapper, name: string) => {
  await wrapper.get('[data-testid="keys-create-btn"]').trigger('click')
  await wrapper.get('[data-testid="key-form-name"]').setValue(name)
  await wrapper.getComponent('[data-testid="key-form-group"]').vm.$emit('update:modelValue', 42)
}

const stubNarrowViewport = () => vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
  matches: false, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
})))

describe('user KeysView column settings', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    Object.assign(auth, { isAdmin: false, isAuthenticated: true, isSessionPending: false, isSimpleMode: false, user: { id: 41 } })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    localStorage.clear()

    routeState.query = { view: 'table' }
    destinations.add('/usage?view=analysis').add('/usage?view=records')
    routerPush.mockReset()
    routerReplace.mockReset()
    getKeyById.mockReset().mockResolvedValue(createApiKey())
    listKeys.mockReset()
    createKey.mockReset().mockResolvedValue(createApiKey())
    updateKey.mockReset().mockResolvedValue(createApiKey())
    vi.mocked(keysAPI.delete).mockReset()
    vi.mocked(keysAPI.toggleStatus).mockReset().mockResolvedValue(createApiKey())
    getConcurrency.mockReset().mockResolvedValue({
      queue_policy: { max_waiting: 7, timeout_seconds: 12 },
      items: [{ id: 1, current_concurrency: 3, current_waiting: 2 }],
    })
    getPublicSettings.mockReset()
    getDashboardApiKeysUsage.mockReset()
    getAvailableGroups.mockReset()
    getUserGroupRates.mockReset()
    showError.mockReset()
    showSuccess.mockReset()
    copyToClipboard.mockReset()

    listKeys.mockResolvedValue({
      items: [createApiKey()],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1,
    })
    getPublicSettings.mockResolvedValue({})
    getDashboardApiKeysUsage.mockResolvedValue({ stats: {} })
    getAvailableGroups.mockResolvedValue([])
    getUserGroupRates.mockResolvedValue({})
  })

  it('opens the key workspace by default with real management actions', async () => {
    routeState.query = {}
    const wrapper = await mountView()
    expect(wrapper.find('.key-workbench').exists()).toBe(true)
    expect(wrapper.get('.kw-credential-name').text()).toBe('test-key')
    await wrapper.get('.kw-mode').trigger('click')
    expect(wrapper.find('[data-testid="key-today-usage"]').exists()).toBe(true)
  })

  it('shows actual spending today in the main row and total and quota only in expansion', async () => {
    setKeys({ ...createApiKey(), quota_used: 0, quota: 50 })
    getDashboardApiKeysUsage.mockResolvedValue({ stats: { '1': { api_key_id: 1, today_actual_cost: 12.3456, total_actual_cost: 123.4567 } } })
    const wrapper = await mountView()
    expect(Number(wrapper.get('[data-testid="key-today-usage"]').text().replace(/[$,]/g, ''))).toBeCloseTo(12.3456, 2)
    expect(Number(wrapper.get('[data-testid="key-total-usage"]').text().replace(/[$,]/g, ''))).toBeCloseTo(123.4567, 2)
    expect(wrapper.get('[data-test="key-details"]').text()).toMatch(/\$0\.0+\s*\/\s*\$50\.0+/)
    expect(wrapper.get('[data-test="key-details"]').find('[data-testid="key-concurrency"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="connect-key-entry"]').exists()).toBe(false)
  })

  it('does not invent zero usage when statistics are unavailable', async () => {
    const wrapper = await mountView()
    expect(wrapper.get('[data-testid="key-today-usage"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="key-total-usage"]').text()).toBe('—')
    expect(wrapper.find('button[aria-label*="Usage analytics"]').exists()).toBe(false)
  })

  it('opens the exact table period or today independently and clears the request dates on reset', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 10, 9, 23))
    setKeys({ ...createApiKey(), id: 37, name: 'Billing' })
    getDashboardApiKeysUsage.mockResolvedValue({ stats: {
      37: { api_key_id: 37, today_actual_cost: 0, total_actual_cost: 123456789.0123 },
    } })
    const wrapper = await mountView()
    const analysis = { view: 'analysis', api_key_id: '37' }
    const period = wrapper.get('[data-test="key-details"] button[data-testid="key-period-analysis"]')
    expect(period.text()).toBe('$123,456,789.0123')
    await period.trigger('click')
    expect(routerPush).toHaveBeenLastCalledWith({ path: '/usage', query: {
      ...analysis, start_date: '2026-10-11', end_date: '2026-11-09',
    } })
    wrapper.getComponent(DateRangePicker).vm.$emit('change', {
      startDate: '2026-10-05', endDate: '2026-10-06', preset: null,
    })
    await flushPromises()
    const selected = wrapper.get('[data-test="key-usage"] button[data-testid="key-selected-analysis"]')
    expect(selected.attributes('aria-label')).toContain('Selected period')
    await selected.trigger('click')
    expect(routerPush).toHaveBeenLastCalledWith({ path: '/usage', query: {
      ...analysis, start_date: '2026-10-05', end_date: '2026-10-06',
    } })
    await getButtonByText(wrapper, '$0.00').trigger('click')
    expect(routerPush).toHaveBeenLastCalledWith({ path: '/usage', query: {
      ...analysis, start_date: '2026-11-09', end_date: '2026-11-09',
    } })
    wrapper.getComponent(DateRangePicker).vm.$emit('change', {
      startDate: '2026-10-11', endDate: '2026-11-09', preset: '30days',
    })
    await flushPromises()
    expect(wrapper.get('.filter-bar-count').text()).toBe('1')
    await getButtonByText(wrapper, 'Requests').trigger('click')
    expect(routerPush).toHaveBeenLastCalledWith({ path: '/usage', query: {
      view: 'records', api_key_id: '37', start_date: '2026-10-11', end_date: '2026-11-09',
    } })
    await wrapper.get('.filter-bar-toggle').trigger('click')
    await wrapper.get('.filter-bar-actions button').trigger('click')
    await flushPromises()
    await getButtonByText(wrapper, 'Requests').trigger('click')
    expect(routerPush).toHaveBeenLastCalledWith({ path: '/usage', query: { view: 'records', api_key_id: '37' } })
  })

  it('keeps selected spend and daily quota in the row and moves today’s charge and reset to details', async () => {
    setKeys({ ...createApiKey(), rate_limit_1d: 10, usage_1d: 8 })
    getDashboardApiKeysUsage.mockResolvedValue({ stats: { 1: { today_actual_cost: 0.0072, total_actual_cost: 4.25 } } })
    const wrapper = await mountView()
    wrapper.getComponent(DateRangePicker).vm.$emit('change', {
      startDate: '2026-10-05', endDate: '2026-10-06', preset: null,
    })
    await flushPromises()
    const cell = wrapper.get('[data-test="key-usage"]')
    expect(cell.get('button[data-testid="key-selected-analysis"]').text()).toBe('$4.25')
    expect(cell.text()).toContain('$10.00')
    expect(cell.text()).not.toContain('$0.0072')
    const detail = wrapper.get('[data-test="key-details"]')
    expect(detail.get('[role="timer"]').text()).toMatch(/\d\d:\d\d:\d\d/)
    expect(detail.text()).toContain('$8.00')
    await detail.get('button[data-testid="key-today-usage"]').trigger('click')
    const day = formatDateLocalInput(new Date())
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: {
      view: 'analysis', api_key_id: '1', start_date: day, end_date: day,
    } })
  })

  it('opens today’s analysis for the clicked key without changing the inspected key', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 58))
    routeState.query = {}
    setKeys(createApiKey(), { ...createApiKey(), id: 37, name: 'Second' })
    getDashboardApiKeysUsage.mockResolvedValue({ stats: {
      1: { api_key_id: 1, today_actual_cost: 0, total_actual_cost: 18 },
      37: { api_key_id: 37, today_actual_cost: 0.001, total_actual_cost: 35 },
    } })
    const wrapper = await mountView()
    await getButtonByText(wrapper, '$0.001').trigger('click')
    expect(wrapper.get('.kw-credential-name').text()).toBe('test-key')
    expect(routerPush).toHaveBeenLastCalledWith({ path: '/usage', query: {
      view: 'analysis', api_key_id: '37', start_date: '2026-12-31', end_date: '2026-12-31',
    } })
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    const detail = wrapper.get('[data-testid="key-detail-analysis"]')
    expect(detail.text()).toBe('$0.00')
    expect(detail.attributes('aria-label')).toContain('test-key')
    await detail.trigger('click')
    expect(routerPush).toHaveBeenLastCalledWith({ path: '/usage', query: {
      view: 'analysis', api_key_id: '1', start_date: '2027-01-01', end_date: '2027-01-01',
    } })
  })

  it('rolls spending dates before a manual read between local midnight and the first timer tick', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59, 750))
    getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: { 1: { today_actual_cost: 4, total_actual_cost: 42 } } })
      .mockResolvedValue({ stats: { 1: { today_actual_cost: 0.0072, total_actual_cost: 40 } } })
    const wrapper = await mountView()
    await vi.advanceTimersByTimeAsync(500)
    await wrapper.get('button[title="Refresh"]').trigger('click')
    await flushPromises()
    await getButtonByText(wrapper, '$0.0072').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: {
      view: 'analysis', api_key_id: '1', start_date: '2027-01-01', end_date: '2027-01-01',
    } })
    expect(getDashboardApiKeysUsage.mock.lastCall?.[1]).toMatchObject({ start_date: '2026-12-03', end_date: '2027-01-01' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(listKeys).toHaveBeenCalledTimes(2)
  })

  it('keeps amounts readable and requests available when analysis access is revoked', async () => {
    routeState.query = {}
    getDashboardApiKeysUsage.mockResolvedValue({ stats: {
      1: { api_key_id: 1, today_actual_cost: 1.25, total_actual_cost: 12 },
    } })
    const wrapper = await mountView()
    const workbench = wrapper.getComponent({ name: 'KeyWorkbench' })
    expect(wrapper.find('button[data-testid="key-detail-analysis"]').exists()).toBe(true)
    destinations.delete('/usage?view=analysis')
    workbench.vm.$emit('analysis', 1)
    await nextTick()
    expect(routerPush).not.toHaveBeenCalled()
    expect(wrapper.get('.kw-amount').text()).toBe('$1.25')
    expect(wrapper.find('button[aria-label*="Usage analytics"]').exists()).toBe(false)
    await wrapper.get('[data-testid="key-requests"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: { view: 'records', api_key_id: '1' } })
    await wrapper.get('.kw-mode').trigger('click')
    expect(wrapper.find('button[aria-label*="Usage analytics"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="key-total-usage"]').text()).toBe('$12.0000')
  })

  it('hides table and workbench request shortcuts independently of analysis access', async () => {
    destinations.delete('/usage?view=records')
    getDashboardApiKeysUsage.mockResolvedValue({ stats: { 1: { today_actual_cost: 1, total_actual_cost: 2 } } })
    const wrapper = await mountView()
    expect(wrapper.find('[data-testid="key-requests"]').exists()).toBe(false)
    await wrapper.get('.kw-mode').trigger('click')
    expect(wrapper.find('[data-testid="key-requests"]').exists()).toBe(false)
    wrapper.getComponent({ name: 'KeyWorkbench' }).vm.$emit('usage', 1)
    expect(routerPush).not.toHaveBeenCalled()
    expect(wrapper.get('button[data-testid="key-detail-analysis"]').text()).toBe('$1.00')
  })

  it('uses the existing connection and request actions in the workbench, and retains selection in full management', async () => {
    routeState.query = {}
    const active = { ...createApiKey(), id: 37, name: 'Live client', key: 'sk-test-only-visible-in-connection' }
    const inactive: ApiKey = { ...createApiKey(), id: 38, name: 'Paused client', status: 'inactive' }
    setKeys(active, inactive)
    const wrapper = await mountView()

    expect(wrapper.find('.key-workbench').exists()).toBe(true)
    expect(wrapper.text()).not.toContain(active.key)
    expect(wrapper.get('button[aria-label="Connect an app · Paused client"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="key-requests"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: { view: 'records', api_key_id: '37' } })
    await wrapper.get('button[aria-label="Connect an app · Live client"]').trigger('click')
    const connection = wrapper.findComponent({ name: 'UseKeyModal' })
    expect(connection.props('show')).toBe(true)
    expect(connection.props('apiKey')).toBe(active.key)
    connection.vm.$emit('close')
    await wrapper.get('input[aria-label="Select Live client"]').setValue(true)
    await wrapper.get('.kw-mode').trigger('click')
    expect(wrapper.get('[data-test="bulk-edit-keys"]').exists()).toBe(true)
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual([37])
    expect(createKey).not.toHaveBeenCalled()
    expect(listKeys).toHaveBeenCalledTimes(1)
  })

  it('copies and edits the requested row without exposing the credential or changing the detail', async () => {
    routeState.query = {}
    copyToClipboard.mockResolvedValue(true)
    const second = { ...createApiKey(), id: 19, name: 'Second', key: 'sk-second-private-fixture' }
    setKeys(createApiKey(), second)
    const wrapper = await mountView()
    const row = wrapper.findAll('.kw-row')[1]
    await row.get('.kw-row-copy').trigger('click')
    await flushPromises()
    expect(copyToClipboard).toHaveBeenCalledWith(second.key, 'keys.copied')
    expect(row.get('.kw-row-copy').attributes('aria-label')).toContain('Copied')
    expect(wrapper.get('.kw-credential-name').text()).toBe('test-key')
    await row.get('.kw-row-edit').trigger('click')
    expect(wrapper.get<HTMLInputElement>('[data-testid="key-form-name"]').element.value).toBe(second.name)
    expect(wrapper.html()).not.toContain(second.key)
  })

  it('filters the directory before switching to the table and resets all rows in one request', async () => {
    routeState.query = {}
    const wrapper = await mountView()
    expect(getAvailableGroups).not.toHaveBeenCalled()
    await wrapper.get('.filter-bar-toggle').trigger('click')
    wrapper.getComponent('#keys-filter-group').vm.$emit('open')
    await flushPromises()
    expect(getAvailableGroups).toHaveBeenCalledOnce()
    wrapper.getComponent('#keys-filter-group').vm.$emit('update:modelValue', 42)
    await flushPromises()
    await wrapper.get('select[aria-label="Status"]').setValue('inactive')
    await flushPromises()
    expect(listKeys.mock.lastCall?.[2]).toMatchObject({ group_id: 42, status: 'inactive' })
    await wrapper.get('.kw-mode').trigger('click')
    expect(wrapper.get('.filter-bar-count').text()).toBe('2')
    listKeys.mockClear()
    await wrapper.get('.filter-bar-actions button').trigger('click')
    await flushPromises()
    expect(listKeys).toHaveBeenCalledOnce()
    expect(listKeys.mock.lastCall?.[2]).toMatchObject({ group_id: undefined, status: undefined })
  })

  it('keeps app-managed keys read-only in the workspace and full table', async () => {
    routeState.query = {}
    setKeys({ ...createApiKey(), name: 'OAuth app', key: '' })
    getDashboardApiKeysUsage.mockResolvedValue({ stats: {
      1: { api_key_id: 1, today_actual_cost: 0.5, total_actual_cost: 3 },
    } })
    const wrapper = await mountView()
    expect(wrapper.find('button[aria-label*="Usage analytics"]').exists()).toBe(false)
    wrapper.getComponent({ name: 'KeyWorkbench' }).vm.$emit('analysis', 1)
    expect(routerPush).not.toHaveBeenCalled()
    expect(wrapper.get('.kw-signature').text()).toContain('apps.managed')
    expect(wrapper.get('input[aria-label="Select OAuth app"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.kw-row-connect').exists()).toBe(false)
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/settings/app-grants')
    await wrapper.get('.kw-mode').trigger('click')
    expect(wrapper.find('button[aria-label*="Usage analytics"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="connect-key-row"]').exists()).toBe(false)
    expect(wrapper.find('.keys-status-switch').exists()).toBe(false)
    expect(wrapper.get('.keys-group-button').attributes('disabled')).toBeDefined()
    const table = wrapper.getComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1])
    await nextTick()
    expect(table.props('selectedKeys')).toEqual([])
    expect(wrapper.text()).toContain('apps.grants')
  })

  it('offers only confirmed deletion for a Pelican key in the workbench and checks the targeted row', async () => {
    routeState.query = {}
    const app = { ...createApiKey(), id: 41, key: '', name: 'OAuth app' }
    const pelican = { ...createApiKey(), id: 42, key: '', name: 'Self test', pelican_self_test: true }
    const personal = { ...createApiKey(), id: 43 }
    setKeys(app, pelican, personal)
    const wrapper = await mountView()
    const workbench = wrapper.getComponent({ name: 'KeyWorkbench' })
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/settings/app-grants')
    for (const id of [app.id, personal.id, 999]) workbench.vm.$emit('delete-pelican', id)
    await nextTick()
    const openConfirmation = () => wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(dialog => dialog.props('show'))
    expect(openConfirmation()).toBeUndefined()

    await wrapper.get('.kw-identity[data-key-id="42"]').trigger('click')
    expect(wrapper.get('.kw-signature').text()).toContain('pelicanTests.self.managedKey')
    expect(wrapper.get('input[aria-label="Select Self test"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.kw-row[data-current="true"]').find('.kw-row-connect').exists()).toBe(false)
    const actions = wrapper.get('.kw-detail-actions')
    expect(actions.findComponent(RouterLinkStub).exists()).toBe(false)
    expect(actions.findAll('button').map(button => button.text())).toEqual(['common.delete'])
    for (const action of ['connect', 'edit', 'usage', 'analysis', 'copy', 'toggle-status', 'toggle-selection', 'remove']) workbench.vm.$emit(action, pelican.id)
    await nextTick()
    expect(workbench.props('selectedIds')).toEqual([])
    expect(openConfirmation()).toBeUndefined()
    expect(copyToClipboard).not.toHaveBeenCalled()
    expect(keysAPI.toggleStatus).not.toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
    expect(wrapper.find('#key-form').exists()).toBe(false)
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)

    await actions.get('button').trigger('click')
    expect(openConfirmation()?.props('message')).toBe('pelicanTests.self.deleteKey')
    openConfirmation()!.vm.$emit('cancel')
    await nextTick()
    expect(keysAPI.delete).not.toHaveBeenCalled()
    const deletion = deferred<{ message: string }>()
    vi.mocked(keysAPI.delete).mockReturnValueOnce(deletion.promise)
    await actions.get('button').trigger('click')
    const confirmation = openConfirmation()!
    confirmation.vm.$emit('confirm')
    confirmation.vm.$emit('confirm')
    await nextTick()
    expect(actions.get('button').attributes('disabled')).toBeDefined()
    expect(keysAPI.delete).toHaveBeenCalledTimes(1)
    expect(keysAPI.delete).toHaveBeenCalledWith(pelican.id)
    setKeys(app, personal)
    deletion.resolve({ message: 'Deleted' })
    await flushPromises()
    expect(wrapper.find('.kw-identity[data-key-id="42"]').exists()).toBe(false)
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/settings/app-grants')
  })

  it('drops editor access and selection when a refresh returns a managed key', async () => {
    setKeys({ ...createApiKey(), group_id: 42 })
    const wrapper = await mountView()
    const table = wrapper.getComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1])
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    expect(wrapper.get('#key-form').exists()).toBe(true)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 7 * 60_000)
    setKeys({ ...createApiKey(), group_id: 42, key: '' })
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(listKeys).toHaveBeenCalledTimes(2)
    expect(wrapper.find('#key-form').exists()).toBe(false)
    expect(table.props('selectedKeys')).toEqual([])
    expect(await table.props('rename')(createApiKey(), 'stale edit')).toBe(false)
    expect(updateKey).not.toHaveBeenCalled()
  })

  it('distinguishes a workbench search miss from a failed load and retries the original list', async () => {
    routeState.query = {}
    const wrapper = await mountView()
    listKeys.mockResolvedValueOnce({ items: [], total: 0, pages: 1 })
    await wrapper.get('.kw-search input').setValue('gone')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.get('.kw-empty h2').text()).toBe('No matching keys')
    expect(listKeys.mock.calls.at(-1)?.[2]).toMatchObject({ search: 'gone' })
    listKeys.mockRejectedValueOnce(new Error('offline'))
    await wrapper.get('.kw-empty button').trigger('click')
    await flushPromises()
    expect(wrapper.get('.kw-empty[role="alert"] h2').text()).toBe('Unable to load keys')
    expect(listKeys.mock.calls.at(-1)?.[2]?.search).toBeUndefined()
    await wrapper.get('.kw-empty button').trigger('click')
    await flushPromises()
    expect(wrapper.get('.kw-credential-name').text()).toBe('test-key')
  })

  it('commits the management search before its input unmounts and drops the old expanded detail', async () => {
    routeState.query = {}
    const wrapper = await mountView()
    await wrapper.get('.kw-identity').trigger('click')
    await wrapper.get('.kw-mode').trigger('click')
    await wrapper.getComponent({ name: 'SearchInput' }).vm.$emit('update:modelValue', 'mobile')
    setKeys({ ...createApiKey(), id: 2, name: 'mobile' })
    await wrapper.get('.kw-mode').trigger('click')
    await flushPromises()
    expect(listKeys.mock.calls.map(call => [call[0], call[2].search])).toEqual([[1, undefined], [1, 'mobile']])
    expect(wrapper.get('.kw-credential-name').text()).toBe('mobile')
    expect(wrapper.find('.kw-return').exists()).toBe(false)
  })

  it.each(['append', 'enter', 'mode'])('starts page one exactly once if %s precedes the directory debounce', async action => {
    routeState.query = {}
    setKeys(createApiKey())
    const wrapper = await mountView()
    const input = wrapper.get('.kw-search input')
    await input.setValue('target')
    await input.trigger('keydown', { key: 'Enter', isComposing: true })
    expect(listKeys).toHaveBeenCalledTimes(1)
    setKeys({ ...createApiKey(), id: 2, name: 'target' })
    if (action === 'enter') await input.trigger('keydown', { key: 'Enter' })
    else await wrapper.get(action === 'mode' ? '.kw-mode' : '.kw-list-foot button').trigger('click')
    await flushPromises()
    expect(listKeys.mock.calls.map(call => [call[0], call[2].search])).toEqual([[1, undefined], [1, 'target']])
    await vi.advanceTimersByTimeAsync(350)
    expect(listKeys).toHaveBeenCalledTimes(2)
    expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0])).toEqual([[1], [2]])
  })

  it('ignores a delayed management search already applied by another filter', async () => {
    const wrapper = await mountView()
    const input = wrapper.getComponent({ name: 'SearchInput' })
    input.vm.$emit('update:modelValue', 'test')
    wrapper.getComponent({ name: 'DataTable' }).vm.$emit('sort', 'created_at', 'desc')
    await flushPromises()
    input.vm.$emit('search', 'test')
    await flushPromises()
    expect(listKeys.mock.calls.map(call => call[2].search)).toEqual([undefined, 'test'])
  })

  it.each([['workspace', null], ['table', null], ['workspace', 7]] as const)('loads pricing once when opening the create form over the %s view on site %s', async (view, subsite_id) => {
    getPublicSettings.mockResolvedValue({ subsite_id })
    routeState.query = { view, create: '1', preserved: 'yes' }
    const wrapper = await mountView()
    expect(wrapper.find('#key-form').exists()).toBe(true)
    expect(routerReplace).toHaveBeenCalledWith({ path: '/keys', query: { view, preserved: 'yes' } })
    expect(getAvailableGroups).toHaveBeenCalledOnce()
    expect(getUserGroupRates).toHaveBeenCalledOnce()
    expect(createKey).not.toHaveBeenCalled()
  })

  it('defers all protected reads and processes only the latest link after authentication', async () => {
    const session = reactive(auth)
    session.isSessionPending = true
    session.isAuthenticated = false
    routeState.query = reactive({ view: 'table', connect: '1', key: '41' })
    getKeyById.mockResolvedValue({ ...createApiKey(), id: 73 })
    const wrapper = await mountView()
    routeState.query.key = '73'
    session.isSessionPending = false
    await flushPromises()
    expect(listKeys).not.toHaveBeenCalled()
    expect(getKeyById).not.toHaveBeenCalled()
    expect(getAvailableGroups).not.toHaveBeenCalled()
    expect(getConcurrency).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="keys-create-btn"]').exists()).toBe(false)
    session.isAuthenticated = true
    await flushPromises()
    expect(listKeys).toHaveBeenCalledOnce()
    expect(getAvailableGroups).toHaveBeenCalledOnce()
    expect(getKeyById).toHaveBeenCalledOnce()
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('keyRecord').id).toBe(73)
  })

  it('discards a late save and all open key data on an account change', async () => {
    const saved = deferred<ApiKey>()
    createKey.mockReturnValueOnce(saved.promise)
    const wrapper = await mountView()
    await fillNewKey(wrapper, 'Old draft')
    await wrapper.get('#key-form').trigger('submit')
    expect(createKey).toHaveBeenCalledOnce()
    setKeys({ ...createApiKey(), id: 2, name: 'New account' })
    reactive(auth).user = { id: 42 }
    await flushPromises()
    saved.resolve({ ...createApiKey(), key: 'old-account-fixture' })
    await flushPromises()
    expect(wrapper.find('#key-form').exists()).toBe(false)
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('apiKey')).toBe('')
    expect(wrapper.getComponent({ name: 'DataTable' }).props('data').map((key: ApiKey) => key.id)).toEqual([2])
    expect(listKeys).toHaveBeenCalledTimes(2)
    expect(showSuccess).not.toHaveBeenCalled()
    expect(routerReplace).not.toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it.each(['key', 'key_id'])('opens an off-page %s detail and discards it on a new search', async param => {
    routeState.query = { [param]: '73', keep: '1' }
    getKeyById.mockResolvedValue({ ...createApiKey(), id: 73, name: 'Linked key' })
    const wrapper = await mountView()
    expect(wrapper.get('.kw-credential-name').text()).toBe('Linked key')
    expect(wrapper.find('.kw-return').exists()).toBe(true)
    expect(routerReplace).toHaveBeenCalledWith({ path: '/keys', query: { keep: '1' } })
    expect(getDashboardApiKeysUsage.mock.calls.flatMap(([ids]) => ids).sort()).toEqual([1, 73])
    await wrapper.get('[data-testid="key-requests"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: { view: 'records', api_key_id: '73' } })
    const search = wrapper.get('.kw-search input')
    await search.setValue('test-key')
    await search.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.get('.kw-credential-name').text()).toBe('test-key')
    expect(getKeyById).toHaveBeenCalledOnce()
  })

  it('opens the exact off-page key in edit mode and keeps other query options', async () => {
    routeState.query = { edit: '73', keep: 'yes' }
    const key = { ...createApiKey(), id: 73, group_id: 42, name: 'Remote', quota: 12, quota_used: 12 }
    getKeyById.mockResolvedValue(key)
    const wrapper = await mountView()
    expect(wrapper.get<HTMLInputElement>('[data-testid="key-form-name"]').element.value).toBe('Remote')
    expect(wrapper.get<HTMLDetailsElement>('[data-testid="key-limits"]').element.open).toBe(true)
    expect(routerReplace).toHaveBeenCalledWith({ path: '/keys', query: { keep: 'yes' } })
    await wrapper.get('[data-testid="key-form-name"]').setValue('Updated')
    await submitKeyForm(wrapper)
    expect(updateKey).toHaveBeenCalledWith(73, expect.objectContaining({ name: 'Updated', quota: 12 }))
  })

  it('does not replace a new draft with the late result of an edit link', async () => {
    routeState.query = { edit: '73' }
    const remote = deferred<ApiKey>()
    getKeyById.mockReturnValue(remote.promise)
    const wrapper = await mountView()
    await wrapper.get('[data-testid="keys-create-btn"]').trigger('click')
    await wrapper.get('[data-testid="key-form-name"]').setValue('Latest')
    remote.resolve({ ...createApiKey(), id: 73, name: 'Old' })
    await flushPromises()
    expect(getKeyById.mock.calls[0][1].signal.aborted).toBe(true)
    expect(wrapper.get<HTMLInputElement>('[data-testid="key-form-name"]').element.value).toBe('Latest')
    expect(wrapper.find('[data-testid="key-form-provider"]').exists()).toBe(true)
  })

  it.each(['change', 'search', 'close'])('drops a late directed lookup after %s', async action => {
    const first = deferred<ApiKey>()
    routeState.query = reactive({ connect: '1', key_id: '17' })
    getKeyById.mockReturnValueOnce(first.promise).mockResolvedValue({ ...createApiKey(), id: 18 })
    const wrapper = await mountView()
    const signal = getKeyById.mock.calls[0][1].signal
    if (action === 'change') routeState.query.key_id = '18'
    else if (action === 'search') await wrapper.get('[role="dialog"] form').trigger('submit')
    else await wrapper.get('[data-test="close-dialog"]').trigger('click')
    await flushPromises()
    expect(signal.aborted).toBe(true)
    first.resolve({ ...createApiKey(), id: 17, key: 'stale-fixture' })
    await flushPromises()
    const modal = wrapper.getComponent({ name: 'UseKeyModal' })
    expect(modal.props('show')).toBe(action === 'change')
    expect(modal.props('keyRecord')?.id).toBe(action === 'change' ? 18 : undefined)
    expect(wrapper.find('#connection-key-search').exists()).toBe(action === 'search')
    expect(showError).not.toHaveBeenCalled()
  })

  it.each([
    { id: 74 }, { status: 'inactive' }, { quota: 5, quota_used: 5 }, { expires_at: '2020-01-01T00:00:00Z' },
    { group: { id: 42, status: 'inactive' } }, { key: '  ' },
  ])('rejects unusable or mismatched records returned from a direct link (%o)', async overrides => {
    routeState.query = { connect: '1', key_id: '73' }
    getKeyById.mockResolvedValueOnce({ ...createApiKey(), id: 73, ...overrides })
    const wrapper = await mountView()
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('apiKey')).toBe('')
    expect(wrapper.get('[role="alert"]').text()).not.toBe('')
    getKeyById.mockResolvedValueOnce({ ...createApiKey(), id: 73 })
    await wrapper.get('[role="dialog"] [data-test="retry-page"]').trigger('click')
    await flushPromises()
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('keyRecord').id).toBe(73)
  })

  it('allows the team shortcut only with the site flag and full user mode', async () => {
    routeState.query = {}
    getPublicSettings.mockResolvedValue({ teams_enabled: true })
    const wrapper = await mountView()
    expect(wrapper.getComponent('[data-testid="team-keys-shortcut"]').props('to')).toBe('/teams?tab=keys')
    reactive(auth).isSimpleMode = true
    await nextTick()
    expect(wrapper.find('[data-testid="team-keys-shortcut"]').exists()).toBe(false)
  })

  it('opens an authenticated key chooser without selecting a key or showing configuration', async () => {
    routeState.query = { connect: '1' }
    setKeys(createApiKey(), { ...createApiKey(), id: 2, name: 'Self test', pelican_self_test: true })
    const wrapper = await mountView()
    const chooser = wrapper.get('[role="dialog"]')
    expect(chooser.text()).toContain('pelicanTests.self.managedKey')
    expect(chooser.find('[data-testid="choose-connection-key-2"]').exists()).toBe(false)
    expect(chooser.findComponent(RouterLinkStub).exists()).toBe(false)
    expect(wrapper.find('[data-testid="choose-connection-key-1"]').exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
    expect(createKey).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="choose-connection-key-1"]').trigger('click')
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(true)
  })

  it('windows a growing connection chooser without losing list semantics or its chosen key', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    routeState.query = { connect: '1' }
    const keys = Array.from({ length: 120 }, (_, index) => ({ ...createApiKey(), id: index + 1, name: `Connection ${index + 1}` }))
    listKeys.mockImplementation(async (page: number, size: number) => size === 10
      ? { items: keys.slice((page - 1) * 10, page * 10), total: 120, page, pages: 12 }
      : { items: [createApiKey()], total: 1, page: 1, pages: 1 })
    const wrapper = await mountView()
    for (let page = 2; page <= 12; page++) {
      await wrapper.get('[role="dialog"] [data-test="load-more"]').trigger('click')
      await flushPromises()
    }
    expect(wrapper.get('[role="dialog"]').getComponent({ name: 'DocumentRows' }).props('items')).toHaveLength(120)
    const records = wrapper.findAll('[role="dialog"] [data-document-row]')
    expect(records.length).toBeGreaterThan(0)
    expect(records.length).toBeLessThan(100)
    const choice = wrapper.get('[data-testid="choose-connection-key-1"]')
    expect(choice.element.parentElement?.tagName).toBe('LI')
    await choice.trigger('click')
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(true)
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('keyRecord').name).toBe('Connection 1')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(createKey).not.toHaveBeenCalled()
  })

  it.each(['key', 'key_id'])('resolves a requested %s through getById even when absent from the current list', async (param) => {
    routeState.query = { connect: '1', [param]: '73' }
    getKeyById.mockResolvedValue({ ...createApiKey(), id: 73, name: 'Other page key' })
    const wrapper = await mountView()
    expect(getKeyById).toHaveBeenCalledWith(73, { signal: expect.any(AbortSignal) })
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(true)
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('keyRecord')).toMatchObject({ id: 73, name: 'Other page key' })
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('apiKey')).toBe('sk-test-key')
  })

  it('never opens the setup modal for an app-managed key from a direct link', async () => {
    routeState.query = { connect: '1', key_id: '73' }
    getKeyById.mockResolvedValue({ ...createApiKey(), id: 73, key: '' })
    const wrapper = await mountView()
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
    expect(wrapper.get('[role="dialog"]').text()).toContain('apps.managed')
  })

  it('honors the Pelican flag in a direct connection and full management even if a key value is present', async () => {
    routeState.query = { view: 'table', connect: '1', key_id: '73' }
    const key = { ...createApiKey(), id: 73, pelican_self_test: true }
    getKeyById.mockResolvedValue(key)
    setKeys(key)
    const wrapper = await mountView()
    expect(wrapper.get('[role="dialog"]').text()).toContain('pelicanTests.self.managedKey')
    const connection = wrapper.getComponent({ name: 'UseKeyModal' })
    expect(connection.props('show')).toBe(false)
    expect(connection.props('apiKey')).toBe('')
    expect(wrapper.find('.keys-key-copy').exists()).toBe(false)
    expect(wrapper.find('.keys-status-switch').exists()).toBe(false)
    expect(wrapper.get('.keys-group-button').attributes('disabled')).toBeDefined()
    const table = wrapper.getComponent({ name: 'DataTable' })
    expect(table.props('data')[0].key).toBe('')
    table.vm.$emit('update:selectedKeys', [73])
    await nextTick()
    expect(table.props('selectedKeys')).toEqual([])
    expect(await table.props('rename')(key, 'change')).toBe(false)
    expect(updateKey).not.toHaveBeenCalled()
  })

  it('clears directed query state on direct modal close without reopening the old intermediary', async () => {
    routeState.query = { connect: '1', key_id: '73', preserved: 'yes' }
    getKeyById.mockResolvedValue({ ...createApiKey(), id: 73 })
    const wrapper = await mountView()
    const connection = wrapper.findComponent({ name: 'UseKeyModal' })
    expect(connection.props('keyRecord').id).toBe(73)
    connection.vm.$emit('close')
    await nextTick()
    expect(connection.props('show')).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(routerReplace).toHaveBeenCalledWith({ path: '/keys', query: { preserved: 'yes' } })
    expect(createKey).not.toHaveBeenCalled()
  })

  it('does not configure a stale key when a directed API lookup is denied', async () => {
    routeState.query = { connect: '1', key: '73' }
    getKeyById.mockRejectedValue(new Error('Key unavailable'))
    const wrapper = await mountView()
    expect(wrapper.get('[role="alert"]').text()).toBe('Key unavailable')
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
  })

  it('checks the primary subscription before opening a directory key and retries failed reads', async () => {
    routeState.query = { connect: '1', key: '73' }
    const group = { id: 7, status: 'active', subscription_type: 'subscription', platform: 'openai' } as Group
    getKeyById.mockResolvedValue({ ...createApiKey(), id: 73, group_id: 7, group_ids: [7, 8], group })
    getAvailableGroups.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ ...group, id: 8 }])
      .mockResolvedValueOnce([group])
    const view = await mountView()
    const modal = view.getComponent({ name: 'UseKeyModal' })
    expect(modal.props('apiKey')).toBe('')
    expect(view.get('[role="alert"]').text()).toContain('Could not load available groups')
    await view.get('[data-test="retry-page"]').trigger('click')
    await flushPromises()
    expect(modal.props('show')).toBe(false)
    expect(view.get('[role="alert"]').text()).toContain('primary group is unavailable')
    await view.get('[data-test="retry-page"]').trigger('click')
    await flushPromises()
    expect(modal.props('keyRecord').id).toBe(73)
  })

  it('discards an outstanding primary group check when the user switches accounts', async () => {
    const group = setConnectionKey()
    const view = await mountView()
    const pending = deferred<Group[]>()
    getAvailableGroups.mockReturnValueOnce(pending.promise)
    await view.get('[data-testid="connect-key-row"]').trigger('click')
    const signal = getAvailableGroups.mock.lastCall![0]
    expect(view.getComponent({ name: 'UseKeyModal' }).props('apiKey')).toBe('')
    reactive(auth).user = { id: 42 }
    await flushPromises()
    expect(signal.aborted).toBe(true)
    pending.resolve([group])
    await flushPromises()
    expect(view.getComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
  })

  it('returns to the chosen client with only the new key ID after creating from Connect', async () => {
    routeState.query = { create: '1', returnTo: 'connect', client: 'codex', preserved: 'yes' }
    getAvailableGroups.mockResolvedValue([{ id: 42, name: 'Everyday', platform: 'openai', status: 'active' }])
    createKey.mockResolvedValue({ ...createApiKey(), id: 27, group_id: 42, key: 'fixture-secret' })
    const wrapper = await mountView()
    expect(routerReplace).toHaveBeenCalledWith({ path: '/keys', query: { preserved: 'yes' } })
    await wrapper.get('[data-testid="key-form-name"]').setValue('Code')
    await wrapper.getComponent('[data-testid="key-form-group"]').vm.$emit('update:modelValue', 42)
    await submitKeyForm(wrapper)
    expect(routerReplace).toHaveBeenLastCalledWith({ path: '/connect', query: { key: '27', client: 'codex' } })
    expect(copyToClipboard).not.toHaveBeenCalled()
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
  })

  it('navigates with only the saved ID and waits for an explicit action before opening setup', async () => {
    const group = setConnectionKey()
    const saved = { ...createApiKey(), id: 27, group_id: 42, name: 'Created by server', key: 'sk-real-response' }
    createKey.mockResolvedValue(saved)
    const wrapper = await mountView()
    await fillNewKey(wrapper, 'New key')
    setKeys({ ...saved, group })
    await submitKeyForm(wrapper)
    expect(createKey).toHaveBeenCalledOnce()
    expect(copyToClipboard).not.toHaveBeenCalled()
    expect(routerPush).toHaveBeenCalledWith({ path: '/connect', query: { key: '27' } })
    expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('apiKey')).toBe('')
    expect(wrapper.find('#key-form').exists()).toBe(false)
    await wrapper.get('[data-testid="connect-key-row"]').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('keyRecord')).toMatchObject({ id: 27, name: 'Created by server' })
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('apiKey')).toBe('sk-real-response')
  })

  it('keeps failed creates editable and never opens connection on failure', async () => {
    createKey.mockRejectedValue(new Error('Denied'))
    const wrapper = await mountView()
    await fillNewKey(wrapper, 'Retry me')
    await submitKeyForm(wrapper)
    expect(wrapper.find('#key-form').exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
    expect(createKey).toHaveBeenCalledOnce()
    expect(showError).toHaveBeenCalledWith('keys.failedToSave')
  })

  describe('new key expiration', () => {
    beforeEach(() => { vi.stubEnv('TZ', 'America/Los_Angeles') })
    afterEach(() => { vi.unstubAllEnvs() })

    const openExpiration = async (now: string) => {
      vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now))
      const wrapper = await mountView()
      await fillNewKey(wrapper, 'Temporary')
      await wrapper.get('[data-testid="key-limits"] summary').trigger('click')
      await wrapper.get('[aria-label="Expires"]').trigger('click')
      return wrapper
    }

    it.each([
      ['ten minutes', '2026-12-02T18:00:00Z', '2026-12-02T10:10', '2026-12-02T18:10:00.000Z'],
      ['across midnight', '2026-12-03T07:55:00Z', '2026-12-03T00:05', '2026-12-03T08:05:00.000Z'],
      ['across the DST jump', '2026-03-08T09:55:00Z', '2026-03-08T03:05', '2026-03-08T10:05:00.000Z'],
      ['the first occurrence during the DST fold', '2026-11-01T07:55:00Z', '2026-11-01T01:05', '2026-11-01T08:05:00.000Z'],
    ])('submits the selected local minute in UTC for %s', async (_, now, input, expected) => {
      const wrapper = await openExpiration(now)
      await wrapper.get('input[type="datetime-local"]').setValue(input)
      await submitKeyForm(wrapper)
      expect(createKey).toHaveBeenCalledOnce()
      expect(createKey.mock.calls[0][6]).toBe(expected)
    })

    it.each([
      ['past minute', '2026-12-02T18:00:00Z', '2026-12-02T09:59'],
      ['current minute', '2026-12-02T18:00:00Z', '2026-12-02T10:00'],
      ['enabled but empty', '2026-12-02T18:00:00Z', ''],
      ['nonexistent local minute', '2026-03-08T09:55:00Z', '2026-03-08T02:05'],
    ])('keeps the form open for %s', async (_, now, input) => {
      const wrapper = await openExpiration(now)
      await wrapper.get('input[type="datetime-local"]').setValue(input)
      await wrapper.get('#key-form').trigger('submit')
      expect(createKey).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('keys.expirationMustBeFuture')
      expect(wrapper.find('#key-form').exists()).toBe(true)
    })
  })

  it('leaves edits in the existing list and passes key context into request records', async () => {
    setKeys({ ...createApiKey(), group_id: 42 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await submitKeyForm(wrapper)
    expect(updateKey).toHaveBeenCalled()
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
    await getButtonByText(wrapper, 'Requests').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: { view: 'records', api_key_id: '1' } })
  })

  it('loads another page of real keys while preserving chooser search', async () => {
    routeState.query = { connect: '1' }
    const wrapper = await mountView()
    await wrapper.get('#connection-key-search').setValue('Billing app')
    listKeys.mockResolvedValue({ items: [{ ...createApiKey(), id: 42, name: 'Billing app' }], total: 12, page: 1, page_size: 10, pages: 2 })
    await wrapper.get('#connection-key-search').element.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(listKeys).toHaveBeenLastCalledWith(1, 10, expect.objectContaining({ search: 'Billing app' }), expect.objectContaining({ signal: expect.any(AbortSignal) }))
    listKeys.mockResolvedValue({ items: [{ ...createApiKey(), id: 43, name: 'Second billing key' }], total: 12, page: 2, page_size: 10, pages: 2 })
    await wrapper.get('#connection-key-search').setValue('Unsubmitted search')
    await wrapper.get('[role="dialog"] [data-test="load-more"]').trigger('click')
    await flushPromises()
    expect(listKeys).toHaveBeenLastCalledWith(2, 10, expect.objectContaining({ search: 'Billing app' }), expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(wrapper.find('[data-testid="choose-connection-key-42"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="choose-connection-key-43"]').exists()).toBe(true)
    expect(wrapper.findAllComponents({ name: 'InfiniteListSentinel' }).at(-1)!.props('hasMore')).toBe(false)
  })


  it('retries a failed chooser append and rejects obsolete results after a new search', async () => {
    routeState.query = { connect: '1' }
    const wrapper = await mountView()
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), id: 42 }], total: 12, page: 1, pages: 2 })
    await wrapper.get('[role="dialog"] form').trigger('submit')
    await flushPromises()
    listKeys.mockRejectedValueOnce(new Error('temporarily unavailable'))
    await wrapper.get('[role="dialog"] [data-test="load-more"]').trigger('click'); await flushPromises()
    expect(wrapper.find('[data-testid="choose-connection-key-42"]').exists()).toBe(true)
    expect(wrapper.findAllComponents({ name: 'InfiniteListSentinel' }).at(-1)!.props('error')).toBe('temporarily unavailable')
    let finishOld!: (data: any) => void
    listKeys.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve }))
    await wrapper.get('[role="dialog"] [data-test="retry-page"]').trigger('click'); await flushPromises()
    expect(listKeys.mock.lastCall?.[0]).toBe(2)
    const oldSignal = listKeys.mock.lastCall?.[3]?.signal as AbortSignal
    await wrapper.get('#connection-key-search').setValue('new')
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), id: 99 }], total: 1, page: 1, pages: 1 })
    await wrapper.get('[role="dialog"] form').trigger('submit')
    await flushPromises()
    finishOld({ items: [{ ...createApiKey(), id: 43 }], total: 12, page: 2, pages: 2 }); await flushPromises()
    expect(oldSignal.aborted).toBe(true)
    expect(wrapper.find('[data-testid="choose-connection-key-99"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="choose-connection-key-42"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="choose-connection-key-43"]').exists()).toBe(false)
  })

  it('clears a previously set quota when its amount is zero', async () => {
    setKeys({ ...createApiKey(), group_id: 42, quota: 25 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('#key-total-quota').setValue(0)
    await submitKeyForm(wrapper)
    expect(updateKey).toHaveBeenCalledWith(1, expect.objectContaining({ quota: 0 }))
  })

  it('forwards the selected row and settings directly to the common connection modal', async () => {
    const settings = { api_base_url: 'https://api.example.com', hide_ccs_import_button: true }
    getPublicSettings.mockResolvedValue(settings)
    const wrapper = await mountView()
    await wrapper.get('[data-testid="connect-key-row"]').trigger('click')
    const connection = wrapper.findComponent({ name: 'UseKeyModal' })
    expect(connection.props('show')).toBe(true)
    expect(connection.props('keyRecord')).toMatchObject({ id: 1, key: 'sk-test-key' })
    expect(connection.props('publicSettings')).toEqual(settings)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    connection.vm.$emit('close')
    await nextTick()
    expect(connection.props('show')).toBe(false)
    expect(connection.props('keyRecord')).toBeNull()
  })

  it('preserves metadata while native Claude follows client defaults', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ models: [{ slug: 'claude-opus-5-5' }] }) }))
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    setConnectionKey('anthropic')
    getPublicSettings.mockResolvedValue({
      api_base_url: 'https://api.example.com', site_name: 'Ritel SI',
      ccs_import_config: { profiles: [{
        id: 'my-claude', label: 'Claude Code', platform: 'anthropic', app: 'claude',
        parameters: { model: 'configured-model', name: '{{siteName}} / {{keyName}}', usageAutoInterval: 0 }
      }] }
    })
    const wrapper = await mountView(true)
    await wrapper.get('[data-testid="connect-key-row"]').trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    await wrapper.get('[data-testid="connection-ccs-my-claude"]').trigger('click')
    expect(open).toHaveBeenCalledOnce()
    const params = new URL(String(open.mock.calls[0]?.[0])).searchParams
    expect(params.get('model')).toBeNull()
    expect(params.get('name')).toMatch(/ \/ test-key$/)
    expect(params.get('apiKey')).toBe('sk-test-key')
    expect(params.get('usageAutoInterval')).toBe('0')
    expect(wrapper.findAll('[role="dialog"]')).toHaveLength(1)
  })

  it('offers every application tab and imports only the chosen app with the exact selected key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ models: [{ slug: 'gpt-6.1-sol' }] }) }))
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    setConnectionKey()
    getPublicSettings.mockResolvedValue({
      ccs_import_config: { profiles: [
        { id: 'claude', label: 'Claude Code', platform: 'openai', app: 'claude', parameters: { model: 'model-b' } },
        { id: 'opencode', label: 'OpenCode', platform: 'openai', app: 'opencode', parameters: { model: 'model-b' } },
      ] }
    })
    const wrapper = await mountView(true)
    await wrapper.get('[data-testid="connect-key-row"]').trigger('click')
    await vi.dynamicImportSettled()
    expect(open).not.toHaveBeenCalled()
    expect(wrapper.findAll('[data-app-tab]').map(tab => tab.attributes('data-app-tab'))).toEqual([
      'codex', 'claude', 'claude-desktop', 'opencode', 'openclaw', 'gemini', 'agy', 'grok', 'hermes', 'pi', 'mcode', 'kimi', 'dsh', 'omp'
    ])
    expect(wrapper.get('[data-app-tab="codex"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.findAll('[data-testid^="connection-ccs-"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="connection-ccs-openai-codex"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="connection-ccs-claude"]').exists()).toBe(false)
    await wrapper.get('[data-app-tab="claude"]').trigger('click')
    expect(open).not.toHaveBeenCalled()
    expect(wrapper.get('[data-app-tab="claude"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.findAll('[data-testid^="connection-ccs-"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="connection-ccs-openai-codex"]').exists()).toBe(false)
    await flushPromises()
    await wrapper.get('[data-testid="connection-ccs-claude"]').trigger('click')
    expect(open).toHaveBeenCalledOnce()
    const params = new URL(String(open.mock.calls[0]?.[0])).searchParams
    expect(params.get('app')).toBe('claude')
    expect(params.get('model')).toBe('gpt-6.1-sol')
    expect(params.get('apiKey')).toBe('sk-test-key')
    expect(params.get('apiFormat')).toBe('openai_responses')
    expect(wrapper.findAll('[role="dialog"]')).toHaveLength(1)
  })

  it('keeps an authorized quick setup on focus but withdraws the script if the primary group disappears', async () => {
    const read = vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ models: [{ slug: 'gpt-6-luna' }] }) })
    vi.stubGlobal('fetch', read)
    const group = setConnectionKey()
    const view = await mountView(true)
    await view.get('[data-testid="connect-key-row"]').trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    await view.get('[data-testid="quick-config-button"]').trigger('click')
    await flushPromises()
    await view.get('[data-testid="quick-config-windows-tab"]').trigger('click')
    const checking = deferred<Group[]>()
    getAvailableGroups.mockReturnValueOnce(checking.promise)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(view.get('[data-testid="quick-config-download"]').attributes('disabled')).toBeDefined()
    expect(view.get('[data-testid="quick-config-copy"]').attributes('disabled')).toBeDefined()
    checking.resolve([group])
    await flushPromises()
    expect(view.get('[data-testid="quick-config-download"]').attributes('disabled')).toBeUndefined()
    expect(view.get('[data-testid="quick-config-windows-tab"]').attributes('aria-selected')).toBe('true')
    getAvailableGroups.mockResolvedValue([])
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(view.find('[data-testid="quick-config-download"]').exists()).toBe(false)
    expect(view.get('[role="alert"]').text()).toContain('primary group is unavailable')
    expect(read).toHaveBeenCalledOnce()
  })

  it('blocks quick configuration until the selected key has a verified Codex model, including after a 403', async () => {
    const pending = deferred<Response>()
    const fetchModels = vi.fn().mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ ok: true, text: async () => JSON.stringify({ models: [{ slug: 'gpt-6-luna' }] }) })
    vi.stubGlobal('fetch', fetchModels)
    setConnectionKey()
    const view = await mountView(true)
    await view.get('[data-testid="connect-key-row"]').trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    const quick = () => view.get<HTMLButtonElement>('[data-testid="quick-config-button"]')
    expect(quick().element.disabled).toBe(true)
    pending.resolve(new Response(null, { status: 403 }))
    await flushPromises()
    expect(quick().element.disabled).toBe(true)
    expect(view.find('[data-testid="quick-config-download"]').exists()).toBe(false)
    await view.get('[data-testid="models-retry"]').trigger('click')
    await flushPromises()
    expect(quick().element.disabled).toBe(false)
    await quick().trigger('click')
    await flushPromises()
    expect(view.get('[data-testid="quick-config-selection"]').text()).toBe('gpt-6-luna')
    expect(fetchModels).toHaveBeenCalledTimes(2)
  })

  it('keeps a non-default routed Codex model and file catalog in both quick setup scripts', async () => {
    const models = [{ slug: 'claude-opus-5-5' }, { slug: 'claude-sonnet-5-5' }]
    const read = vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ models }) })
    vi.stubGlobal('fetch', read)
    setConnectionKey('anthropic')
    const view = await mountView(true)
    await view.get('[data-testid="connect-key-row"]').trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    await view.get('[data-app-tab="codex"]').trigger('click')
    await view.get('[data-testid="application-model-picker"] input[value="claude-sonnet-5-5"]').setValue()
    await view.get('[data-testid="codex-model-catalog-mode"]').setValue('file')
    await view.get('[data-testid="quick-config-button"]').trigger('click')
    await flushPromises()
    expect(read).toHaveBeenCalledOnce()
    expect(view.get('[data-testid="quick-config-selection"]').text()).toBe('claude-sonnet-5-5')
    expect(view.get<HTMLInputElement>('[data-testid="quick-config-import-catalog"]').element.checked).toBe(true)
    for (const target of ['unix', 'windows']) {
      await view.get(`[data-testid="quick-config-${target}-tab"]`).trigger('click')
      const script = view.get('pre').text()
      const payload = target === 'unix' ? script.match(/PAYLOAD='([^']+)'/) : script.match(/\$configPayload = @\(\s*'([^']+)'/)
      const config = atob(payload![1])
      expect(config).toContain('model = "claude-sonnet-5-5"\nreview_model = "claude-sonnet-5-5"')
      expect(config).not.toContain('service_tier')
      expect(config).toContain('supports_websockets = false')
    }
    await view.get('[data-test="close-dialog"]').trigger('click')
    await flushPromises()
    expect(view.get('[data-app-tab="codex"]').attributes('aria-selected')).toBe('true')
    expect(view.get<HTMLInputElement>('[data-testid="application-model-picker"] input:checked').element.value).toBe('claude-sonnet-5-5')
  })

  it('passes the selected Codex effort and verified local catalog to both quick setup scripts', async () => {
    const models = [{ slug: 'gpt-6.2-sol' }, {
      slug: 'gpt-6.3-astra', supported_reasoning_levels: [{ effort: 'high' }, { effort: 'persistent' }],
      model_messages: { persistent_turn_budget: { budget_seconds: 86400, deadline_template: '{{ deadline }}', instructions: 'Use the clock.' } },
    }]
    const fetchModels = vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ models }) })
    vi.stubGlobal('fetch', fetchModels)
    setConnectionKey()
    getPublicSettings.mockResolvedValue({ api_base_url: 'https://api.example.com' })
    const wrapper = await mountView(true)
    await wrapper.get('[data-testid="connect-key-row"]').trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    await wrapper.get('[data-testid="codex-persistent"]').trigger('click')
    await wrapper.get('[data-testid="codex-model-catalog-mode"]').setValue('file')
    await wrapper.get('[data-testid="quick-config-button"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="quick-config-selection"]').text()).toBe('gpt-6.3-astrapersistent')
    const mode = wrapper.get<HTMLSelectElement>('[data-testid="quick-config-catalog-mode"]')
    expect(mode.element.value).toBe('file')
    expect(mode.get('option[value="none"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="quick-config-catalog-ready"]').exists()).toBe(true)
    expect(fetchModels).toHaveBeenCalledTimes(1)
    for (const target of ['unix', 'windows']) {
      await wrapper.get(`[data-testid="quick-config-${target}-tab"]`).trigger('click')
      const script = wrapper.get('pre').text()
      const payload = target === 'unix' ? script.match(/PAYLOAD='([^']+)'/) : script.match(/\$configPayload = @\(\s*'([^']+)'/)
      expect(atob(payload![1])).toContain('model_reasoning_effort = "persistent"')
    }
  })

  it('retains quick configuration and returns to the same direct connection modal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ models: [{ slug: 'gpt-6-luna' }] }) }))
    setConnectionKey()
    const wrapper = await mountView(true)
    await wrapper.get('[data-testid="connect-key-row"]').trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    await wrapper.get('[data-testid="quick-config-button"]').trigger('click')
    await flushPromises()
    const quick = wrapper.findComponent({ name: 'CodexQuickConfigModal' })
    expect(quick.props('show')).toBe(true)
    expect(quick.props('apiKey')).toBe('sk-test-key')
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
    quick.vm.$emit('close')
    await flushPromises()
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('show')).toBe(true)
    expect(wrapper.findComponent({ name: 'UseKeyModal' }).props('keyRecord').id).toBe(1)
  })

  it('allows deleting a Pelican key but keeps app keys in the grants page', async () => {
    setKeys(
      { ...createApiKey(), key: '', pelican_self_test: true },
      { ...createApiKey(), id: 2, key: '' },
    )
    const wrapper = await mountView()
    expect(wrapper.text()).toContain('pelicanTests.self.managedKey')
    expect(wrapper.text()).not.toContain('keys.selectGroup')
    expect(wrapper.findAllComponents(RouterLinkStub).filter(link => link.props('to') === '/settings/app-grants')).toHaveLength(1)
    expect(wrapper.find('[data-testid="magpie-import-button"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('common.edit')
    await getButtonByText(wrapper, 'common.delete').trigger('click')
    const confirm = wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(d => d.props('show'))!
    expect(confirm.props('message')).toBe('pelicanTests.self.deleteKey')
    confirm.vm.$emit('confirm')
    await flushPromises()
    expect(keysAPI.delete).toHaveBeenCalledWith(1)
  })

  it('keeps usage available alongside risk notices', async () => {
    const wrapper = await mountView()
    expect(wrapper.find('user-key-risk-notices-stub').exists()).toBe(true)
    expect(wrapper.get('[data-test="columns"]').text()).toContain('usage')
  })

  it.each([false, true])('keeps long group names, usage and group editing available in mobile cards (multiple groups: %s)', async (multiple) => {
    stubNarrowViewport()
    const group = {
      id: 42,
      name: '【演示分组】团队统一接口-多语言超长分组名称-Mobile-Preview-Alpha',
      platform: 'openai',
      subscription_type: 'standard',
      rate_multiplier: 0.7,
    } as Group
    const additionalGroup = { ...group, id: 43, name: 'Additional group' }
    const key = {
      ...createApiKey(),
      group_id: group.id,
      group_ids: multiple ? [group.id, additionalGroup.id] : [group.id],
      group,
      quota: 100,
      quota_used: 42,
    }
    setKeys(key)
    getAvailableGroups.mockResolvedValue([group, additionalGroup])
    getDashboardApiKeysUsage.mockResolvedValue({
      stats: { 1: { api_key_id: 1, today_actual_cost: 1.2345, total_actual_cost: 31.5678 } },
    })

    const wrapper = await mountView(true)
    const groupField = wrapper.get('.keys-group-button')
    expect(groupField.text()).toContain(group.name)
    if (multiple) expect(groupField.text()).toContain('+1')
    const usage = wrapper.get('[data-test="key-details"]').text().replace(/\s+/g, '')
    expect(wrapper.get('[data-testid="key-today-usage"]').text()).toBe('$1.23')
    expect(usage).toContain('Last30days$31.5678')
    expect(usage).toContain('Quota$42.0000/$100.00')
    expect(wrapper.get('.key-quota-values').findAll('.key-usage-amount').map(amount => amount.text())).toEqual(['$42.0000', '$100.00'])
    expect(getDashboardApiKeysUsage).toHaveBeenCalledWith([key.id], expect.objectContaining({ signal: expect.any(AbortSignal) }))

    await groupField.trigger('click')
    await flushPromises()
    if (multiple) {
      expect(wrapper.get('[role="dialog"]').exists()).toBe(true)
      expect(wrapper.getComponent('[data-testid="key-form-group"]').props('modelValue')).toBe(group.id)
      expect(wrapper.get<HTMLInputElement>(`[data-testid="key-additional-groups"] input[value="${additionalGroup.id}"]`).element.checked).toBe(true)
    } else {
      expect(wrapper.get('input[placeholder="keys.searchGroup"]').exists()).toBe(true)
    }
  })

  it('preserves large quota values in independently wrapping amount units', async () => {
    stubNarrowViewport()
    setKeys({ ...createApiKey(), quota: 999999999999.99, quota_used: 888888888888.88 })
    const wrapper = await mountView(true)
    const quota = wrapper.get('.key-quota-values')
    expect(quota.findAll('.key-usage-amount').map(amount => amount.text())).toEqual(['$888888888888.8800', '$999999999999.99'])
    expect(quota.text().replace(/\s+/g, '')).toBe('$888888888888.8800/$999999999999.99')
  })

  it('shows model policy editing only to administrators', async () => {
    const ordinaryView = await mountView()
    await getButtonByText(ordinaryView, 'common.edit').trigger('click')
    expect(ordinaryView.find('[data-test="edit-key-model-policy"]').exists()).toBe(false)
    ordinaryView.unmount()

    auth.isAdmin = true
    const adminView = await mountView()
    await getButtonByText(adminView, 'common.edit').trigger('click')
    await adminView.get('[data-test="edit-key-model-policy"]').trigger('click')
    expect(adminView.getComponent({ name: 'ApiKeyModelPolicyDialog' }).props('show')).toBe(true)
    expect(adminView.getComponent({ name: 'ApiKeyModelPolicyDialog' }).props('apiKey').id).toBe(1)
  })

  it('preserves unsaved key details when administrator model settings are saved', async () => {
    auth.isAdmin = true
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), group_id: 42 }], total: 1 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('[data-testid="key-form-name"]').setValue('Unsaved name')
    wrapper.getComponent({ name: 'ApiKeyModelPolicyDialog' }).vm.$emit('updated', {
      ...createApiKey(), group_id: 42, model_mapping: { 'gpt-6.1-sol': 'gpt-5.6-sol' }, reasoning_effort: 'high', allow_long_context: false
    })
    await nextTick()
    expect((wrapper.get('[data-testid="key-form-name"]').element as HTMLInputElement).value).toBe('Unsaved name')
    await submitKeyForm(wrapper)
    expect(updateKey).toHaveBeenCalledWith(1, expect.objectContaining({ name: 'Unsaved name' }))
    expect(updateKey.mock.calls[0][1]).not.toHaveProperty('model_mapping')
    expect(updateKey.mock.calls[0][1]).not.toHaveProperty('reasoning_effort')
    expect(updateKey.mock.calls[0][1]).not.toHaveProperty('allow_long_context')
  })

  it('creates a daily-only key with the rate switch off', async () => {
    const wrapper = await mountView()
    await fillNewKey(wrapper, 'daily')
    expect(wrapper.get('[data-test="toggle-rate-limit"]').attributes('aria-checked')).toBe('false')
    await wrapper.get('#key-daily-quota').setValue('10.25')
    await wrapper.get('#key-form').trigger('submit')
    await flushPromises()
    expect(createKey.mock.calls[0][7]).toEqual({ rate_limit_5h: 0, rate_limit_1d: 10.25, rate_limit_7d: 0 })
    wrapper.unmount()
  })

  it('keeps daily spending independent when disabling 5h and 7d or resetting their usage', async () => {
    const key = { ...createApiKey(), group_id: 1, rate_limit_1d: 10, usage_1d: 8, rate_limit_5h: 4, rate_limit_7d: 50 }
    listKeys.mockResolvedValueOnce({ items: [key], total: 1 })
    updateKey.mockResolvedValueOnce(key)
    const wrapper = await mountView()
    expect(wrapper.get('.key-usage-cell .key-quota-values').attributes('data-tone')).toBe('orange')
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await getButtonByText(wrapper, 'keys.resetRateLimitUsage').trigger('click')
    wrapper.findAllComponents({ name: 'ConfirmDialog' })
      .find(dialog => dialog.props('title') === 'keys.resetRateLimitTitle')!.vm.$emit('confirm')
    await flushPromises()
    expect(updateKey).toHaveBeenCalledWith(key.id, { reset_rate_limit_usage: true })
    await wrapper.get('[data-test="toggle-rate-limit"]').trigger('click')
    await wrapper.get('#key-form').trigger('submit')
    await flushPromises()
    expect(updateKey).toHaveBeenLastCalledWith(key.id, expect.objectContaining({
      rate_limit_5h: 0, rate_limit_1d: 10, rate_limit_7d: 0
    }))
    wrapper.unmount()
  })

  it('resets only today after confirmation and preserves unsaved daily limit edits', async () => {
    const key = { ...createApiKey(), group_id: 1, quota: 100, quota_used: 65, rate_limit_1d: 10, usage_1d: 10 }
    listKeys.mockResolvedValueOnce({ items: [key], total: 1 })
    updateKey.mockResolvedValueOnce({ ...key, usage_1d: 0 })
    const wrapper = await mountView()
    expect(wrapper.text()).toContain('keys.dailyExhausted')
    expect(wrapper.find('[data-testid="reset-key-rate-limit"]').exists()).toBe(false)
    expect(wrapper.get('.keys-status-switch').attributes('aria-checked')).toBe('true')
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    expect(wrapper.text()).not.toContain('keys.rateLimit5h')
    await wrapper.get('#key-daily-quota').setValue('15')
    await wrapper.get('[data-test="reset-daily"]').trigger('click')
    expect(updateKey).not.toHaveBeenCalled()
    const confirmation = wrapper.findAllComponents({ name: 'ConfirmDialog' })
      .find(dialog => dialog.props('title') === 'keys.resetDaily')!
    expect(confirmation.props('show')).toBe(true)
    expect(confirmation.props('message')).toBe('Reset test-key ($10.0000)?')
    confirmation.vm.$emit('confirm')
    await flushPromises()
    expect(updateKey).toHaveBeenCalledWith(key.id, { reset_daily_quota: true })
    expect(wrapper.text()).not.toContain('keys.dailyExhausted')
    expect(wrapper.getComponent({ name: 'DataTable' }).props('data')[0]).toMatchObject({ usage_1d: 0, quota_used: 65 })
    expect((wrapper.get('#key-daily-quota').element as HTMLInputElement).value).toBe('15')
    await wrapper.get('#key-daily-quota').setValue('')
    await wrapper.get('#key-form').trigger('submit')
    await flushPromises()
    expect(updateKey).toHaveBeenLastCalledWith(key.id, expect.objectContaining({ rate_limit_1d: 0, quota: 100 }))
    wrapper.unmount()
  })

  it.each(['initial', 'poll'])('ignores pre-reset counters from a late %s read and lets the user retry a failed reset', async phase => {
    const key = { ...createApiKey(), rate_limit_1d: 5, usage_1d: 5, usage_7d: 12 }
    setKeys(key)
    const late = deferred<unknown>()
    if (phase === 'poll') getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: { 1: { today_actual_cost: 1, total_actual_cost: 8 } } })
    getDashboardApiKeysUsage.mockReturnValueOnce(late.promise)
    const wrapper = await mountView()
    if (phase === 'poll') await vi.advanceTimersByTimeAsync(5000)
    const signal = getDashboardApiKeysUsage.mock.lastCall?.[1].signal
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('[data-test="reset-daily"]').trigger('click')
    const dialog = wrapper.getComponent({ name: 'ConfirmDialog' })
    updateKey.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ ...key, usage_1d: 0 })
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('keys.dailyResetFailed')
    expect(wrapper.text()).toContain('keys.dailyExhausted')
    dialog.vm.$emit('confirm')
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(updateKey).toHaveBeenCalledTimes(2)
    expect(signal.aborted).toBe(phase === 'poll')
    late.resolve({ stats: { 1: { today_actual_cost: 2, total_actual_cost: 9 } }, quotas: { 1: key } })
    await flushPromises()
    expect(wrapper.getComponent({ name: 'DataTable' }).props('data')[0]).toMatchObject({ usage_1d: 0, usage_7d: 12 })
    expect(wrapper.get('[data-testid="key-today-usage"]').text()).toBe(phase === 'initial' ? '$2.00' : '$1.00')
    expect(wrapper.text()).not.toContain('keys.dailyExhausted')
  })

  it('refreshes spending and both quotas together every five seconds without touching edits', async () => {
    const key = { ...createApiKey(), quota: 100, quota_used: 12, rate_limit_1d: 10, usage_1d: 1 }
    setKeys(key)
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('#key-daily-quota').setValue('20')
    getDashboardApiKeysUsage.mockResolvedValue({
      stats: { 1: { api_key_id: 1, today_actual_cost: 19, total_actual_cost: 88 } },
      quotas: { 1: { ...key, quota_used: 21, usage_1d: 10 } },
    })
    await vi.advanceTimersByTimeAsync(4999)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(2)
    expect(getConcurrency).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="key-today-usage"]').text()).toBe('$19.00')
    expect(wrapper.get('[data-testid="key-total-usage"]').text()).toBe('$88.0000')
    expect(wrapper.get('[data-test="key-details"] .key-quota-values').text()).toContain('$21.0000')
    expect(wrapper.get('.key-usage-cell .key-quota-values').text()).toContain('$10.00')
    expect(wrapper.text()).toContain('keys.dailyExhausted')
    expect((wrapper.get('#key-daily-quota').element as HTMLInputElement).value).toBe('20')
    expect(listKeys).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('skips overlapping requests, pauses while hidden and discards late usage after resuming', async () => {
    setKeys(createApiKey())
    const wrapper = await mountView()
    const slow = deferred<unknown>()
    getDashboardApiKeysUsage.mockReturnValueOnce(slow.promise)
    await vi.advanceTimersByTimeAsync(15000)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(2)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(getDashboardApiKeysUsage.mock.lastCall?.[1].signal.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(10000)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(2)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(3)
    slow.resolve({ stats: { 1: { today_actual_cost: 999, total_actual_cost: 999 } } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('$999')
    wrapper.unmount()
  })

  it('rolls the default 30-day range forward while the tab stays open', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 58))
    setKeys(createApiKey())
    const wrapper = await mountView()
    await vi.advanceTimersByTimeAsync(5000)
    expect(getDashboardApiKeysUsage).toHaveBeenLastCalledWith([1], expect.objectContaining({
      start_date: '2026-12-03', end_date: '2027-01-01',
    }))
    wrapper.unmount()
  })

  it('rechecks the directory when a new Beijing day has no batch quota for a capped key', async () => {
    vi.useRealTimers()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T15:59:59Z'))
    const key = { ...createApiKey(), rate_limit_1d: 10, usage_1d: 10 }
    setKeys(key)
    const wrapper = await mountView()
    expect(wrapper.find('.daily-exhausted').exists()).toBe(true)
    setKeys({ ...key, usage_1d: 0 })
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(wrapper.find('.daily-exhausted').exists()).toBe(false)
    expect(listKeys).toHaveBeenCalledTimes(2)
  })

  it('refreshes at Beijing midnight without overriding inactive status', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-24T15:59:59Z'))
    const key = { ...createApiKey(), status: 'inactive' as const, rate_limit_1d: 10, usage_1d: 10 }
    setKeys(key)
    getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {} })
      .mockResolvedValueOnce({ stats: {}, quotas: { 1: { ...key, usage_1d: 0 } } })
    const wrapper = await mountView()
    const localDate = formatDateLocalInput(new Date())
    expect(wrapper.text()).toContain('00:00:01')
    expect(wrapper.text()).not.toContain('keys.dailyExhausted')
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('#key-daily-quota').setValue('12')
    await wrapper.get('[data-test="reset-daily"]').trigger('click')
    expect(wrapper.getComponent({ name: 'ConfirmDialog' }).props('show')).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(wrapper.findComponent({ name: 'ConfirmDialog' }).exists()).toBe(false)
    expect(updateKey).not.toHaveBeenCalled()
    expect(wrapper.get<HTMLInputElement>('#key-daily-quota').element.value).toBe('12')
    expect(wrapper.get('.key-usage .key-quota-values').text()).toContain('$0.0000')
    // Only a simultaneous browser-day rollover can require a new sorted list.
    expect(listKeys).toHaveBeenCalledTimes(formatDateLocalInput(new Date()) === localDate ? 1 : 2)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.key-quota-values').text()).toContain('$0.00')
    wrapper.unmount()
  })

  it.each([
    { initialStatus: 'quota_exhausted', status: 'active', formStatus: 'active' },
    { initialStatus: 'inactive', status: 'inactive', formStatus: 'inactive' },
    { initialStatus: 'active', status: 'active', formStatus: 'inactive' },
  ] as const)('syncs quota reset from $initialStatus to $status with form status $formStatus', async ({ initialStatus, status, formStatus }) => {
    const key: ApiKey = {
      ...createApiKey(), group_id: 1, quota: 10, quota_used: 10,
      status: initialStatus,
    }
    listKeys.mockResolvedValueOnce({ items: [key], total: 1, page: 1, page_size: 20, pages: 1 })
    updateKey.mockResolvedValue({ ...key, status, quota_used: 0 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('[data-testid="key-form-name"]').setValue('Unsaved name')
    const statusSelect = wrapper.findAllComponents({ name: 'SegmentedControl' })
      .find((control) => control.props('options').length === 2 &&
        control.props('options')[0].value === 'active')!
    statusSelect.vm.$emit('update:modelValue', 'inactive')
    await wrapper.get('button[title="keys.resetQuotaUsed"]').trigger('click')
    const confirmation = wrapper.findAllComponents({ name: 'ConfirmDialog' })
      .find((dialog) => dialog.props('title') === 'keys.resetQuotaTitle')!
    confirmation.vm.$emit('confirm')
    await flushPromises()

    expect(updateKey).toHaveBeenNthCalledWith(1, key.id, { reset_quota: true })
    expect(wrapper.findComponent({ name: 'DataTable' }).props('data')[0])
      .toMatchObject({ status, quota_used: 0 })
    expect(statusSelect.props('modelValue')).toBe(formStatus)
    expect((wrapper.get('[data-testid="key-form-name"]').element as HTMLInputElement).value)
      .toBe('Unsaved name')

    await submitKeyForm(wrapper)
    expect(updateKey).toHaveBeenNthCalledWith(2, key.id, expect.objectContaining({ name: 'Unsaved name', status: formStatus }))
  })

  it('resets only the selected key from its row action and blocks repeat confirmation', async () => {
    const other = { ...createApiKey(), id: 2, rate_limit_1d: 5, usage_1d: 2, rate_limit_5h: 8, usage_5h: 3 }
    setKeys(createApiKey(), other)
    const wrapper = await mountView()
    const reset = wrapper.get('[data-testid="reset-key-rate-limit"][data-key-id="2"]')
    expect(reset.element.closest('.keys-row-actions')).not.toBeNull()
    expect(wrapper.findAll('[data-testid="reset-key-rate-limit"]')).toHaveLength(1)
    await reset.trigger('click')
    const confirmation = wrapper.findAllComponents({ name: 'ConfirmDialog' })
      .find(dialog => dialog.props('title') === 'keys.resetRateLimitTitle')!
    const pending = deferred<ApiKey>()
    updateKey.mockReturnValueOnce(pending.promise)
    confirmation.vm.$emit('confirm')
    confirmation.vm.$emit('confirm')
    await nextTick()
    expect(updateKey).toHaveBeenCalledOnce()
    expect(updateKey).toHaveBeenCalledWith(2, { reset_rate_limit_usage: true })
    expect(reset.attributes('disabled')).toBeDefined()
    pending.resolve({ ...other, usage_5h: 0 })
    await flushPromises()
    expect(wrapper.getComponent({ name: 'DataTable' }).props('data')[1]).toMatchObject({ usage_1d: 2, usage_5h: 0 })
    expect(listKeys).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid="reset-key-rate-limit"]').exists()).toBe(false)
  })

  it('renames through a minimal PUT, keeps the saved name while pending, and ignores duplicate edits', async () => {
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    const key = table.props('data')[0] as ApiKey
    const pending = deferred<ApiKey>()
    updateKey.mockReturnValueOnce(pending.promise)
    const rename = table.props('rename') as (row: ApiKey, name: string) => Promise<boolean>
    const result = rename(key, '  Production key  ')
    await nextTick()
    expect(updateKey).toHaveBeenCalledOnce()
    expect(updateKey).toHaveBeenCalledWith(key.id, { name: 'Production key' })
    expect(table.props('busyKeys').has(key.id)).toBe(true)
    expect(table.props('data')[0].name).toBe('test-key')
    expect(await rename(key, 'Duplicate request')).toBe(false)
    expect(updateKey).toHaveBeenCalledOnce()
    setKeys({ ...key, name: 'Production key' })
    pending.resolve({ ...key, name: 'Production key' })
    expect(await result).toBe(true)
    await flushPromises()
    expect(table.props('data')[0].name).toBe('Production key')
    expect(table.props('busyKeys').has(key.id)).toBe(false)
  })

  it('retains the real name after a failed rename and allows an explicit retry', async () => {
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    const key = table.props('data')[0] as ApiKey
    const calls = listKeys.mock.calls.length
    const rename = table.props('rename') as (row: ApiKey, name: string) => Promise<boolean>
    updateKey.mockRejectedValueOnce({ response: { data: { detail: 'Name rejected' } } })
    expect(await rename(key, 'New name')).toBe(false)
    await flushPromises()
    expect(table.props('data')[0].name).toBe('test-key')
    expect(table.props('busyKeys').has(key.id)).toBe(false)
    expect(listKeys).toHaveBeenCalledTimes(calls)
    expect(showError).toHaveBeenCalled()
    updateKey.mockResolvedValueOnce({ ...key, name: 'New name' })
    setKeys({ ...key, name: 'New name' })
    expect(await rename(key, 'New name')).toBe(true)
    await flushPromises()
    expect(table.props('data')[0].name).toBe('New name')
    expect(updateKey).toHaveBeenNthCalledWith(2, key.id, { name: 'New name' })
  })

  it('keeps a committed rename when clearing a search has started an older list request', async () => {
    const wrapper = await mountView()
    const table = wrapper.getComponent({ name: 'DataTable' })
    const input = wrapper.getComponent({ name: 'SearchInput' })
    input.vm.$emit('update:modelValue', 'test-key')
    input.vm.$emit('search', 'test-key')
    await flushPromises()
    const saving = deferred<ApiKey>()
    updateKey.mockReturnValueOnce(saving.promise)
    const rename = table.props('rename')(table.props('data')[0], 'Renamed')
    const stale = deferred<unknown>()
    listKeys.mockReturnValueOnce(stale.promise)
    input.vm.$emit('update:modelValue', '')
    input.vm.$emit('search', '')
    await flushPromises()
    const saved = { ...createApiKey(), name: 'Renamed' }
    setKeys(saved)
    saving.resolve(saved)
    await rename
    stale.resolve({ items: [createApiKey()], total: 1, pages: 1 })
    await flushPromises()
    expect(table.props('data')).toEqual([saved])
  })

  it('reconciles a renamed key against the current server search and drops obsolete selections', async () => {
    const wrapper = await mountView()
    const table = wrapper.getComponent({ name: 'DataTable' })
    const input = wrapper.getComponent({ name: 'SearchInput' })
    input.vm.$emit('update:modelValue', 'test-key')
    input.vm.$emit('search', 'test-key')
    await flushPromises()
    table.vm.$emit('update:selectedKeys', [1])
    updateKey.mockResolvedValueOnce({ ...createApiKey(), name: 'Renamed' })
    setKeys()
    expect(await table.props('rename')(table.props('data')[0], 'Renamed')).toBe(true)
    await flushPromises()
    expect(listKeys).toHaveBeenCalledTimes(3)
    expect(listKeys.mock.lastCall?.[2].search).toBe('test-key')
    expect(table.props('data')).toEqual([])
    expect(table.props('selectedKeys')).toEqual([])
  })

  it.each([1, 2])('keeps the new draft for key %s when an earlier form finishes saving', async id => {
    const first = { ...createApiKey(), group_id: 42 }
    const second = { ...first, id: 2, name: 'Second' }
    setKeys(first, second)
    const saved = deferred<ApiKey>()
    updateKey.mockReturnValueOnce(saved.promise)
    const wrapper = await mountView()
    const edit = (key: number) => wrapper.findAll('.keys-row-actions button[title="common.edit"]')[key - 1].trigger('click')
    await edit(1)
    await wrapper.get('[data-testid="key-form-name"]').setValue('First saved')
    await wrapper.get('#key-form').trigger('submit')
    await wrapper.get('[data-test="close-dialog"]').trigger('click')
    await edit(id)
    await wrapper.get('[data-testid="key-form-name"]').setValue('Unsaved draft')
    const updated = { ...first, name: 'First saved' }
    setKeys(updated, second)
    saved.resolve(updated)
    await flushPromises()
    expect(wrapper.getComponent({ name: 'DataTable' }).props('data')[0].name).toBe('First saved')
    expect((wrapper.get('[data-testid="key-form-name"]').element as HTMLInputElement).value).toBe('Unsaved draft')
    expect(wrapper.get('[data-testid="key-form-submit"]').attributes('disabled')).toBeUndefined()
    expect(updateKey).toHaveBeenCalledTimes(1)
  })

  it.each(['quota_exhausted', 'expired'] as const)('preserves the %s status without exposing it as an ordinary enable action', async state => {
    setKeys({ ...createApiKey(), status: state })
    const wrapper = await mountView()
    expect(wrapper.get('[data-test="key-status"]').text()).toContain(messages[`keys.status.${state}`])
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    await wrapper.get('[data-test="key-status"] button').trigger('click')
    expect(wrapper.find('#key-form').exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'DataTable' }).props('data')[0].status).toBe(state)
    expect(keysAPI.toggleStatus).not.toHaveBeenCalled()
    expect(updateKey).not.toHaveBeenCalled()
  })

  it.each(['active', 'inactive'] as const)('switches %s once while pending and keeps the original status after a rejected request', async initialStatus => {
    const key = { ...createApiKey(), status: initialStatus }
    setKeys(key)
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    const pending = deferred<ApiKey>()
    vi.mocked(keysAPI.toggleStatus).mockReturnValueOnce(pending.promise)
    const target = initialStatus === 'active' ? 'inactive' : 'active'
    const button = wrapper.get('[role="switch"]')
    expect(button.attributes('aria-checked')).toBe(initialStatus === 'active' ? 'true' : 'false')
    await button.trigger('click')
    await button.trigger('click')
    expect(keysAPI.toggleStatus).toHaveBeenCalledOnce()
    expect(keysAPI.toggleStatus).toHaveBeenCalledWith(key.id, target)
    expect(table.props('busyKeys').has(key.id)).toBe(true)
    expect(table.props('data')[0].status).toBe(initialStatus)
    pending.reject(new Error('Denied'))
    await flushPromises()
    expect(table.props('data')[0].status).toBe(initialStatus)
    expect(table.props('busyKeys').has(key.id)).toBe(false)
    expect(showError).toHaveBeenCalled()
    vi.mocked(keysAPI.toggleStatus).mockResolvedValueOnce({ ...key, status: target })
    setKeys({ ...key, status: target })
    await button.trigger('click')
    await flushPromises()
    expect(keysAPI.toggleStatus).toHaveBeenCalledTimes(2)
    expect(table.props('data')[0].status).toBe(target)
    expect(button.attributes('aria-checked')).toBe(target === 'active' ? 'true' : 'false')
  })

  it('shows all API key columns with frequently checked fields first', async () => {
    const wrapper = await mountView()

    expect(visibleColumnKeys(wrapper)).toEqual([
      'id', 'name', 'key', 'group', 'usage', 'current_concurrency', 'status',
      'rate_limit', 'last_used_at', 'expires_at', 'last_used_ip', 'created_at', 'actions',
    ])
    expect(wrapper.get('[data-test="key-id"]').text()).toBe('1')
    expect(visibleColumnMeta(wrapper).find((column) => column.key === 'id')?.sortable).toBe(true)
  })

  it('opens bulk editing with only selected visible keys', async () => {
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    expect(table.props('selectable')).toBe(true)
    table.vm.$emit('update:selectedKeys', [1, 99])
    await nextTick()
    await wrapper.get('[data-test="bulk-edit-keys"]').trigger('click')
    const modal = wrapper.findComponent({ name: 'BulkEditKeysModal' })
    expect(modal.props('show')).toBe(true)
    expect(modal.props('selectedKeys').map((key: ApiKey) => key.id)).toEqual([1])
  })

  it.each(['filter', 'sort'])('clears selection on %s changes', async (change) => {
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1])
    await nextTick()
    if (change === 'filter') {
      const input = wrapper.getComponent({ name: 'SearchInput' })
      input.vm.$emit('update:modelValue', 'test')
      input.vm.$emit('search', 'test')
    } else {
      table.vm.$emit('sort', 'created_at', 'asc')
    }
    await flushPromises()
    expect(table.props('selectedKeys')).toEqual([])
    expect(wrapper.find('[data-test="bulk-edit-keys"]').exists()).toBe(false)
  })

  it('blocks bulk editing the previous selection while a different search is pending', async () => {
    const wrapper = await mountView()
    wrapper.getComponent({ name: 'DataTable' }).vm.$emit('update:selectedKeys', [1])
    const input = wrapper.getComponent({ name: 'SearchInput' })
    input.vm.$emit('update:modelValue', 'other')
    await nextTick()
    const button = wrapper.get('[data-test="bulk-edit-keys"]')
    expect(button.attributes('disabled')).toBeDefined()
    await button.trigger('click')
    expect(wrapper.getComponent({ name: 'BulkEditKeysModal' }).props('show')).toBe(false)
    input.vm.$emit('update:modelValue', '')
    await nextTick()
    expect(button.attributes('disabled')).toBeUndefined()
    expect(listKeys).toHaveBeenCalledOnce()
  })

  it('removes successful keys from the selection and refreshes the table', async () => {
    listKeys.mockResolvedValue({
      items: [createApiKey(), { ...createApiKey(), id: 2, name: 'Second' }],
      total: 2, pages: 1
    })
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1, 2])
    await nextTick()
    await wrapper.get('[data-test="bulk-edit-keys"]').trigger('click')
    wrapper.findComponent({ name: 'BulkEditKeysModal' }).vm.$emit('updated', [1])
    await flushPromises()
    expect(listKeys).toHaveBeenCalledTimes(2)
    expect(table.props('selectedKeys')).toEqual([2])
  })

  it('drops keys that are no longer visible after a refresh', async () => {
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1])
    await nextTick()
    listKeys.mockResolvedValue({ items: [], total: 0, pages: 0 })
    await wrapper.get('button[title="Refresh"]').trigger('click')
    await flushPromises()
    expect(table.props('selectedKeys')).toEqual([])
  })

  it.each(['open', 'invalidated'])('removes a confirmed deletion from actions, selection and polling when the refresh fails (dialog %s)', async (dialogState) => {
    const other = { ...createApiKey(), id: 2, name: 'Other' }
    setKeys(createApiKey(), other)
    const wrapper = await mountView()
    const table = wrapper.getComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1, 2])
    const reload = deferred<unknown>()
    listKeys.mockReturnValueOnce(reload.promise)
    const deletion = deferred<{ message: string }>()
    vi.mocked(keysAPI.delete).mockReturnValueOnce(deletion.promise)
    await wrapper.get('.keys-row-actions button[title="common.delete"]').trigger('click')
    const dialog = wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(dialog => dialog.props('show'))!
    dialog.vm.$emit('confirm')
    expect(keysAPI.delete).toHaveBeenCalledWith(1)
    // A same-page change to route.fullPath cancels the dialog while leaving the table mounted.
    if (dialogState === 'invalidated') dialog.vm.$emit('cancel')
    deletion.resolve({ message: 'Deleted' })
    await flushPromises()
    expect(showSuccess).toHaveBeenCalledTimes(dialogState === 'open' ? 1 : 0)
    expect(table.props('selectedKeys')).toEqual([2])
    expect(wrapper.findAll('[data-testid="connect-key-row"]')).toHaveLength(1)
    reload.reject(new Error('Refresh interrupted'))
    await flushPromises()
    expect(table.props('data')).toEqual([other])
    expect(wrapper.getComponent({ name: 'BulkEditKeysModal' }).props('selectedKeys')).toEqual([other])
    expect(getConcurrency.mock.lastCall?.[0]).toEqual([2])
  })

  it('promotes a detail field to the main row and persists placement without removing data', async () => {
    const wrapper = await mountView()
    const settings = wrapper.findComponent({ name: 'ColumnSettings' })
    const table = wrapper.findComponent({ name: 'DataTable' })
    const rateColumn = () => (table.props('columns') as Array<{ key: string; primary: boolean }>).find(column => column.key === 'rate_limit')
    expect(rateColumn()?.primary).toBe(false)
    settings.vm.$emit('toggle', 'rate_limit')
    await nextTick()

    expect(visibleColumnKeys(wrapper)).toContain('rate_limit')
    expect(rateColumn()?.primary).toBe(true)
    expect(JSON.parse(localStorage.getItem('table-columns:keys:v1') || '{}').primary).toEqual({ rate_limit: true })
    settings.vm.$emit('toggle', 'rate_limit')
    await nextTick()
    expect(visibleColumnKeys(wrapper)).toContain('rate_limit')
    expect(rateColumn()?.primary).toBe(false)
  })

  it('shows the last used IP by default', async () => {
    listKeys.mockResolvedValueOnce({
      items: [{ ...createApiKey(), last_used_ip: '203.0.113.10' }],
      total: 1, page: 1, page_size: 20, pages: 1,
    })
    const wrapper = await mountView()
    expect(wrapper.get('[data-test="last-used-ip"]').text()).toBe('203.0.113.10')
  })

  it('restores column order and main-row placement while retaining detail fields', async () => {
    localStorage.setItem('table-columns:keys:v1', JSON.stringify({
      version: 2, order: ['status', 'actions', 'name'], primary: { group: false, created_at: true },
    }))
    const wrapper = await mountView()
    expect(visibleColumnKeys(wrapper).slice(0, 4)).toEqual(['status', 'name', 'id', 'key'])
    expect(visibleColumnKeys(wrapper).at(-1)).toBe('actions')
    const columns = wrapper.findComponent({ name: 'DataTable' }).props('columns') as Array<{ key: string; primary: boolean }>
    expect(columns.find(column => column.key === 'group')?.primary).toBe(false)
    expect(columns.find(column => column.key === 'created_at')?.primary).toBe(true)
    expect(visibleColumnKeys(wrapper)).toHaveLength(13)
  })

  it('keeps the identifier visible while accepting saved and newly requested positions', async () => {
    localStorage.setItem('table-columns:keys:v1', JSON.stringify({ order: ['name', 'id', 'actions'], hidden: ['id'] }))
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    const settings = wrapper.findComponent({ name: 'ColumnSettings' })
    expect(visibleColumnKeys(wrapper).indexOf('id')).toBe(1)
    settings.vm.$emit('toggle', 'id')
    const requested = [...visibleColumnKeys(wrapper).filter(key => key !== 'id'), 'id']
    table.vm.$emit('column-reorder', requested)
    await nextTick()
    expect(visibleColumnKeys(wrapper).at(-2)).toBe('id')
    expect(visibleColumnKeys(wrapper).at(-1)).toBe('actions')
    expect(visibleColumnKeys(wrapper)).toHaveLength(13)
    expect(wrapper.get('[data-test="key-id"]').text()).toBe('1')
  })

  it('ignores the obsolete automatic hiding preferences', async () => {
    localStorage.setItem('api-key-hidden-columns', JSON.stringify(['group', 'created_at']))
    localStorage.setItem('api-key-column-settings-version', '1')
    const wrapper = await mountView()
    expect(visibleColumnKeys(wrapper)).toHaveLength(13)
    expect(visibleColumnKeys(wrapper)).toContain('group')
    expect(visibleColumnKeys(wrapper)).toContain('id')
  })

  it('lets the table reorder required columns without changing data sorting', async () => {
    const wrapper = await mountView()
    const calls = listKeys.mock.calls.length
    const keys = visibleColumnKeys(wrapper)
    const order = ['id', 'actions', ...keys.filter(key => key !== 'actions' && key !== 'id')]
    wrapper.findComponent({ name: 'DataTable' }).vm.$emit('column-reorder', order)
    await nextTick()
    expect(visibleColumnKeys(wrapper)).toEqual([...order.filter(key => key !== 'actions'), 'actions'])
    expect(JSON.parse(localStorage.getItem('table-columns:keys:v1') || '{}').order).toEqual([...order.filter(key => key !== 'actions'), 'actions'])
    expect(listKeys).toHaveBeenCalledTimes(calls)
  })

  it('offers every column for reordering and resets to all visible defaults', async () => {
    const wrapper = await mountView()
    const settings = wrapper.findComponent({ name: 'ColumnSettings' })
    expect(settings.props('columns').map((column: { key: string }) => column.key)).toEqual(visibleColumnKeys(wrapper))
    expect(settings.props('requiredColumns')).toEqual(['id', 'name', 'actions'])
    settings.vm.$emit('toggle', 'rate_limit')
    settings.vm.$emit('reorder', ['actions', 'name'])
    await nextTick()
    expect(visibleColumnKeys(wrapper).slice(0, 2)).toEqual(['id', 'name'])
    expect(visibleColumnKeys(wrapper).at(-1)).toBe('actions')
    settings.vm.$emit('reset')
    await nextTick()
    expect(visibleColumnKeys(wrapper)).toHaveLength(13)
    expect(visibleColumnKeys(wrapper)[0]).toBe('id')
  })

  it.each([0, 3])('keeps the concurrency badge at %s for an unlimited key', async (current) => {
    getConcurrency.mockResolvedValue({ ...snapshot(), items: [
      { id: 1, current_concurrency: current, current_waiting: 0 },
    ] })
    const wrapper = await mountView()
    const cell = wrapper.get('[data-testid="key-concurrency"]')
    const badge = cell.get('[title="Concurrency"]')
    expect(badge.attributes('title')).toBe('Concurrency')
    expect(badge.attributes('data-load')).toBe(current === 0 ? 'idle' : 'busy')
    expect(cell.text()).toBe(`Concurrency ${current}`)
    expect(cell.text()).not.toMatch(/\/|No additional limit|Waiting/)
  })

  it('shows current / max for a key with an additional concurrency limit', async () => {
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), concurrency_limit: 8 }], total: 1 })
    const wrapper = await mountView()
    const cell = wrapper.get('[data-testid="key-concurrency"]')
    expect(cell.text()).toContain('Concurrency 3 / 8')
    expect(cell.text()).toContain('Waiting 2 / 7')
  })

  it.each([[0, 'idle'], [2, 'busy'], [4, 'full'], [5, 'full']])(
    'distinguishes concurrency %s against limit 4', async (current, load) => {
      setKeys({ ...createApiKey(), concurrency_limit: 4 })
      getConcurrency.mockResolvedValue({ ...snapshot(), items: [
        { id: 1, current_concurrency: current as number, current_waiting: 0 },
      ] })
      const wrapper = await mountView()
      const badge = wrapper.get('[data-test="current-concurrency"] [title="Concurrency"]')
      expect(badge.text()).toContain(`Concurrency ${current} / 4`)
      expect(badge.attributes('data-load')).toBe(load)
    }
  )

  it('keeps the badge and switches its denominator after saving a changed limit', async () => {
    setKeys({ ...createApiKey(), group_id: 42, concurrency_limit: 0 })
    const wrapper = await mountView()
    for (const limit of [4, 0]) {
      await getButtonByText(wrapper, 'common.edit').trigger('click')
      if (limit === 4) expect(wrapper.get('#key-queue-policy').text()).toBe('No key-level queue.')
      await wrapper.get('#key-concurrency-limit').setValue(limit)
      setKeys({ ...createApiKey(), group_id: 42, concurrency_limit: limit })
      await submitKeyForm(wrapper)
      const cell = wrapper.get('[data-testid="key-concurrency"]')
      expect(cell.get('[title="Concurrency"]').exists()).toBe(true)
      const text = cell.text()
      if (limit === 0) {
        expect(text).toContain('Concurrency 3')
        expect(text).toContain('Waiting 2')
        expect(text).not.toContain(' / ')
      }
      else expect(text).toContain('Concurrency 3 / 4')
    }
  })

  it.each([8, 0, ''])('creates a key with concurrency input %s and resets the form', async (input) => {
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'Create API Key').trigger('click')
    expect((wrapper.get('#key-concurrency-limit').element as HTMLInputElement).value).toBe('0')
    await wrapper.get('[data-testid="key-form-name"]').setValue('new-key')
    await wrapper.getComponent('[data-testid="key-form-group"]').vm.$emit('update:modelValue', 42)
    await wrapper.get('#key-concurrency-limit').setValue(input)
    await submitKeyForm(wrapper)
    expect(createKey).toHaveBeenCalledWith('new-key', 42, undefined, [], [], 0, undefined,
      { rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 }, Number(input), [42], undefined)
    await getButtonByText(wrapper, 'Create API Key').trigger('click')
    expect((wrapper.get('#key-concurrency-limit').element as HTMLInputElement).value).toBe('0')
  })

  it.each([12, 0, ''])('loads the saved limit and updates concurrency input %s', async (input) => {
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), group_id: 42, concurrency_limit: 8 }], total: 1 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    expect((wrapper.get('#key-concurrency-limit').element as HTMLInputElement).value).toBe('8')
    await wrapper.get('#key-concurrency-limit').setValue(input)
    await submitKeyForm(wrapper)
    expect(updateKey).toHaveBeenCalledWith(1, expect.objectContaining({ concurrency_limit: Number(input) }))
  })

  it.each([
    ['create', -1], ['create', 1.5], ['edit', -1], ['edit', 1.5],
  ])('rejects invalid concurrency in %s mode: %s', async (mode, input) => {
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), group_id: 42 }], total: 1 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, mode === 'edit' ? 'common.edit' : 'Create API Key').trigger('click')
    await wrapper.getComponent('[data-testid="key-form-group"]').vm.$emit('update:modelValue', 42)
    await wrapper.get('#key-concurrency-limit').setValue(input)
    expect(wrapper.get('#key-concurrency-limit').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#key-concurrency-error').text()).toBe(messages['keys.concurrencyLimitInvalid'])
    await wrapper.get('#key-form').trigger('submit')
    expect(showError).toHaveBeenCalledWith(messages['keys.concurrencyLimitInvalid'])
    expect(createKey).not.toHaveBeenCalled()
    expect(updateKey).not.toHaveBeenCalled()
  })

  it('keeps the edit form and entered limit when the server rejects an update', async () => {
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), group_id: 42, concurrency_limit: 8 }], total: 1 })
    updateKey.mockRejectedValueOnce({ response: { data: { detail: 'Concurrency limit rejected' } } })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('#key-concurrency-limit').setValue(12)
    await submitKeyForm(wrapper)
    expect(showError).toHaveBeenCalledWith('Concurrency limit rejected')
    expect(showSuccess).not.toHaveBeenCalled()
    expect((wrapper.get('#key-concurrency-limit').element as HTMLInputElement).value).toBe('12')
  })

  it('shows actual shared policy as read-only metadata and never submits it', async () => {
    setKeys({ ...createApiKey(), group_id: 42, concurrency_limit: 1 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    expect(wrapper.get('#key-queue-policy').text()).toBe('This key allows 7 waiting requests for up to 12 seconds.')
    expect(wrapper.get('#key-concurrency-limit').attributes('aria-describedby')).toContain('key-queue-policy')
    expect(wrapper.find('#key-queue-policy input').exists()).toBe(false)
    await submitKeyForm(wrapper)
    const payload = updateKey.mock.calls[0][1]
    expect(payload).toHaveProperty('concurrency_limit', 1)
    expect(Object.keys(payload).some(key => /queue|waiting|timeout/.test(key))).toBe(false)
  })

  it('requests policy on an empty page only when the form has a limit and keeps it out of the create payload', async () => {
    setKeys()
    getConcurrency.mockResolvedValue({ ...snapshot(), items: [] })
    const wrapper = await mountView()
    await vi.advanceTimersByTimeAsync(5000)
    expect(getConcurrency).not.toHaveBeenCalled()
    await getButtonByText(wrapper, 'Create API Key').trigger('click')
    expect(wrapper.get('#key-queue-policy').text()).toBe('No key-level queue.')
    expect(getConcurrency).not.toHaveBeenCalled()
    await wrapper.get('#key-concurrency-limit').setValue(2)
    await flushPromises()
    expect(getConcurrency).toHaveBeenCalledWith([], expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(wrapper.get('#key-queue-policy').text()).toContain('7 waiting requests')
    await wrapper.get('[data-testid="key-form-name"]').setValue('new-key')
    await wrapper.getComponent('[data-testid="key-form-group"]').vm.$emit('update:modelValue', 42)
    await submitKeyForm(wrapper)
    expect(createKey).toHaveBeenCalledWith('new-key', 42, undefined, [], [], 0, undefined,
      { rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 }, 2, [42], undefined)
  })

  it('distinguishes unknown statistics and policy from zero and still permits saving', async () => {
    setKeys({ ...createApiKey(), group_id: 42, concurrency_limit: 1 })
    const request = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(request.promise)
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    expect(wrapper.get('#key-queue-policy').text()).toBe('Loading shared queue settings…')
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).toContain('Concurrency — / 1')
    request.reject({ response: { status: 503 } })
    await flushPromises()
    expect(wrapper.get('#key-queue-policy').text()).toBe('Shared queue settings unavailable.')
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).not.toContain('/ 20')
    expect(showError).not.toHaveBeenCalled()
    await submitKeyForm(wrapper)
    expect(updateKey).toHaveBeenCalled()
  })

  it('uses one actual policy for independent counts, including over-capacity and unlimited keys', async () => {
    setKeys(
      { ...createApiKey(), concurrency_limit: 1 },
      { ...createApiKey(), id: 2, concurrency_limit: 4 },
      { ...createApiKey(), id: 3, concurrency_limit: 0 },
    )
    getConcurrency.mockResolvedValue({ ...snapshot(), items: [
      { id: 1, current_concurrency: 1, current_waiting: 2 },
      { id: 2, current_concurrency: 4, current_waiting: 9 },
      { id: 3, current_concurrency: 2, current_waiting: 0 },
    ] })
    const wrapper = await mountView()
    const rows = wrapper.findAll('[data-testid="key-concurrency"]').map(row => row.text())
    expect(rows[0]).toContain('Waiting 2 / 7')
    expect(rows[0]).not.toContain('Full')
    expect(rows[1]).toContain('Waiting 9 / 7 · Full')
    expect(rows[2]).toBe('Concurrency 2')
  })

  it('shows global-off policy and actual residual waiting without a zero denominator', async () => {
    setKeys({ ...createApiKey(), concurrency_limit: 1 })
    getConcurrency.mockResolvedValue(snapshot(0, 2))
    const wrapper = await mountView()
    const text = wrapper.get('[data-testid="key-concurrency"]').text()
    expect(text).toContain('Queuing globally disabled')
    expect(text).toContain('Waiting 2')
    expect(text).not.toContain('/ 0')
    expect(text).not.toContain('Full')
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    expect(wrapper.get('#key-queue-policy').text()).toBe(messages['keys.queuePolicyOff'])
  })

  it.each([
    { concurrency_limit: undefined, shown: ['Concurrency —'], hidden: 'No additional limit' },
    { concurrency_limit: 1, shown: ['Concurrency — / 1', 'Waiting — / 7'], hidden: 'Full' },
  ])('shows missing counts as unavailable for key limit $concurrency_limit', async ({ concurrency_limit, shown, hidden }) => {
    setKeys({ ...createApiKey(), concurrency_limit } as ApiKey)
    getConcurrency.mockResolvedValue({ ...snapshot(), items: [] })
    const wrapper = await mountView()
    const text = wrapper.get('[data-testid="key-concurrency"]').text()
    for (const part of [...shown, 'Statistics unavailable']) expect(text).toContain(part)
    expect(text).not.toContain(hidden)
  })

  it('only polls the workspace directory when a table or policy editor is open', async () => {
    routeState.query = {}
    setKeys({ ...createApiKey(), concurrency_limit: 4 })
    const wrapper = await mountView()
    await vi.advanceTimersByTimeAsync(10050)
    expect(getConcurrency).not.toHaveBeenCalled()

    await wrapper.get('.kw-mode').trigger('click')
    await flushPromises()
    expect(getConcurrency).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).toContain('Concurrency 3 / 4')
    await vi.advanceTimersByTimeAsync(5000)
    expect(getConcurrency).toHaveBeenCalledTimes(2)
    await wrapper.get('.kw-mode').trigger('click')
    await vi.advanceTimersByTimeAsync(5000)
    expect(getConcurrency).toHaveBeenCalledTimes(2)

    await getButtonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    expect(getConcurrency).toHaveBeenCalledTimes(3)
    expect(getConcurrency.mock.lastCall?.[0]).toEqual([])
    expect(wrapper.get('#key-queue-policy').text()).toContain('7 waiting requests')
    await wrapper.get('#key-concurrency-limit').setValue(6)
    getConcurrency.mockResolvedValueOnce({ ...snapshot(4), items: [] })
    await vi.advanceTimersByTimeAsync(5000)
    expect(getConcurrency).toHaveBeenCalledTimes(4)
    expect(getConcurrency.mock.lastCall?.[0]).toEqual([])
    expect(wrapper.get('#key-queue-policy').text()).toContain('4 waiting requests')
    await wrapper.get('#key-concurrency-limit').setValue(0)
    await vi.advanceTimersByTimeAsync(5000)
    expect(getConcurrency).toHaveBeenCalledTimes(4)
    await wrapper.get('#key-concurrency-limit').setValue(1)
    await flushPromises()
    expect(getConcurrency).toHaveBeenCalledTimes(5)
    await wrapper.get('[data-test="close-dialog"]').trigger('click')
    await vi.advanceTimersByTimeAsync(5000)
    expect(getConcurrency).toHaveBeenCalledTimes(5)
  })

  it('polls usage independently of slow concurrency without reloading rows or modal input', async () => {
    setKeys({ ...createApiKey(), concurrency_limit: 1 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get('#key-concurrency-limit').setValue(6)
    const request = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(request.promise)
    await vi.advanceTimersByTimeAsync(5000)
    expect(getConcurrency).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(15000)
    expect(getConcurrency).toHaveBeenCalledTimes(2)
    request.resolve(snapshot(4, 4))
    await flushPromises()
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).toContain('Waiting 4 / 4 · Full')
    expect(wrapper.get('#key-queue-policy').text()).toContain('4 waiting requests')
    expect((wrapper.get('#key-concurrency-limit').element as HTMLInputElement).value).toBe('6')
    expect(listKeys).toHaveBeenCalledTimes(1)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(5)
    await vi.advanceTimersByTimeAsync(4999)
    expect(getConcurrency).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(getConcurrency).toHaveBeenCalledTimes(3)
  })

  it('resumes the standalone policy after a long absence without a focus event', async () => {
    routeState.query = {}
    setKeys({ ...createApiKey(), concurrency_limit: 2 })
    const wrapper = await mountView()
    await getButtonByText(wrapper, 'Edit').trigger('click')
    await flushPromises()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 7 * 60_000)
    getConcurrency.mockResolvedValueOnce({ ...snapshot(5), items: [] })
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(getConcurrency.mock.calls.map(([ids]) => ids)).toEqual([[], []])
    expect(wrapper.get('#key-queue-policy').text()).toContain('5 waiting requests')
  })

  it('queries the default 30 calendar days and keeps the selected range through paging', async () => {
    listKeys.mockImplementation(async (page: number, size: number) => ({
      items: [{ ...createApiKey(), id: page }], total: size + 1, pages: 2,
    }))
    const wrapper = await mountView()
    const end = new Date()
    const start = new Date(end)
    start.setDate(start.getDate() - 29)
    expect(getDashboardApiKeysUsage).toHaveBeenLastCalledWith([1], expect.objectContaining({
      start_date: formatDateLocalInput(start), end_date: formatDateLocalInput(end), timezone: getBrowserTimeZone(),
    }))
    expect(listKeys).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({
      sort_by: 'usage', sort_order: 'desc',
      start_date: formatDateLocalInput(start), end_date: formatDateLocalInput(end), timezone: getBrowserTimeZone(),
    }), expect.any(Object))
    wrapper.findComponent(DateRangePicker).vm.$emit('change', {
      startDate: '2026-10-01', endDate: '2026-10-31', preset: null,
    })
    await flushPromises()
    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    expect(getDashboardApiKeysUsage).toHaveBeenLastCalledWith([2], expect.objectContaining({
      start_date: '2026-10-01', end_date: '2026-10-31', timezone: getBrowserTimeZone(),
    }))
    expect(listKeys).toHaveBeenLastCalledWith(2, 50, expect.objectContaining({
      sort_by: 'usage', sort_order: 'desc',
      start_date: '2026-10-01', end_date: '2026-10-31', timezone: getBrowserTimeZone(),
    }), expect.any(Object))
  })

  it('passes the default usage sort to the table and honors sort changes in both directions', async () => {
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    expect(table.props()).toMatchObject({ sortKey: 'usage', sortOrder: 'desc' })
    for (const order of ['asc', 'desc'] as const) {
      table.vm.$emit('sort', 'usage', order)
      await flushPromises()
      expect(table.props('sortOrder')).toBe(order)
      expect(listKeys).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({
        sort_by: 'usage', sort_order: order, timezone: getBrowserTimeZone(),
      }), expect.any(Object))
    }
  })

  it('restarts at page one and clears selection on range changes while preserving sort direction', async () => {
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    table.vm.$emit('sort', 'usage', 'asc')
    await flushPromises()
    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    table.vm.$emit('update:selectedKeys', [1])
    await nextTick()
    wrapper.findComponent(DateRangePicker).vm.$emit('change', {
      startDate: '2026-10-05', endDate: '2026-10-06', preset: null,
    })
    await flushPromises()
    expect(table.props('selectedKeys')).toEqual([])
    expect(listKeys).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({
      sort_by: 'usage', sort_order: 'asc',
      start_date: '2026-10-05', end_date: '2026-10-06', timezone: getBrowserTimeZone(),
    }), expect.any(Object))
  })

  it('offers calendar dates without a 24-hour shortcut and carries the selection into requests', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 10, 9, 15))
    const wrapper = await mountView(false, true)
    const picker = wrapper.findComponent(DateRangePicker)
    await picker.get('.date-picker-trigger').trigger('click')
    expect(picker.findAll('.date-picker-preset').map(button => button.text())).not.toContain('dates.last24Hours')

    const inputs = picker.findAll<HTMLInputElement>('input[type="date"]')
    await inputs[0].setValue('2026-11-08')
    await inputs[1].setValue('2026-11-09')
    await picker.get('.date-picker-apply').trigger('click')
    await flushPromises()
    expect(getDashboardApiKeysUsage).toHaveBeenLastCalledWith([1], expect.objectContaining({
      start_date: '2026-11-08', end_date: '2026-11-09', timezone: getBrowserTimeZone()
    }))
    expect(picker.emitted('change')?.[0]).toEqual([{
      startDate: '2026-11-08', endDate: '2026-11-09', preset: null
    }])
    expect(picker.get('.date-picker-trigger').text()).not.toContain('dates.last24Hours')
    await getButtonByText(wrapper, 'Requests').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: {
      view: 'records', api_key_id: '1', start_date: '2026-11-08', end_date: '2026-11-09',
    } })
    routerPush.mockClear()
    await wrapper.get('.kw-mode').trigger('click')
    await wrapper.get('[data-testid="key-requests"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/usage', query: {
      view: 'records', api_key_id: '1', start_date: '2026-11-08', end_date: '2026-11-09',
    } })
  })

  it('updates each key amount, ignores an older range response and shows failed usage as unavailable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const key2 = { ...createApiKey(), id: 2, name: 'second-key' }
    setKeys(createApiKey(), key2)
    getDashboardApiKeysUsage.mockResolvedValue({ stats: {
      1: { api_key_id: 1, today_actual_cost: 1, total_actual_cost: 30 },
      2: { api_key_id: 2, today_actual_cost: 2, total_actual_cost: 60 },
    } })
    const wrapper = await mountView(true)
    const picker = wrapper.findComponent(DateRangePicker)
    const old = deferred<{ stats: Record<string, { api_key_id: number; today_actual_cost: number; total_actual_cost: number }> }>()
    getDashboardApiKeysUsage.mockReturnValueOnce(old.promise)
    picker.vm.$emit('change', { startDate: '2026-10-01', endDate: '2026-10-02', preset: null })
    await flushPromises()
    const oldSignal = getDashboardApiKeysUsage.mock.lastCall?.[1].signal as AbortSignal
    expect(wrapper.text()).not.toContain('$30.0000')

    getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
      1: { api_key_id: 1, today_actual_cost: 1, total_actual_cost: 4.5 },
      2: { api_key_id: 2, today_actual_cost: 2, total_actual_cost: 9 },
    } })
    picker.vm.$emit('change', { startDate: '2026-10-05', endDate: '2026-10-06', preset: null })
    await flushPromises()
    expect(oldSignal.aborted).toBe(true)
    old.resolve({ stats: { 1: { api_key_id: 1, today_actual_cost: 1, total_actual_cost: 999 } } })
    await flushPromises()
    const cells = wrapper.findAll('.keys-usage-details')
    expect(cells[0].text().replace(/\s+/g, '')).toContain('Selectedperiod$4.5000')
    expect(cells[1].text().replace(/\s+/g, '')).toContain('Selectedperiod$9.0000')
    expect(cells[0].text()).not.toContain('999')

    getDashboardApiKeysUsage.mockRejectedValueOnce(new Error('offline'))
    picker.vm.$emit('change', { startDate: '2026-10-10', endDate: '2026-10-11', preset: null })
    await flushPromises()
    expect(wrapper.findAll('.keys-usage-details')[0].text()).not.toContain('$4.5000')
    expect(wrapper.findAll('.keys-usage-details')[0].text()).toContain('—')
    expect(showError).toHaveBeenCalledWith('keys.failedToLoadUsage')
  })

  it('rejects incomplete and reversed date ranges before fetching', async () => {
    const wrapper = await mountView()
    for (const range of [
      { startDate: '', endDate: '2026-10-01', preset: null },
      { startDate: '2026-10-05', endDate: '2026-10-01', preset: null },
    ]) {
      wrapper.findComponent(DateRangePicker).vm.$emit('change', range)
      await flushPromises()
    }
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(1)
    expect(showError).toHaveBeenCalledWith('keys.invalidUsageDateRange')
  })

  it('shares the daily notice between quota rows and the form without reviving other notices', async () => {
    auth.isAdmin = true
    const storage = 'sub2api:new-feature-notices:v1:41'
    localStorage.setItem(storage, JSON.stringify([NEW_FEATURE_NOTICES.apiKeyModelPolicy]))
    setKeys({ ...createApiKey(), rate_limit_1d: 10 })
    const wrapper = await mountView()
    const row = '.key-usage-cell [data-testid="new-feature-badge"]'
    const field = '[data-test="daily-quota-field"] [data-testid="new-feature-badge"]'
    expect(wrapper.find(row).exists()).toBe(true)
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    await wrapper.get(field).trigger('click')
    expect(wrapper.find(row).exists()).toBe(false)
    expect(wrapper.find(field).exists()).toBe(false)
    wrapper.unmount()
    const reloaded = await mountView()
    expect(reloaded.find(row).exists()).toBe(false)
    expect(reloaded.find('[data-test="key-usage-date-range"] [data-testid="new-feature-badge"]').exists()).toBe(true)
    expect(JSON.parse(localStorage.getItem(storage) ?? '[]')).toEqual([
      NEW_FEATURE_NOTICES.apiKeyModelPolicy, NEW_FEATURE_NOTICES.apiKeyDailyQuota,
    ])
    reloaded.unmount()
  })

  it('dismisses the admin date-range notice while older notices stay dismissed', async () => {
    auth.isAdmin = true
    localStorage.setItem('sub2api:new-feature-notices:v1:41', JSON.stringify([NEW_FEATURE_NOTICES.apiKeyModelPolicy]))
    const wrapper = await mountView()
    await wrapper.get('[data-test="key-usage-date-range"] [data-testid="new-feature-badge"]').trigger('click')
    expect(wrapper.find('[data-test="key-usage-date-range"] [data-testid="new-feature-badge"]').exists()).toBe(false)
    expect(JSON.parse(localStorage.getItem('sub2api:new-feature-notices:v1:41') ?? '[]')).toEqual([
      NEW_FEATURE_NOTICES.apiKeyModelPolicy, NEW_FEATURE_NOTICES.apiKeyUsageDateRange,
    ])
  })

  it('marks old counts and policy stale on failure and removes the full marker until recovery', async () => {
    setKeys({ ...createApiKey(), concurrency_limit: 1 })
    getConcurrency.mockResolvedValue(snapshot(7, 7))
    const wrapper = await mountView()
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).toContain('Full')
    getConcurrency.mockRejectedValueOnce({ response: { status: 503 } })
    await vi.advanceTimersByTimeAsync(5000)
    const text = wrapper.get('[data-testid="key-concurrency"]').text()
    expect(text).toContain('Waiting 7 / 7')
    expect(text).toContain('Not updated')
    expect(text).not.toContain('Full')
    await getButtonByText(wrapper, 'common.edit').trigger('click')
    expect(wrapper.get('#key-queue-policy').text()).toContain('Not updated')
    expect(showError).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).toContain('Full')
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).not.toContain('Not updated')
  })

  it('aborts on hide, ignores a late reply, and resumes only after the old request settles', async () => {
    setKeys({ ...createApiKey(), concurrency_limit: 1 })
    const request = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(request.promise)
    const wrapper = await mountView()
    const signal = getConcurrency.mock.calls[0][1].signal as AbortSignal
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(signal.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(15000)
    expect(getConcurrency).toHaveBeenCalledTimes(1)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(getConcurrency).toHaveBeenCalledTimes(1)
    request.resolve(snapshot(99, 99))
    await flushPromises()
    expect(getConcurrency).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).toContain('Waiting 2 / 7')
    expect(wrapper.text()).not.toContain('99')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(getConcurrency).toHaveBeenCalledTimes(2)
  })

  it('cancels statistics during append and refreshes counts for the accumulated keys', async () => {
    setKeys({ ...createApiKey(), concurrency_limit: 1 })
    const request = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(request.promise)
    const wrapper = await mountView()
    const signal = getConcurrency.mock.calls[0][1].signal as AbortSignal
    setKeys({ ...createApiKey(), id: 2, concurrency_limit: 2 })
    getConcurrency.mockResolvedValue({ ...snapshot(4), items: [{ id: 2, current_concurrency: 1, current_waiting: 0 }] })
    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    expect(signal.aborted).toBe(true)
    expect(getConcurrency).toHaveBeenCalledTimes(1)
    request.resolve(snapshot(99, 99))
    await flushPromises()
    expect(getConcurrency).toHaveBeenLastCalledWith([1, 2], expect.any(Object))
    const cell = wrapper.findAll('[data-testid="key-concurrency"]')[1]
    expect(cell.text()).toContain('Concurrency 1 / 2')
    expect(cell.text()).toContain('Waiting 0 / 4')
  })

  it('stops in-flight counts offline and resumes once without changing the key window', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get')
    const first = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(first.promise)
    getDashboardApiKeysUsage.mockResolvedValue({ stats: { 1: { today_actual_cost: 0, total_actual_cost: 0 } } })
    const wrapper = await mountView()
    online.mockReturnValue(false)
    window.dispatchEvent(new Event('offline'))
    expect(getConcurrency.mock.calls[0][1].signal.aborted).toBe(true)
    first.resolve(snapshot(99, 99))
    await vi.advanceTimersByTimeAsync(11000)
    expect(getConcurrency).toHaveBeenCalledTimes(1)
    online.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(getConcurrency).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="key-concurrency"]').text()).toContain('Waiting 2')
    expect(listKeys).toHaveBeenCalledTimes(1)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(1)
  })

  it('appends three key batches without losing selection and polls accumulated IDs in batches of 100', async () => {
    const keys = Array.from({ length: 125 }, (_, index) => ({ ...createApiKey(), id: index + 1, name: `Key ${index + 1}` }))
    listKeys.mockImplementation((page: number, size: number) => Promise.resolve({ items: keys.slice((page - 1) * size, page * size), total: 125, pages: 3 }))
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1])
    await nextTick()
    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    expect(table.props('data')).toHaveLength(125)
    expect(table.props('selectedKeys')).toEqual([1])
    expect(getConcurrency.mock.calls.slice(-2).map(call => call[0].length)).toEqual([100, 25])
    expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0].length)).toEqual([50, 50, 25])
    expect(wrapper.findComponent({ name: 'InfiniteListSentinel' }).props('hasMore')).toBe(false)
    expect(wrapper.findComponent({ name: 'Pagination' }).exists()).toBe(false)
  })

  it('keeps the previous readings if a later poll batch fails, including an off-page detail', async () => {
    routeState.query = { key: '101' }
    const linked = { ...createApiKey(), id: 101, rate_limit_1d: 10, usage_1d: 3 }
    getKeyById.mockResolvedValue(linked)
    setKeys(...Array.from({ length: 100 }, (_, i) => ({ ...createApiKey(), id: i + 1 })))
    const amounts = (today: number) => ({ today_actual_cost: today, total_actual_cost: today })
    getDashboardApiKeysUsage.mockResolvedValue({ stats: { 1: amounts(1), 101: amounts(3) } })
    const wrapper = await mountView()
    const batch = deferred<unknown>()
    getDashboardApiKeysUsage.mockClear().mockReturnValueOnce(batch.promise).mockRejectedValueOnce(new Error('offline'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(getDashboardApiKeysUsage.mock.calls.map(([ids]) => ids.length)).toEqual([100])
    batch.resolve({ stats: { 1: amounts(8) } })
    await flushPromises()
    expect(getDashboardApiKeysUsage.mock.lastCall?.[0]).toEqual([101])
    expect(wrapper.get('.kw-row-spend').text()).toContain('$1.00')
    expect(wrapper.get('.kw-amount').text()).toBe('$3.00')
    expect(showError).not.toHaveBeenCalled()
    getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: { 1: amounts(8) } }).mockResolvedValueOnce({
      stats: { 101: amounts(12) }, quotas: { 101: { ...linked, usage_1d: 10 } },
    })
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.get('.kw-row-spend').text()).toContain('$8.00')
    expect(wrapper.get('.kw-amount').text()).toBe('$12.00')
    expect(wrapper.get('.kw-detail').text()).toContain('keys.dailyExhausted')
    expect(wrapper.get('.kw-detail .key-quota-values').attributes('data-tone')).toBe('danger')
    expect(listKeys).toHaveBeenCalledOnce()
  })

  it('retains loaded keys when the next batch fails and retries only on request', async () => {
    setKeys(createApiKey())
    const wrapper = await mountView()
    const table = wrapper.findComponent({ name: 'DataTable' })
    listKeys.mockRejectedValueOnce(new Error('Unavailable'))
    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    expect(table.props('data').map((key: ApiKey) => key.id)).toEqual([1])
    expect(wrapper.findComponent({ name: 'InfiniteListSentinel' }).props('loading')).toBe(false)
    const calls = listKeys.mock.calls.length
    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    expect(listKeys).toHaveBeenCalledTimes(calls)
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), id: 2 }], total: 2, pages: 2 })
    await wrapper.get('[data-test="retry-page"]').trigger('click')
    await flushPromises()
    expect(table.props('data').map((key: ApiKey) => key.id)).toEqual([1, 2])
    expect(listKeys.mock.calls.at(-1)?.slice(0, 2)).toEqual([2, 50])
  })

  it('discards an old append after a new search and never mixes its usage statistics', async () => {
    setKeys(createApiKey())
    const wrapper = await mountView()
    const pending = deferred<{ items: ApiKey[]; total: number; pages: number }>()
    listKeys.mockReturnValueOnce(pending.promise)
    await wrapper.get('[data-test="load-more"]').trigger('click')
    const signal = listKeys.mock.calls.at(-1)?.[3].signal as AbortSignal
    listKeys.mockResolvedValueOnce({ items: [{ ...createApiKey(), id: 9 }], total: 1, pages: 1 })
    await wrapper.findComponent({ name: 'SearchInput' }).vm.$emit('update:modelValue', 'new')
    await wrapper.findComponent({ name: 'SearchInput' }).vm.$emit('search')
    await flushPromises()
    pending.resolve({ items: [{ ...createApiKey(), id: 2 }], total: 2, pages: 2 })
    await flushPromises()
    expect(signal.aborted).toBe(true)
    expect(wrapper.findComponent({ name: 'DataTable' }).props('data').map((key: ApiKey) => key.id)).toEqual([9])
    expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0])).toEqual([[1], [9]])
  })

  it('aborts an in-flight statistics request on unmount without scheduling another', async () => {
    const request = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(request.promise)
    const wrapper = await mountView()
    const signal = getConcurrency.mock.calls[0][1].signal as AbortSignal
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    request.resolve(snapshot())
    await flushPromises()
    await vi.advanceTimersByTimeAsync(10000)
    expect(getConcurrency).toHaveBeenCalledTimes(1)
  })

  it('reads pages above 100 IDs serially and publishes policy and counts only when complete', async () => {
    setKeys(...Array.from({ length: 101 }, (_, i) => ({ ...createApiKey(), id: i + 1, concurrency_limit: 1 })))
    const first = deferred<ApiKeyConcurrencySnapshot>()
    const second = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const wrapper = await mountView()
    expect(getConcurrency.mock.calls[0][0]).toHaveLength(100)
    expect(getConcurrency).toHaveBeenCalledTimes(1)
    first.resolve(snapshot(4, 2))
    await flushPromises()
    expect(getConcurrency.mock.calls[1][0]).toEqual([101])
    expect(wrapper.findAll('[data-testid="key-concurrency"]')[0].text()).toContain('Concurrency — / 1')
    second.resolve({ ...snapshot(4), items: [{ id: 101, current_concurrency: 1, current_waiting: 3 }] })
    await flushPromises()
    const rows = wrapper.findAll('[data-testid="key-concurrency"]')
    expect(rows[0].text()).toContain('Waiting 2 / 4')
    expect(rows[100].text()).toContain('Waiting 3 / 4')
  })

  it('does not combine counts from batches reporting different policies', async () => {
    setKeys(...Array.from({ length: 101 }, (_, i) => ({ ...createApiKey(), id: i + 1, concurrency_limit: 1 })))
    getConcurrency.mockResolvedValueOnce(snapshot(4)).mockResolvedValueOnce(snapshot(8))
    const wrapper = await mountView()
    const text = wrapper.findAll('[data-testid="key-concurrency"]')[0].text()
    expect(text).toContain('Concurrency — / 1')
    expect(text).toContain('Shared queue settings unavailable.')
    expect(text).not.toContain('Waiting 2 / 4')
    expect(showError).not.toHaveBeenCalled()
  })

  it('cancels old statistics during a filter change and keeps filters and row order on polling', async () => {
    setKeys({ ...createApiKey(), concurrency_limit: 1 })
    const request = deferred<ApiKeyConcurrencySnapshot>()
    getConcurrency.mockReturnValueOnce(request.promise)
    const wrapper = await mountView()
    const signal = getConcurrency.mock.calls[0][1].signal as AbortSignal
    setKeys(
      { ...createApiKey(), id: 2, concurrency_limit: 1 },
      { ...createApiKey(), id: 3, concurrency_limit: 1 },
    )
    await wrapper.findComponent({ name: 'SearchInput' }).vm.$emit('update:modelValue', 'target')
    await wrapper.findComponent({ name: 'SearchInput' }).vm.$emit('search')
    await flushPromises()
    expect(signal.aborted).toBe(true)
    getConcurrency.mockResolvedValue({ ...snapshot(), items: [
      { id: 3, current_concurrency: 8, current_waiting: 6 },
      { id: 2, current_concurrency: 1, current_waiting: 2 },
    ] })
    request.resolve(snapshot(99, 99))
    await flushPromises()
    expect(getConcurrency).toHaveBeenLastCalledWith([2, 3], expect.any(Object))
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.findComponent({ name: 'SearchInput' }).props('modelValue')).toBe('target')
    expect(wrapper.findComponent({ name: 'DataTable' }).props('data').map((key: ApiKey) => key.id)).toEqual([2, 3])
    expect(listKeys).toHaveBeenCalledTimes(2)
    expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(3)
    const rows = wrapper.findAll('[data-testid="key-concurrency"]')
    expect(rows[0].text()).toContain('Concurrency 1 / 1')
    expect(rows[1].text()).toContain('Concurrency 8 / 1')
  })

  it('does not poll a page mounted in the background until it becomes visible', async () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await mountView()
    await vi.advanceTimersByTimeAsync(10000)
    expect(getConcurrency).not.toHaveBeenCalled()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(getConcurrency).toHaveBeenCalledTimes(1)
  })

  it.each([
    { key: 'current_concurrency', order: 'asc' },
    { key: 'group', order: 'asc' },
    { key: 'group', order: 'desc' },
    { key: 'usage', order: 'asc' },
    { key: 'usage', order: 'desc' },
  ] as const)('keeps filters and resets pagination and selection when sorting $key $order', async ({ key, order }) => {
    getAvailableGroups.mockResolvedValue([{ id: 42, name: 'OpenAI' }])
    const wrapper = await mountView()

    await wrapper.findComponent({ name: 'SearchInput' }).vm.$emit('update:modelValue', 'target')
    await wrapper.findComponent({ name: 'SearchInput' }).vm.$emit('search')
    await flushPromises()

    const selects = wrapper.findAllComponents({ name: 'Select' })
    await selects[0].vm.$emit('update:modelValue', 42)
    await flushPromises()
    await wrapper.get('select[aria-label="Status"]').setValue('active')
    await flushPromises()

    await wrapper.get('[data-test="load-more"]').trigger('click')
    await flushPromises()
    const table = wrapper.findComponent({ name: 'DataTable' })
    table.vm.$emit('update:selectedKeys', [1])
    await nextTick()
    expect(table.props('selectedKeys')).toEqual([1])
    expect(visibleColumnMeta(wrapper).find((column) => column.key === key)?.sortable).toBe(true)
    listKeys.mockClear()

    table.vm.$emit('sort', key, order)
    await flushPromises()

    expect(table.props('selectedKeys')).toEqual([])
    expect(listKeys).toHaveBeenLastCalledWith(
      1,
      50,
      {
        search: 'target',
        status: 'active',
        group_id: 42,
        sort_by: key,
        sort_order: order,
        ...(key === 'usage' ? {
          start_date: expect.any(String),
          end_date: expect.any(String),
          timezone: getBrowserTimeZone(),
        } : {}),
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
  })

  describe('group pricing refresh', () => {
    const group = {
      id: 42, name: 'Example group', platform: 'openai',
      rate_multiplier: 0.3, subscription_type: 'standard',
    } as Group

    const formBadge = (wrapper: VueWrapper) => wrapper
      .getComponent('[data-testid="key-form-group"]').props('options')
      .find((option: { value: number }) => option.value === group.id).badge

    beforeEach(() => {
      setKeys({ ...createApiKey(), group_id: group.id, group })
      getAvailableGroups.mockResolvedValue([group])
      getUserGroupRates.mockResolvedValue({ 42: 1.3 })
    })

    it('shows the subsite group and its local price consistently in the row and details', async () => {
      getPublicSettings.mockResolvedValue({ subsite_id: 7 })
      getAvailableGroups.mockResolvedValue([{ ...group, name: 'Local plan', rate_multiplier: 0.8 }])
      getUserGroupRates.mockResolvedValue({ 42: 0.6 })
      const wrapper = await mountView()
      expect(wrapper.get('[data-test="key-details"]').text()).toContain('Local plan0.8x0.6x')
      const trigger = wrapper.get('[data-test="key-group"] button')
      expect(trigger.text()).toBe('Local plan')
      expect(trigger.attributes('title')).toContain('Local plan')
    })

    it.each([
      [7, {}, ''], [7, { 42: 0 }, '0x'], [null, {}, '0.3x'],
    ] as const)('handles an empty group catalog on site %s with rates %j', async (subsite_id, rates, expected) => {
      getPublicSettings.mockResolvedValue({ subsite_id })
      getAvailableGroups.mockResolvedValue([])
      getUserGroupRates.mockResolvedValue(rates)
      const wrapper = await mountView()
      expect(wrapper.get('[data-test="key-group"] button').text()).toBe(group.name)
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toBe(group.name + expected)
    })

    it('keeps the group name without quoting a default rate while personal pricing is unknown', async () => {
      const rates = deferred<Record<number, number>>()
      getUserGroupRates.mockReturnValueOnce(rates.promise)
      const wrapper = await mountView()
      const badge = wrapper.getComponent({ name: 'GroupBadge' })
      expect(badge.text()).toBe(group.name)

      rates.reject(new Error('Offline'))
      await flushPromises()
      expect(badge.text()).toBe(group.name)
      expect(showError).toHaveBeenCalledWith('Unable to load groups and rates. Try again.')

      getUserGroupRates.mockResolvedValue({ 42: 0 })
      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('0x')
    })

    it('uses the subsite alias on first opening the directory and after a catalog refresh', async () => {
      routeState.query = {}
      getPublicSettings.mockResolvedValue({ subsite_id: 7 })
      getAvailableGroups.mockResolvedValue([{ ...group, name: 'Local plan' }])
      const wrapper = await mountView()
      expect(wrapper.get('.kw-row-group').text()).toBe('Local plan')
      expect(wrapper.get('.kw-metadata').text()).toContain('Local plan')
      getAvailableGroups.mockResolvedValue([])
      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(wrapper.get('.kw-row-group').text()).toBe(group.name)
    })

    it('uses the key’s group name in the directory and loads pricing on entering each management view', async () => {
      routeState.query = reactive({})
      const wrapper = await mountView()
      expect(wrapper.get('.kw-row-group').text()).toContain(group.name)
      expect(wrapper.get('.kw-metadata').text()).toContain(group.name)
      expect(getAvailableGroups).not.toHaveBeenCalled()
      expect(getUserGroupRates).not.toHaveBeenCalled()

      await wrapper.get('.kw-mode').trigger('click')
      await flushPromises()
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('1.3x')
      expect(wrapper.getComponent({ name: 'Select' }).props('options')).toContainEqual({ value: 42, label: group.name })
      await wrapper.get('.kw-mode').trigger('click')
      expect(getUserGroupRates).toHaveBeenCalledOnce()

      getUserGroupRates.mockResolvedValue({ 42: 0 })
      await wrapper.get('.kw-mode').trigger('click')
      await flushPromises()
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('0x')
      expect(getAvailableGroups).toHaveBeenCalledTimes(2)
      expect(getUserGroupRates).toHaveBeenCalledTimes(2)
      expect(listKeys).toHaveBeenCalledOnce()
      expect(getDashboardApiKeysUsage).toHaveBeenCalledOnce()
    })

    it('retries pricing in a new key form without losing the draft or reloading keys', async () => {
      routeState.query = {}
      const wrapper = await mountView()
      const rates = deferred<Record<number, number>>()
      getUserGroupRates.mockReturnValueOnce(rates.promise)
      await getButtonByText(wrapper, 'Create key').trigger('click')
      await wrapper.get('[data-testid="key-form-name"]').setValue('Draft')
      expect(wrapper.get('[data-testid="key-form-provider"]').text()).toContain('common.loading')
      rates.reject(new Error('Offline'))
      await flushPromises()
      expect(wrapper.get('#key-form [role="alert"]').text()).toContain('Unable to load groups and rates. Try again.')
      expect(showError).not.toHaveBeenCalled()
      await wrapper.get('[data-test="retry-group-pricing"]').trigger('click')
      await flushPromises()
      expect(formBadge(wrapper)).toMatchObject({ rateMultiplier: 0.3, userRateMultiplier: 1.3 })
      expect(wrapper.get<HTMLInputElement>('[data-testid="key-form-name"]').element.value).toBe('Draft')
      expect(getUserGroupRates).toHaveBeenCalledTimes(2)
      expect(listKeys).toHaveBeenCalledOnce()
    })

    it.each(['close', 'unmount'])('ignores late pricing errors after %s of the workbench editor', async (action) => {
      routeState.query = {}
      const wrapper = await mountView()
      const rates = deferred<Record<number, number>>()
      getUserGroupRates.mockReturnValueOnce(rates.promise)
      await getButtonByText(wrapper, 'Edit').trigger('click')
      expect(getUserGroupRates).toHaveBeenCalledOnce()
      expect(wrapper.getComponent('[data-testid="key-form-group"]').props('modelValue')).toBe(group.id)
      const signal = getUserGroupRates.mock.calls[0][0] as AbortSignal
      expect(getAvailableGroups.mock.calls[0][0]).toBe(signal)
      if (action === 'close') await wrapper.get('[data-test="close-dialog"]').trigger('click')
      else wrapper.unmount()
      expect(signal.aborted).toBe(true)
      rates.reject(new Error('Offline'))
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
    })

    it.each([[0.5, '0.5x'], [0.2, '0.4x0.2x'], [0, '0.4x0x'], [null, '0.4x']] as const)(
      'refreshes the row after an override changes to %s', async (rate, expected) => {
        const wrapper = await mountView()
        expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('1.3x')
        getAvailableGroups.mockResolvedValue([{ ...group, rate_multiplier: 0.4 }])
        getUserGroupRates.mockResolvedValue(rate === null ? {} : { 42: rate })

        await wrapper.get('button[title="Refresh"]').trigger('click')
        await flushPromises()

        const badge = wrapper.getComponent({ name: 'GroupBadge' })
        expect(badge.text()).toBe(`${group.name}${expected}`)
        expect(badge.find('.line-through').exists()).toBe(rate != null && rate < 0.4)
        expect(getAvailableGroups).toHaveBeenCalledTimes(2)
      }
    )

    it.each(['create', 'edit'])('refreshes pricing when opening the %s dialog', async (mode) => {
      const wrapper = await mountView()
      getAvailableGroups.mockResolvedValue([{ ...group, rate_multiplier: 0.4 }])
      getUserGroupRates.mockResolvedValue({ 42: 0.5 })

      await getButtonByText(wrapper, mode === 'create' ? 'Create API Key' : 'common.edit').trigger('click')
      await flushPromises()

      expect(formBadge(wrapper)).toMatchObject({ rateMultiplier: 0.4, userRateMultiplier: 0.5 })
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('0.5x')
      expect(getUserGroupRates).toHaveBeenCalledTimes(2)
    })

    it('leaves IME Enter alone and supports cancellation and keyboard group selection', async () => {
      getAvailableGroups.mockResolvedValue([group, { ...group, id: 43, name: 'Alternate' }])
      const wrapper = await mountView()
      const trigger = wrapper.get('.keys-group-button')
      await trigger.trigger('click')
      await flushPromises()
      const search = wrapper.get('.group-menu input')
      await search.setValue('alternate')
      await search.trigger('keydown', { key: 'Enter', isComposing: true })
      expect(updateKey).not.toHaveBeenCalled()
      await search.trigger('keydown', { key: 'Escape' })
      expect(trigger.attributes('aria-expanded')).toBe('false')
      await trigger.trigger('keydown', { key: 'ArrowDown' })
      await flushPromises()
      expect(trigger.attributes('aria-expanded')).toBe('true')
      await wrapper.get('.group-menu input').setValue('alternate')
      await wrapper.get('.group-menu input').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(updateKey).toHaveBeenCalledOnce()
      expect(updateKey).toHaveBeenCalledWith(1, { group_id: 43, group_ids: [43] })
      expect(trigger.attributes('aria-expanded')).toBe('false')
    })

    it('refreshes the inline group selector without reloading the page', async () => {
      const wrapper = await mountView()
      getUserGroupRates.mockResolvedValue({ 42: 0.5 })

      await wrapper.get('[data-test="key-group"] button').trigger('click')
      await flushPromises()

      const option = wrapper.findComponent({ name: 'GroupOptionItem' })
      expect(option.props('userRateMultiplier')).toBe(0.5)
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('0.5x')
    })

    it.each([320, 390, 1440])('bounds the inline selector at the right and bottom edges of a %spx viewport', async (width) => {
      const initialWidth = window.innerWidth
      const initialHeight = window.innerHeight
      try {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 568 })
        const wrapper = await mountView()
        const button = wrapper.get('[data-test="key-group"] button')
        vi.spyOn(button.element, 'getBoundingClientRect').mockReturnValue({ left: width - 100, right: width - 8, width: 92, top: 500, bottom: 544 } as DOMRect)
        await button.trigger('click')
        const popup = wrapper.get('[data-testid="key-group-selector"]').element as HTMLElement
        expect(Number.parseFloat(popup.style.left) + Number.parseFloat(popup.style.width)).toBeLessThanOrEqual(width - 8)
        expect(Number.parseFloat(popup.style.width)).toBe(Math.min(380, width - 16))
        expect(popup.style.bottom).toBe('72px')
        expect(popup.style.maxHeight).toBe('488px')
      } finally {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: initialWidth })
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: initialHeight })
      }
    })

    it('keeps the previous pricing together and reports a failed refresh', async () => {
      const wrapper = await mountView()
      getAvailableGroups.mockResolvedValue([{ ...group, rate_multiplier: 0.4 }])
      getUserGroupRates.mockRejectedValueOnce(new Error('Unavailable'))

      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()

      expect(showError).toHaveBeenCalledWith('Unable to load groups and rates. Try again.')
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('1.3x')
      getUserGroupRates.mockResolvedValue({ 42: 0.5 })
      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('0.5x')
    })

    it('does not let an older refresh overwrite the dialog pricing', async () => {
      const wrapper = await mountView()
      const olderRates = deferred<Record<number, number>>()
      getUserGroupRates.mockReturnValueOnce(olderRates.promise)
      await wrapper.get('button[title="Refresh"]').trigger('click')
      const oldSignal = getUserGroupRates.mock.lastCall?.[0] as AbortSignal

      getUserGroupRates.mockResolvedValue({ 42: 0.5 })
      await wrapper.get('[data-testid="keys-create-btn"]').trigger('click')
      await flushPromises()
      expect(oldSignal.aborted).toBe(true)
      olderRates.resolve({ 42: 1.3 })
      await flushPromises()

      expect(formBadge(wrapper)).toMatchObject({ userRateMultiplier: 0.5 })
      expect(wrapper.getComponent({ name: 'GroupBadge' }).text()).toContain('0.5x')
    })
  })

  describe('create provider selection', () => {
    const platforms = ['anthropic', 'openai', 'kimi', 'zhipu', 'deepseek', 'minimax', 'gemini', 'grok', 'antigravity', 'composite', 'opencode_go', 'typesafe']
    const availableGroups = platforms.map((platform, index) => ({
      id: index + 1,
      // Deliberately ambiguous names: classification must follow the platform.
      name: `Shared group ${index + 1}`,
      status: 'active',
      platform,
      rate_multiplier: 1,
      subscription_type: 'standard',
    }))
    const groupSelect = (wrapper: VueWrapper) => wrapper.findComponent('[data-testid="key-form-group"]')
    const optionIds = (wrapper: VueWrapper) => groupSelect(wrapper).props('options').map((option: { value: number }) => option.value)
    const chooseProvider = (wrapper: VueWrapper, value: string) => wrapper.get(`[data-testid="key-provider-${value}"]`).trigger('click')
    const openCreate = async () => {
      const wrapper = await mountView()
      await wrapper.get('[data-testid="keys-create-btn"]').trigger('click')
      return wrapper
    }

    beforeEach(() => {
      getAvailableGroups.mockResolvedValue(availableGroups)
    })

    it('offers a ready-to-create draft, then keeps the returned key accessible outside the current page', async () => {
      routeState.query = { create: '1' }
      setKeys({ ...createApiKey(), name: 'Shared group 1' })
      const saved = { ...createApiKey(), name: 'Shared group 1 2', key: 'sk-new-secret-fixture', group_id: 1, id: 73 }
      createKey.mockResolvedValue(saved)
      const wrapper = await mountView()
      expect(groupSelect(wrapper).props('modelValue')).toBe(1)
      expect(wrapper.get<HTMLInputElement>('[data-testid="key-form-name"]').element.value).toBe(saved.name)
      expect(wrapper.findAll('#key-form details[open]')).toHaveLength(0)
      expect(wrapper.get<HTMLButtonElement>('[data-testid="key-form-submit"]').element.disabled).toBe(false)
      await submitKeyForm(wrapper)
      expect(createKey.mock.calls[0].slice(0, 2)).toEqual([saved.name, 1])
      expect(routerPush).toHaveBeenCalledWith({ path: '/connect', query: { key: '73' } })
      expect(copyToClipboard).not.toHaveBeenCalled()
      const modal = wrapper.getComponent({ name: 'UseKeyModal' })
      expect(modal.props('show')).toBe(false)
      await wrapper.get('.kw-detail-actions [aria-haspopup="dialog"]').trigger('click')
      await flushPromises()
      expect(modal.props('apiKey')).toBe(saved.key)
      modal.vm.$emit('close')
      await nextTick()
      expect(wrapper.get('.kw-credential-name').text()).toBe(saved.name)
      await wrapper.get('[data-testid="copy-key"]').trigger('click')
      expect(copyToClipboard).toHaveBeenCalledWith(saved.key, 'keys.copied')
    })

    it.each([true, false])('creates once and keeps a copy target when clipboard success is %s', async copied => {
      routeState.query = { create: '1' }
      copyToClipboard.mockResolvedValue(copied)
      listKeys.mockResolvedValue({ items: [], total: 0, pages: 1 })
      const saved = { ...createApiKey(), name: 'Saved key', key: 'sk-create-and-copy-fixture', group_id: 1, id: 96 }
      const pending = deferred<ApiKey>()
      createKey.mockReturnValue(pending.promise)
      const wrapper = await mountView()
      const button = wrapper.get<HTMLButtonElement>('[data-testid="key-form-copy"]')
      const form = wrapper.get('#key-form')
      await form.trigger('submit', { submitter: button.element })
      await form.trigger('submit')
      expect(button.element.disabled).toBe(true)
      expect(copyToClipboard).not.toHaveBeenCalled()
      pending.resolve(saved)
      await flushPromises()
      expect(createKey).toHaveBeenCalledOnce()
      expect(copyToClipboard).toHaveBeenCalledWith(saved.key, 'keys.createdAndCopied')
      expect(routerPush).not.toHaveBeenCalled()
      expect(wrapper.getComponent({ name: 'UseKeyModal' }).props('show')).toBe(false)
      expect(wrapper.get('.kw-credential-name').text()).toBe(saved.name)
      expect(wrapper.get('[data-testid="copy-key"]').text()).toBe(copied ? 'Copied' : 'keys.copyKey')
      expect(wrapper.find('.kw-empty').exists()).toBe(false)
      expect(wrapper.text()).not.toContain(saved.key)
    })

    it('uses only a matching site default and preserves a typed name across provider changes', async () => {
      getPublicSettings.mockResolvedValue({ quick_key_default_groups: { domestic: 5, openai: 1 } })
      const wrapper = await openCreate()
      await wrapper.get('[data-testid="key-form-name"]').setValue('Personal')
      await chooseProvider(wrapper, 'domestic')
      expect(groupSelect(wrapper).props('modelValue')).toBe(5)
      await chooseProvider(wrapper, 'openai')
      expect(groupSelect(wrapper).props('modelValue')).toBe(2)
      expect(wrapper.get<HTMLInputElement>('[data-testid="key-form-name"]').element.value).toBe('Personal')
    })

    it('reopens the relevant section when a collapsed field prevents submission', async () => {
      const wrapper = await openCreate()
      const section = wrapper.get<HTMLDetailsElement>('[data-testid="key-advanced-settings"]')
      section.element.open = true
      await section.get('[aria-label="keys.customKeyLabel"]').trigger('click')
      await section.get('input[type="text"]').setValue('short')
      section.element.open = false
      await submitKeyForm(wrapper)
      expect(section.element.open).toBe(true)
      expect(showError).toHaveBeenCalledWith('keys.customKeyTooShort')
      expect(createKey).not.toHaveBeenCalled()
    })

    it('selects the Codex provider when groups arrive after opening the form from Connect', async () => {
      routeState.query = { create: '1', returnTo: 'connect', client: 'codex' }
      let resolveGroups!: (groups: typeof availableGroups) => void
      getAvailableGroups.mockReturnValueOnce(new Promise(resolve => { resolveGroups = resolve }))
      const wrapper = await mountView()
      resolveGroups(availableGroups)
      await flushPromises()
      expect(optionIds(wrapper)).toEqual([2])
    })

    it('classifies all configured platforms and retains the complete table filter', async () => {
      const wrapper = await openCreate()
      expect(wrapper.findAll('[data-testid="key-form-provider"] [role="radio"]')).toHaveLength(4)
      expect(optionIds(wrapper)).toEqual([1])
      await chooseProvider(wrapper, 'openai')
      expect(optionIds(wrapper)).toEqual([2])
      await chooseProvider(wrapper, 'domestic')
      expect(optionIds(wrapper)).toEqual([3, 4, 5, 6])
      await chooseProvider(wrapper, 'other')
      expect(optionIds(wrapper)).toEqual([7, 8, 9, 10, 11, 12])
      expect(wrapper.findAllComponents({ name: 'Select' })[0].props('options')).toHaveLength(14)
    })

    it('clears the previous group on provider change and submits only the newly selected group', async () => {
      const wrapper = await openCreate()
      await wrapper.get('[data-testid="key-form-name"]').setValue('My key')
      await groupSelect(wrapper).vm.$emit('update:modelValue', 1)
      await chooseProvider(wrapper, 'domestic')
      expect(groupSelect(wrapper).props('modelValue')).toBeNull()
      await wrapper.get('#key-form').trigger('submit')
      expect(keysAPI.create).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('keys.groupRequired')

      await groupSelect(wrapper).vm.$emit('update:modelValue', 5)
      vi.mocked(keysAPI.create).mockResolvedValue({ ...createApiKey(), group_id: 5 })
      await submitKeyForm(wrapper)
      expect(keysAPI.create).toHaveBeenCalledOnce()
      expect(vi.mocked(keysAPI.create).mock.calls[0].slice(0, 2)).toEqual(['My key', 5])
    })

    it('defaults to a provider with available groups and disables empty categories', async () => {
      getAvailableGroups.mockResolvedValue([availableGroups[5]])
      const wrapper = await openCreate()
      expect(wrapper.get('[data-testid="key-provider-domestic"]').attributes('aria-checked')).toBe('true')
      expect(wrapper.get<HTMLButtonElement>('[data-testid="key-provider-anthropic"]').element.disabled).toBe(true)
      expect(optionIds(wrapper)).toEqual([6])
    })

    it('defaults Force Fast off and submits the opt-in for an OpenAI key', async () => {
      const wrapper = await openCreate()
      const toggle = () => wrapper.find('[data-testid="key-force-openai-fast"]')
      await groupSelect(wrapper).vm.$emit('update:modelValue', 1)
      expect(toggle().exists()).toBe(false)
      await chooseProvider(wrapper, 'openai')
      await groupSelect(wrapper).vm.$emit('update:modelValue', 2)
      expect(toggle().attributes('aria-checked')).toBe('false')
      await toggle().trigger('click')
      await wrapper.get('[data-testid="key-form-name"]').setValue('Fast key')
      vi.mocked(keysAPI.create).mockResolvedValue({ ...createApiKey(), group_id: 2, force_openai_fast: true })
      await submitKeyForm(wrapper)
      expect(vi.mocked(keysAPI.create).mock.calls[0].slice(-2)).toEqual([[2], true])
    })

    it('restores and saves an explicit opt-out for an existing OpenAI key', async () => {
      setKeys({ ...createApiKey(), group_id: 2, group: availableGroups[1] as Group, force_openai_fast: true })
      const wrapper = await mountView()
      await getButtonByText(wrapper, 'common.edit').trigger('click')
      const toggle = wrapper.get('[data-testid="key-force-openai-fast"]')
      expect(toggle.attributes('aria-checked')).toBe('true')
      await toggle.trigger('click')
      await submitKeyForm(wrapper)
      expect(updateKey).toHaveBeenCalledWith(1, expect.objectContaining({ force_openai_fast: false }))
    })

    it('shows the empty state when no groups are available', async () => {
      getAvailableGroups.mockResolvedValue([])
      const wrapper = await openCreate()
      expect(wrapper.get('[data-testid="key-form-provider"]').text()).toContain('common.noGroupsAvailable')
      expect(optionIds(wrapper)).toEqual([])
      expect(wrapper.findAll<HTMLButtonElement>('[data-testid="key-form-provider"] [role="radio"]').every((input) => input.element.disabled)).toBe(true)
    })

    it('selects an available provider when groups arrive after opening', async () => {
      let resolveGroups!: (value: typeof availableGroups) => void
      getAvailableGroups.mockReturnValue(new Promise((resolve) => { resolveGroups = resolve }))
      const wrapper = await openCreate()
      resolveGroups([availableGroups[1]])
      await flushPromises()
      expect(wrapper.get('[data-testid="key-provider-openai"]').attributes('aria-checked')).toBe('true')
      expect(optionIds(wrapper)).toEqual([2])
    })

    it('resets provider and group when reopening create, and preserves edit options', async () => {
      const wrapper = await openCreate()
      await chooseProvider(wrapper, 'domestic')
      await groupSelect(wrapper).vm.$emit('update:modelValue', 5)
      await wrapper.get('[data-test="close-dialog"]').trigger('click')
      await wrapper.get('[data-testid="keys-create-btn"]').trigger('click')
      expect(optionIds(wrapper)).toEqual([1])
      expect(groupSelect(wrapper).props('modelValue')).toBe(1)
      expect(wrapper.get<HTMLInputElement>('[data-testid="key-form-name"]').element.value).toBe('Shared group 1')
      await wrapper.get('[data-test="close-dialog"]').trigger('click')
      await getButtonByText(wrapper, 'common.edit').trigger('click')
      expect(wrapper.find('[data-testid="key-form-provider"]').exists()).toBe(false)
      expect(optionIds(wrapper)).toHaveLength(12)
    })
  })

  describe('usage stats loading', () => {
    it('reuses unchanged directory rows when another page or a delayed amount arrives', async () => {
      routeState.query = {}
      setKeys(createApiKey())
      const late = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(late.promise)
      const wrapper = await mountView()
      const directory = wrapper.getComponent({ name: 'KeyWorkbench' })
      const first = directory.props('rows')[0]
      expect(first.usagePending).toBe(true)
      setKeys({ ...createApiKey(), id: 2, name: 'second' })
      await wrapper.get('.kw-list-foot button').trigger('click')
      await flushPromises()
      const appended = directory.props('rows')
      expect(appended[0]).toBe(first)
      late.resolve({ stats: { 1: { api_key_id: 1, today_actual_cost: 1.25, total_actual_cost: 2 } } })
      await flushPromises()
      expect(directory.props('rows')).toBe(appended)
      expect(first.usagePending).toBe(false)
      expect(wrapper.get('.kw-amount').text()).toBe('$1.25')
    })

    it('retries a failed workspace page without cancelling another page or fetching the list again', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      routeState.query = {}
      const first = deferred<{ stats: Record<string, unknown> }>()
      const retry = deferred<{ stats: Record<string, unknown> }>()
      setKeys(createApiKey())
      getDashboardApiKeysUsage.mockReturnValueOnce(first.promise).mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(retry.promise)
      const wrapper = await mountView()
      setKeys({ ...createApiKey(), id: 2 })
      await wrapper.get('.kw-list-foot button').trigger('click')
      await flushPromises()
      await wrapper.get('[data-test="retry-key-usage"]').trigger('click')
      expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0])).toEqual([[1], [2], [2]])
      expect(listKeys).toHaveBeenCalledTimes(2)
      expect(getDashboardApiKeysUsage.mock.calls[0][1].signal.aborted).toBe(false)
      expect(wrapper.findAll('.kw-row-spend[aria-busy="true"]')).toHaveLength(2)
      retry.resolve({ stats: { 2: { api_key_id: 2, today_actual_cost: 0, total_actual_cost: 0 } } })
      first.resolve({ stats: { 1: { api_key_id: 1, today_actual_cost: 0.25, total_actual_cost: 30 } } })
      await flushPromises()
      expect(wrapper.findAll('.kw-row-spend').map(row => row.text())).toEqual([
        expect.stringMatching(/\$0\.25$/), expect.stringMatching(/\$0\.00$/),
      ])
      expect(wrapper.find('[data-test="retry-key-usage"]').exists()).toBe(false)
    })

    it.each(['list', 'amount'])('refreshes once after a long absence despite an outstanding %s request', async pending => {
      routeState.query = {}
      const request = deferred<unknown>()
      const api = pending === 'list' ? listKeys : getDashboardApiKeysUsage
      api.mockReturnValueOnce(request.promise)
      const wrapper = await mountView()
      const oldSignal = api.mock.calls[0].at(-1).signal as AbortSignal
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 7 * 60_000)
      setKeys({ ...createApiKey(), status: 'inactive' })
      getDashboardApiKeysUsage.mockResolvedValue({ stats: { 1: { today_actual_cost: 2.5, total_actual_cost: 8 } } })
      hidden.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('pageshow'))
      await flushPromises()
      expect(oldSignal.aborted).toBe(true)
      request.reject(new Error('old response'))
      await flushPromises()
      expect(listKeys).toHaveBeenCalledTimes(2)
      expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(pending === 'list' ? 1 : 2)
      expect(wrapper.get('.kw-row-spend').text()).toContain('$2.50')
      expect(wrapper.get('.kw-row-connect').attributes('disabled')).toBeDefined()
      expect(showError).not.toHaveBeenCalled()
    })

    it('rolls the default dates forward after midnight and discards yesterday’s late reply', async () => {
      vi.useRealTimers()
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
      vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 30))
      const yesterday = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(yesterday.promise).mockResolvedValueOnce({
        stats: { 1: { api_key_id: 1, today_actual_cost: 0, total_actual_cost: 7.5 } },
      })
      const wrapper = await mountView()
      const oldSignal = getDashboardApiKeysUsage.mock.calls[0][1].signal as AbortSignal
      await vi.advanceTimersByTimeAsync(60000)
      await flushPromises()
      expect(oldSignal.aborted).toBe(true)
      const dates = { start_date: '2026-12-03', end_date: '2027-01-01' }
      expect(listKeys.mock.lastCall?.[2]).toMatchObject(dates)
      expect(getDashboardApiKeysUsage.mock.lastCall?.[1]).toMatchObject(dates)
      yesterday.reject(new Error('old day'))
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(wrapper.get('[data-testid="key-today-usage"]').text()).toBe('$0.00')
      expect(wrapper.get('[data-testid="key-total-usage"]').text()).toBe('$7.5000')
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      expect(listKeys).toHaveBeenCalledTimes(2)
    })

    it('recovers an interrupted midnight amount without moving a custom range or reloading the list again', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.useRealTimers()
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
      vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 30))
      const wrapper = await mountView()
      wrapper.getComponent(DateRangePicker).vm.$emit('change', { startDate: '2026-10-01', endDate: '2026-10-15', preset: null })
      await flushPromises()
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(120000)
      expect(listKeys).toHaveBeenCalledTimes(2)
      getDashboardApiKeysUsage.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
        stats: { 1: { api_key_id: 1, today_actual_cost: 0, total_actual_cost: 2.5 } },
      })
      hidden.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(3)
      window.dispatchEvent(new Event('online'))
      await flushPromises()
      expect(listKeys).toHaveBeenCalledTimes(3)
      expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(4)
      expect(wrapper.get('[data-testid="key-today-usage"]').text()).toBe('$0.00')
      expect(wrapper.get('[data-testid="key-total-usage"]').text()).toBe('$2.5000')
      expect(getDashboardApiKeysUsage.mock.lastCall?.[1]).toMatchObject({ start_date: '2026-10-01', end_date: '2026-10-15' })
    })

    it('keeps the chosen date range for a usage-only retry and cancels it when filters change', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const wrapper = await mountView()
      const retry = deferred<{ stats: Record<string, unknown> }>()
      const range = { startDate: '2026-10-02', endDate: '2026-10-05', preset: null }
      getDashboardApiKeysUsage.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(retry.promise)
      wrapper.getComponent(DateRangePicker).vm.$emit('change', range)
      await flushPromises()
      await wrapper.get('[data-test="retry-key-usage"]').trigger('click')
      const retryOptions = getDashboardApiKeysUsage.mock.lastCall?.[1]
      expect(retryOptions).toMatchObject({ start_date: range.startDate, end_date: range.endDate, timezone: getBrowserTimeZone() })
      expect(listKeys).toHaveBeenCalledTimes(2)
      expect(wrapper.find('[data-test="usage-pending"]').exists()).toBe(true)
      expect(wrapper.get('[data-testid="key-total-usage"]').attributes('aria-busy')).toBe('true')
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        1: { api_key_id: 1, today_actual_cost: 0, total_actual_cost: 0 },
      } })
      wrapper.getComponent(DateRangePicker).vm.$emit('change', { ...range, endDate: '2026-10-06' })
      await flushPromises()
      expect(retryOptions.signal.aborted).toBe(true)
      retry.reject(new Error('late error'))
      await flushPromises()
      expect(showError).toHaveBeenCalledTimes(1)
      expect(wrapper.find('[data-test="retry-key-usage"]').exists()).toBe(false)
    })

    it('withholds contradictory batch key IDs and accepts a matching retry', async () => {
      setKeys(createApiKey())
      const amounts = { today_actual_cost: 0.25, total_actual_cost: 4 }
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: { 1: { ...amounts, api_key_id: 2 } } })
      const wrapper = await mountView()
      expect(wrapper.get('[data-testid=key-today-usage]').text()).toBe('—')
      expect(wrapper.find('button[data-testid=key-period-analysis]').exists()).toBe(false)
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: { 1: { ...amounts, api_key_id: 1 } } })
      await wrapper.get('[data-test=retry-key-usage]').trigger('click')
      await flushPromises()
      expect(wrapper.get('button[data-testid=key-today-usage]').text()).toBe('$0.25')
    })

    it('shows available spending fields and retries only incomplete rows in workspace and full management', async () => {
      routeState.query = {}
      setKeys(...[1, 2, 3, 4].map(id => ({ ...createApiKey(), id, name: `key-${id}` })))
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        1: { api_key_id: 1, total_actual_cost: 8.25 },
        2: { api_key_id: 2, today_actual_cost: 0.25 },
        3: { api_key_id: 3, today_actual_cost: 0, total_actual_cost: 0 },
      } })
      const wrapper = await mountView()
      expect(wrapper.findAll('.kw-row-spend')[0].text()).toContain('—')
      expect(wrapper.get('.kw-amount').text()).toBe('—')
      expect(wrapper.find('[data-test="retry-key-usage"]').exists()).toBe(true)
      await wrapper.get('.kw-identity[data-key-id="2"]').trigger('click')
      expect(wrapper.get('.kw-amount').text()).toBe('$0.25')
      await wrapper.get('.kw-mode').trigger('click')
      const today = () => wrapper.findAll('[data-testid="key-today-usage"]').map(cell => cell.text())
      const total = () => wrapper.findAll('[data-testid="key-total-usage"]').map(cell => cell.text())
      expect(today()).toEqual(['—', '$0.25', '$0.00', '—'])
      expect(total()).toEqual(['$8.2500', '—', '$0.0000', '—'])
      const analysisIds = (testId: string) => wrapper.findAll(`button[data-testid="${testId}"]`).map(button => button.attributes('data-key-id'))
      expect(analysisIds('key-today-usage')).toEqual(['2', '3'])
      expect(analysisIds('key-period-analysis')).toEqual(['1', '3'])
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        1: { api_key_id: 1, today_actual_cost: 0, total_actual_cost: 8.25 },
        2: { api_key_id: 2, today_actual_cost: 0.25, total_actual_cost: 4 },
        4: { api_key_id: 4, today_actual_cost: 0.75, total_actual_cost: 2 },
      } })
      await wrapper.get('[data-test="retry-key-usage"]').trigger('click')
      await flushPromises()
      expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0])).toEqual([[1, 2, 3, 4], [1, 2, 4]])
      expect(listKeys).toHaveBeenCalledTimes(1)
      expect(today()).toEqual(['$0.00', '$0.25', '$0.00', '$0.75'])
      expect(total()).toEqual(['$8.2500', '$4.0000', '$0.0000', '$2.0000'])
      expect(wrapper.find('[data-test="retry-key-usage"]').exists()).toBe(false)
      expect(showError).not.toHaveBeenCalled()
    })

    it('keeps receipt precision for positive charges below one dollar across key views', async () => {
      routeState.query = {}
      getDashboardApiKeysUsage.mockResolvedValue({ stats: {
        1: { api_key_id: 1, today_actual_cost: 0.0072, total_actual_cost: 0.99999999 },
      } })
      const wrapper = await mountView()
      const amounts = (scope: string) => wrapper.findAll(`${scope} button[aria-label*="Usage analytics"]`).map(button => button.text())
      expect(amounts('.key-workbench')).toEqual(['$0.0072', '$0.0072'])
      await wrapper.get('.kw-mode').trigger('click')
      wrapper.getComponent(DateRangePicker).vm.$emit('change', {
        startDate: '2026-10-05', endDate: '2026-10-06', preset: null,
      })
      await flushPromises()
      expect(amounts('[data-test="key-usage"]')).toEqual(['$0.99999999', '$0.0072'])
      expect(wrapper.get('[data-testid="key-total-usage"]').text()).toBe('$0.99999999')
    })

    it('rejects invalid amounts while preserving sub-cent charges in the classic table', async () => {
      setKeys(createApiKey(), { ...createApiKey(), id: 2 }, { ...createApiKey(), id: 3 })
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        1: { api_key_id: 1, today_actual_cost: null, total_actual_cost: Infinity },
        2: { api_key_id: 2, today_actual_cost: 0.001, total_actual_cost: 0.00000001 },
        3: { api_key_id: 3, today_actual_cost: 0.000000001, total_actual_cost: '0' },
      } })
      const wrapper = await mountView()
      expect(wrapper.findAll('[data-testid="key-today-usage"]').map(cell => cell.text())).toEqual(['—', '$0.001', '<$0.00000001'])
      expect(wrapper.findAll('[data-testid="key-total-usage"]').map(cell => cell.text())).toEqual(['—', '$0.00000001', '—'])
    })

    it('distinguishes zero from missing spending in the workspace list, detail and management table', async () => {
      routeState.query = {}
      setKeys(createApiKey(), { ...createApiKey(), id: 2, name: 'second-key', quota_used: 42 })
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        1: { api_key_id: 1, today_actual_cost: 0, total_actual_cost: 0 },
      } })
      const wrapper = await mountView()
      const amounts = wrapper.findAll('.kw-row-spend').map(cell => cell.text())
      expect(amounts[0]).toContain('$0.00')
      expect(amounts[1]).toContain('—')
      expect(wrapper.get('.kw-amount').text()).toBe('$0.00')
      await wrapper.get('.kw-identity[data-key-id="2"]').trigger('click')
      expect(wrapper.get('.kw-amount').text()).toBe('—')

      await wrapper.get('.kw-mode').trigger('click')
      expect(wrapper.find('[data-test="usage-pending"]').exists()).toBe(false)
      expect(wrapper.findAll('[data-testid="key-today-usage"]').map(cell => cell.text())).toEqual(['$0.00', '—'])
      expect(wrapper.findAll('[data-testid="key-total-usage"]').map(cell => cell.text())).toEqual(['$0.0000', '—'])
      expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0])).toEqual([[1, 2]])
    })

    it('ignores an old spending error while the new date range is still loading its keys', async () => {
      const oldUsage = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(oldUsage.promise)
      const wrapper = await mountView()
      const oldSignal = getDashboardApiKeysUsage.mock.calls[0][1].signal as AbortSignal
      const filtered = deferred<{ items: ApiKey[]; pages: number; total: number }>()
      listKeys.mockReturnValueOnce(filtered.promise)
      wrapper.findComponent(DateRangePicker).vm.$emit('change', {
        startDate: '2026-10-01', endDate: '2026-10-31', preset: null,
      })
      await flushPromises()
      expect(listKeys).toHaveBeenCalledTimes(2)
      expect(oldSignal.aborted).toBe(true)
      oldUsage.reject(new Error('Old range failed'))
      await flushPromises()
      expect(showError).not.toHaveBeenCalledWith('keys.failedToLoadUsage')
      expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(1)

      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        1: { api_key_id: 1, today_actual_cost: 0.5, total_actual_cost: 12.25 },
      } })
      filtered.resolve({ items: [createApiKey()], pages: 1, total: 1 })
      await flushPromises()
      expect(getDashboardApiKeysUsage).toHaveBeenLastCalledWith([1], expect.objectContaining({
        start_date: '2026-10-01', end_date: '2026-10-31',
      }))
      expect(wrapper.get('[data-testid="key-total-usage"]').text()).toBe('$12.2500')
    })

    it('keeps first-page spending visible when it arrives after a workspace append', async () => {
      routeState.query = {}
      setKeys(createApiKey())
      const first = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(first.promise)
      const wrapper = await mountView()
      expect(wrapper.get('.kw-row-spend').attributes('aria-busy')).toBe('true')
      expect(wrapper.get('.kw-amount').attributes('aria-busy')).toBe('true')
      expect(wrapper.findAll('.kw-spend-placeholder')).toHaveLength(2)
      setKeys({ ...createApiKey(), id: 2, name: 'second-key' })
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        2: { api_key_id: 2, today_actual_cost: 0, total_actual_cost: 0 },
      } })
      await wrapper.get('.kw-list-foot button').trigger('click')
      await flushPromises()
      const amounts = () => wrapper.findAll('.kw-row-spend').map(cell => cell.text())
      expect(amounts()[1]).toContain('$0.00')
      expect(wrapper.findAll('.kw-row-spend[aria-busy="true"]')).toHaveLength(1)

      first.resolve({ stats: { 1: { api_key_id: 1, today_actual_cost: 0.5, total_actual_cost: 12.25 } } })
      await flushPromises()
      expect(wrapper.find('.kw-spend-placeholder').exists()).toBe(false)
      expect(wrapper.find('.kw-amount[aria-busy="true"], .kw-row-spend[aria-busy="true"]').exists()).toBe(false)
      expect(amounts()[0]).toContain('$0.50')
      expect(amounts()[1]).toContain('$0.00')
      await wrapper.get('.kw-mode').trigger('click')
      expect(wrapper.find('[data-test="usage-pending"]').exists()).toBe(false)
      expect(wrapper.findAll('[data-testid="key-total-usage"]').map(cell => cell.text())).toEqual(['$12.2500', '$0.0000'])
      expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0])).toEqual([[1], [2]])
    })

    it('keeps the latest amount for a key repeated across pages without losing its earlier neighbors', async () => {
      setKeys(createApiKey(), { ...createApiKey(), id: 2, name: 'second-key' })
      const first = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(first.promise)
      const wrapper = await mountView()
      setKeys({ ...createApiKey(), id: 2, name: 'second-key' })
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        2: { api_key_id: 2, today_actual_cost: 0, total_actual_cost: 0 },
      } })
      await wrapper.get('[data-test="load-more"]').trigger('click')
      await flushPromises()
      first.resolve({ stats: {
        1: { api_key_id: 1, today_actual_cost: 0.5, total_actual_cost: 1 },
        2: { api_key_id: 2, today_actual_cost: 99, total_actual_cost: 99 },
      } })
      await flushPromises()
      expect(wrapper.findAll('[data-testid="key-today-usage"]').map(cell => cell.text())).toEqual(['$0.50', '$0.00'])
    })

    it('preserves the published amounts if a later refresh page fails and only requests the committed keys', async () => {
      const first = createApiKey()
      const second = { ...first, id: 2, name: 'second-key' }
      const added = { ...first, id: 3, name: 'new-key' }
      const pages = { pages: 2, total: 2 }
      listKeys.mockResolvedValueOnce({ ...pages, items: [first] }).mockResolvedValueOnce({ ...pages, items: [second] })
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: { 1: { today_actual_cost: 1 } } })
        .mockResolvedValueOnce({ stats: { 2: { today_actual_cost: 0 } } })
      const wrapper = await mountView()
      await wrapper.get('[data-test="load-more"]').trigger('click')
      await flushPromises()
      const amounts = () => wrapper.findAll('[data-testid="key-today-usage"]').map(cell => cell.text())
      expect(amounts()).toEqual(['$1.00', '$0.00'])

      listKeys.mockResolvedValueOnce({ ...pages, items: [added, first] }).mockRejectedValueOnce(new Error('Page two unavailable'))
      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(amounts()).toEqual(['$1.00', '$0.00'])
      expect(getDashboardApiKeysUsage).toHaveBeenCalledTimes(2)
      expect(wrapper.find('[data-test="retry-key-usage"]').exists()).toBe(false)

      listKeys.mockResolvedValueOnce({ pages: 2, total: 3, items: [added, first] })
        .mockResolvedValueOnce({ pages: 2, total: 3, items: [first, second] })
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        1: { today_actual_cost: 1.5 }, 2: { today_actual_cost: 0 }, 3: { today_actual_cost: 2 },
      } })
      await wrapper.get('[data-test="retry-page"]').trigger('click')
      await flushPromises()
      expect(getDashboardApiKeysUsage.mock.calls.map(call => call[0])).toEqual([[1], [2], [3, 1, 2]])
      expect(amounts()).toEqual(['$2.00', '$1.50', '$0.00'])
    })

    it.each(['before', 'after'])('ignores stale usage errors %s the retried refresh returns', async timing => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const firstPage = { items: [createApiKey()], pages: 2, total: 2 }
      const second = { ...createApiKey(), id: 2, name: 'second-key' }
      listKeys.mockResolvedValueOnce(firstPage).mockResolvedValueOnce({ items: [second], pages: 2, total: 2 })
      const wrapper = await mountView()
      const oldUsage = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(oldUsage.promise)
      await wrapper.get('[data-test="load-more"]').trigger('click')
      await flushPromises()
      const oldSignal = getDashboardApiKeysUsage.mock.lastCall?.[1].signal as AbortSignal

      listKeys.mockResolvedValueOnce(firstPage).mockRejectedValueOnce(new Error('Page two unavailable'))
      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(showError).toHaveBeenCalledWith('keys.failedToLoad')
      expect(oldSignal.aborted).toBe(true)

      const retry = deferred<{ items: ApiKey[]; pages: number; total: number }>()
      listKeys.mockReturnValueOnce(retry.promise)
      getDashboardApiKeysUsage.mockResolvedValueOnce({ stats: {
        2: { api_key_id: 2, today_actual_cost: 0.5, total_actual_cost: 12 },
      } })
      await wrapper.get('[data-test="retry-page"]').trigger('click')
      await flushPromises()
      expect(listKeys.mock.calls.map(call => call[0])).toEqual([1, 2, 1, 2, 1])
      if (timing === 'before') oldUsage.reject(new Error('Stale usage'))
      await flushPromises()
      retry.resolve({ items: [second], pages: 1, total: 1 })
      await flushPromises()
      if (timing === 'after') oldUsage.reject(new Error('Stale usage'))
      await flushPromises()
      expect(showError).not.toHaveBeenCalledWith('keys.failedToLoadUsage')
      expect(wrapper.get('[data-testid="key-today-usage"]').text()).toBe('$0.50')
    })

    it('keeps outstanding amounts during append retry and cancels them on refresh and unmount', async () => {
      setKeys(createApiKey())
      const first = deferred<{ stats: Record<string, unknown> }>()
      const second = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      const wrapper = await mountView()
      listKeys.mockRejectedValueOnce(new Error('Unavailable'))
      await wrapper.get('[data-test="load-more"]').trigger('click')
      await flushPromises()
      const next = { ...createApiKey(), id: 2, name: 'second-key' }
      setKeys(next)
      await wrapper.get('[data-test="retry-page"]').trigger('click')
      await flushPromises()
      const signals = getDashboardApiKeysUsage.mock.calls.map(call => call[1].signal as AbortSignal)
      expect(signals.map(signal => signal.aborted)).toEqual([false, false])
      expect(wrapper.findAll('[data-test="usage-pending"]')).toHaveLength(2)

      listKeys.mockResolvedValueOnce({ items: [createApiKey(), next], pages: 1, total: 2 })
      const refreshed = deferred<{ stats: Record<string, unknown> }>()
      getDashboardApiKeysUsage.mockReturnValueOnce(refreshed.promise)
      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(signals.map(signal => signal.aborted)).toEqual([true, true])
      first.resolve({ stats: { 1: { api_key_id: 1, today_actual_cost: 99, total_actual_cost: 99 } } })
      second.reject(new Error('late error'))
      await flushPromises()
      expect(wrapper.findAll('[data-test="usage-pending"]')).toHaveLength(2)
      expect(wrapper.text()).not.toContain('$99.0000')
      expect(showError).not.toHaveBeenCalledWith('keys.failedToLoadUsage')
      const refreshSignal = getDashboardApiKeysUsage.mock.lastCall?.[1].signal as AbortSignal
      expect(refreshSignal.aborted).toBe(false)
      wrapper.unmount()
      expect(refreshSignal.aborted).toBe(true)
    })

    it('renders the key list without waiting for slow usage stats', async () => {
      let resolveUsage!: (value: { stats: Record<string, unknown> }) => void
      getDashboardApiKeysUsage.mockReturnValue(new Promise((resolve) => { resolveUsage = resolve }))
      const wrapper = await mountView()

      const table = wrapper.findComponent({ name: 'DataTable' })
      expect(table.props('loading')).toBe(false)
      expect(table.props('data')).toHaveLength(1)
      expect(wrapper.find('[data-test="usage-pending"]').exists()).toBe(true)

      resolveUsage({
        stats: { 1: { api_key_id: 1, today_actual_cost: 0.5, total_actual_cost: 12.25 } },
      })
      await flushPromises()
      expect(wrapper.find('[data-test="usage-pending"]').exists()).toBe(false)
      expect(wrapper.get('[data-test="key-details"]').text()).toContain('$12.2500')
    })

    it('stops showing usage placeholders when the usage request fails', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      getDashboardApiKeysUsage.mockRejectedValue(new Error('timeout'))
      const wrapper = await mountView()

      expect(wrapper.find('[data-test="usage-pending"]').exists()).toBe(false)
      const today = () => wrapper.get('[data-testid="key-today-usage"]').text()
      const total = () => wrapper.get('[data-testid="key-total-usage"]').text()
      expect(today()).toBe('—')
      expect(total()).toBe('—')

      getDashboardApiKeysUsage.mockResolvedValueOnce({
        stats: { 1: { api_key_id: 1, today_actual_cost: 0, total_actual_cost: 12 } },
      })
      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(today()).toBe('$0.00')
      expect(total()).toBe('$12.0000')

      await wrapper.get('button[title="Refresh"]').trigger('click')
      await flushPromises()
      expect(today()).toBe('—')
      expect(total()).toBe('—')
      consoleError.mockRestore()
    })
  })

  describe('multi-group site policy', () => {
    beforeEach(() => {
      setKeys({ ...createApiKey(), group_id: 42, group_ids: [42, 43] })
      getAvailableGroups.mockResolvedValue([{ id: 42, name: 'Primary', platform: 'openai' }, { id: 43, name: 'Extra', platform: 'openai' }])
    })

    it.each([undefined, true, false])('gates create and edit for setting=%s while preserving configured bindings', async enabled => {
      getPublicSettings.mockResolvedValue(enabled === undefined ? {} : { api_key_multi_group_enabled: enabled })
      const wrapper = await mountView()
      await getButtonByText(wrapper, 'common.edit').trigger('click')
      expect(wrapper.find('[data-testid="key-additional-groups"]').exists()).toBe(enabled !== false)
      expect(wrapper.find('[data-testid="key-single-group-hint"]').exists()).toBe(enabled === false)
      await submitKeyForm(wrapper)
      const payload = updateKey.mock.calls[0]?.[1]
      expect(payload.group_id).toBe(42)
      if (enabled === false) expect(payload).not.toHaveProperty('group_ids')
      else expect(payload.group_ids).toEqual([42, 43])
      await getButtonByText(wrapper, 'Create API Key').trigger('click')
      expect(wrapper.find('[data-testid="key-additional-groups"]').exists()).toBe(enabled !== false)
      await wrapper.get('[data-testid="key-form-name"]').setValue('fixture-created')
      wrapper.getComponent('[data-testid="key-form-group"]').vm.$emit('update:modelValue', 42)
      await nextTick()
      await submitKeyForm(wrapper)
      expect(createKey.mock.calls[0]?.[9]).toEqual(enabled === false ? undefined : [42])
    })

    it('saves hidden extra bindings after filtering and sorting the edit dialog', async () => {
      getPublicSettings.mockResolvedValue({ api_key_multi_group_enabled: true })
      getAvailableGroups.mockResolvedValue([
        { id: 42, name: 'Primary', platform: 'openai', rate_multiplier: 1 },
        { id: 43, name: 'Existing Claude', platform: 'anthropic', rate_multiplier: 1.3 },
        { id: 44, name: 'Extra GPT', platform: 'openai', rate_multiplier: 0.1 },
      ])
      const wrapper = await mountView()
      await getButtonByText(wrapper, 'common.edit').trigger('click')
      await wrapper.get('[data-testid="group-platform-filter"]').setValue('openai')
      await wrapper.get('[data-testid="group-rate-sort"]').setValue('asc')
      expect(wrapper.find('[data-testid="key-additional-groups"] input[value="43"]').exists()).toBe(false)
      await wrapper.get('[data-testid="key-additional-groups"] input[value="44"]').setValue(true)
      await submitKeyForm(wrapper)
      expect(updateKey.mock.calls[0]?.[1].group_ids).toEqual([42, 43, 44])
    })
  })
})
