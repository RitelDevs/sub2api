import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'

import SubscriptionsView from '../SubscriptionsView.vue'

const { listSubscriptions, assignSubscription, getAllGroups, listUsers, searchUsageUsers, showError } = vi.hoisted(() => ({
  listSubscriptions: vi.fn(),
  assignSubscription: vi.fn(),
  showError: vi.fn(),
  getAllGroups: vi.fn(),
  listUsers: vi.fn(),
  searchUsageUsers: vi.fn()
}))

vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    subscriptions: { list: listSubscriptions, assign: assignSubscription },
    groups: { getAll: getAllGroups },
    users: { list: listUsers },
    usage: { searchUsers: searchUsageUsers }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError,
    showSuccess: vi.fn()
  })
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: { id?: number }) =>
        key === 'admin.redeem.userPrefix' ? `User #${params?.id}` : key
    })
  }
})

const DataTableStub = {
  props: ['data'],
  template: `
    <div>
      <div v-for="row in data" :key="row.id">
        <slot name="cell-user" :row="row" />
        <slot name="cell-usage" :row="row" />
        <slot name="cell-expires_at" :value="row.expires_at" />
      </div>
    </div>
  `
}

const RouterLinkStub = defineComponent({
  name: 'RouterLink',
  props: { to: { type: Object, required: true } },
  template: '<a :href="`${to.path}?user_id=${to.query.user_id}`"><slot /></a>'
})

describe('admin subscription users', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    listSubscriptions.mockResolvedValue({
      items: [{
        id: 9,
        user_id: 42,
        group_id: 3,
        status: 'active',
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: null,
        daily_usage_usd: 0,
        weekly_usage_usd: 0,
        monthly_usage_usd: 0,
        daily_window_start: null,
        weekly_window_start: null,
        monthly_window_start: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        user: { email: 'reader@example.com', username: 'Reader' }
      }],
      total: 1,
      pages: 1
    })
    assignSubscription.mockResolvedValue({})
    getAllGroups.mockResolvedValue([])
    listUsers.mockResolvedValue({
      items: [{ id: 42, email: 'reader@example.com' }],
      total: 1,
      pages: 1
    })
    searchUsageUsers.mockResolvedValue([
      { id: 14, email: 'deleted@example.com', deleted: true }
    ])
  })

  const mountView = () => mount(SubscriptionsView, {
    global: {
      stubs: {
        AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="actions" /><slot name="filters" /><slot name="table" /></div>' },
        DataTable: DataTableStub,
        RouterLink: RouterLinkStub,
        Pagination: true,
        BaseDialog: {
          props: ['show'],
          template: '<div v-if="show"><slot /><slot name="footer" /></div>'
        },
        ConfirmDialog: true,
        EmptyState: true,
        Select: true,
        GroupBadge: true,
        GroupOptionItem: true,
        Icon: true,
        Teleport: true
      }
    }
  })

  it('searches current users when assigning a subscription', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      await wrapper.findAll('button')
        .find((button) => button.text() === 'admin.subscriptions.assignSubscription')!
        .trigger('click')
      const search = wrapper.get('[data-assign-user-search] input')
      await search.trigger('focus')
      await search.setValue('  example.com  ')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()

      expect(listUsers).toHaveBeenCalledWith(1, 30, {
        search: 'example.com', sort_by: 'email', sort_order: 'asc'
      })
      expect(searchUsageUsers).not.toHaveBeenCalled()
      const picker = wrapper.get('[data-assign-user-search]')
      expect(picker.text()).toContain('reader@example.com')
      expect(picker.text()).not.toContain('deleted@example.com')
      await picker.get('button').trigger('click')
      expect((search.element as HTMLInputElement).value).toBe('reader@example.com')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it.each(['another', ''])('clears the assignment user immediately when input changes to %j', async (keyword) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      await wrapper.findAll('button')
        .find((button) => button.text() === 'admin.subscriptions.assignSubscription')!
        .trigger('click')
      const form = wrapper.get('#assign-subscription-form')
      form.getComponent({ name: 'Select' }).vm.$emit('update:modelValue', 3)
      const search = wrapper.get('[data-assign-user-search] input')
      await search.trigger('focus')
      await search.setValue('reader')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      await wrapper.get('[data-assign-user-search] button').trigger('click')

      await search.setValue(keyword)
      await form.trigger('submit')
      await flushPromises()

      expect(assignSubscription).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.subscriptions.pleaseSelectUser')
      expect(listUsers).toHaveBeenCalledTimes(1)

      listUsers.mockResolvedValue({ items: [{ id: 84, email: 'another@example.com' }] })
      await search.trigger('focus')
      await search.setValue('another')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      await wrapper.get('[data-assign-user-search] button').trigger('click')
      await form.trigger('submit')
      await flushPromises()

      expect(assignSubscription).toHaveBeenCalledTimes(1)
      expect(assignSubscription).toHaveBeenCalledWith({
        user_id: 84, group_id: 3, validity_days: 30
      })
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('keeps deleted users available when filtering subscription history', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      const search = wrapper.get('[data-filter-user-search] input')
      await search.trigger('focus')
      await search.setValue('deleted')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()

      expect(searchUsageUsers).toHaveBeenCalledWith('deleted')
      expect(listUsers).not.toHaveBeenCalled()
      const picker = wrapper.get('[data-filter-user-search]')
      expect(picker.text()).toContain('deleted@example.com')
      await picker.get('button').trigger('click')
      expect(listSubscriptions).toHaveBeenLastCalledWith(
        1, expect.any(Number), expect.objectContaining({ user_id: 14 }), expect.any(Object)
      )
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('discards stale search responses and clears the active history filter when its text changes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      let finish!: (result: unknown) => void
      searchUsageUsers.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      const picker = wrapper.get('[data-filter-user-search]')
      const search = picker.get('input')
      await search.setValue('original')
      await vi.advanceTimersByTimeAsync(300)
      await search.setValue('deleted')
      await vi.advanceTimersByTimeAsync(300)
      finish([{ id: 91, email: 'stale@example.com' }])
      await flushPromises()
      expect(picker.text()).toContain('deleted@example.com')
      expect(picker.text()).not.toContain('stale@example.com')
      await picker.get('button').trigger('click')
      await search.setValue('')
      await vi.advanceTimersByTimeAsync(300)
      expect(listSubscriptions).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({ user_id: undefined }), expect.anything())
      expect(searchUsageUsers).toHaveBeenCalledTimes(2)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('limits assignment to active subscription groups, validates the draft and resets it on reopen', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    getAllGroups.mockResolvedValueOnce([
      { id: 1, status: 'active', subscription_type: 'standard', name: 'standard' },
      { id: 2, status: 'inactive', subscription_type: 'subscription', name: 'inactive' },
      { id: 3, status: 'active', subscription_type: 'subscription', name: 'monthly' }
    ])
    const wrapper = mountView()
    try {
      await flushPromises()
      const open = () => wrapper.findAll('button').find(item => item.text() === 'admin.subscriptions.assignSubscription')!.trigger('click')
      await open()
      const form = wrapper.get('#assign-subscription-form')
      const group = form.getComponent({ name: 'Select' })
      expect(group.props('options')).toEqual([expect.objectContaining({ value: 3, label: 'monthly' })])
      await form.get('[data-assign-user-search] input').setValue('reader')
      await vi.advanceTimersByTimeAsync(300)
      await form.get('[data-assign-user-search] button').trigger('click')
      await form.trigger('submit')
      expect(showError).toHaveBeenLastCalledWith('admin.subscriptions.pleaseSelectGroup')
      group.vm.$emit('update:modelValue', 3)
      for (const days of ['', 0, 1.5, 36501]) {
        await form.get('input[type=number]').setValue(days)
        await form.trigger('submit')
        expect(showError).toHaveBeenLastCalledWith('admin.subscriptions.validityDaysRequired')
      }
      expect(assignSubscription).not.toHaveBeenCalled()
      await form.get('input[type=number]').setValue(36500)
      await form.trigger('submit')
      await flushPromises()
      expect(assignSubscription).toHaveBeenCalledWith({ user_id: 42, group_id: 3, validity_days: 36500 })
      expect(wrapper.find('#assign-subscription-form').exists()).toBe(false)
      await open()
      const reopened = wrapper.get('#assign-subscription-form')
      expect(reopened.get<HTMLInputElement>('input[type=number]').element.value).toBe('30')
      expect(reopened.get<HTMLInputElement>('[data-assign-user-search] input').element.value).toBe('')
      expect(reopened.getComponent({ name: 'Select' }).props('modelValue')).toBeNull()
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('distinguishes one-time daily quota expiry from rolling resets and omits unlimited windows', async () => {
    const now = Date.now()
    const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString()
    listSubscriptions.mockResolvedValueOnce({ items: [{
      id: 9, user_id: 42, status: 'active', starts_at: at(-60), expires_at: at(45),
      group: { daily_limit_usd: 10, weekly_limit_usd: 100, monthly_limit_usd: null },
      daily_usage_usd: 9, weekly_usage_usd: 75, daily_window_start: at(-60), weekly_window_start: at(-60)
    }], pages: 1 })
    const wrapper = mountView()
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('admin.subscriptions.quotaEndsInMinutes')
      expect(wrapper.text()).toContain('admin.subscriptions.resetInDaysHours')
      expect(wrapper.text()).toContain('admin.subscriptions.minutesRemaining')
      expect(wrapper.text()).not.toContain('admin.subscriptions.monthly')
      const bars = wrapper.findAll('[role=progressbar]')
      expect(bars.map(bar => bar.attributes('data-tone'))).toEqual(['danger', 'orange'])
      expect(bars[0].attributes('aria-label')).toContain('$9.00 / $10.00')
    } finally {
      wrapper.unmount()
    }
  })

  it('renders the user as a link to that user filtered usage records', async () => {
    const wrapper = mountView()

    await flushPromises()

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.text()).toBe('Reader')
    expect(wrapper.text()).toContain('reader@example.com')
    expect(link.props('to')).toEqual({ path: '/admin/usage', query: { user_id: 42 } })
  })

  it('uses the user ID label for the usage link when the user is gone', async () => {
    listSubscriptions.mockResolvedValue({
      items: [{
        id: 9,
        user_id: 42,
        group_id: 3,
        status: 'active',
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: null,
        daily_usage_usd: 0,
        weekly_usage_usd: 0,
        monthly_usage_usd: 0,
        daily_window_start: null,
        weekly_window_start: null,
        monthly_window_start: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        user: null
      }],
      total: 1,
      pages: 1
    })

    const wrapper = mountView()
    await flushPromises()

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.text()).toBe('User #42')
    expect(link.props('to')).toEqual({ path: '/admin/usage', query: { user_id: 42 } })
  })
})
