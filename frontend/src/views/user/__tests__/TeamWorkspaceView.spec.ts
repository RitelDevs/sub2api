import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import TeamRequestsPanel from '@/components/teams/TeamRequestsPanel.vue'
import { clearViewCache, getViewCache, setViewCache } from '@/utils/viewCache'
import TeamWorkspaceView from '../TeamWorkspaceView.vue'

const mocks = vi.hoisted(() => ({
  access: vi.fn(), claimKey: vi.fn(), showWarning: vi.fn(), setActiveTeamId: vi.fn(),
  depositToTeam: vi.fn(), depositPreview: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(),
  refreshUser: vi.fn(), role: 'member',
  detail: vi.fn(), keys: vi.fn(), members: vi.fn(), invites: vi.fn(), ledger: vi.fn(), update: vi.fn(),
  usage: vi.fn(), attention: vi.fn(), withdraw: vi.fn(), wallet: vi.fn(), createInvite: vi.fn(), createKey: vi.fn(),
  updateKey: vi.fn(), groups: vi.fn(),
}))
vi.mock('@/api/teams', () => ({
  teamsAPI: {
    getTeamDetail: mocks.detail, listTeamAPIKeys: mocks.keys, listMembers: mocks.members,
    listTeamInvitations: mocks.invites, listWalletLedger: mocks.ledger, updateTeam: mocks.update,
    getTeamUsageSummary: mocks.usage, attention: mocks.attention, withdrawFromTeam: mocks.withdraw,
    walletPreview: mocks.wallet, createInvitation: mocks.createInvite, createTeamAPIKey: mocks.createKey,
    updateTeamAPIKey: mocks.updateKey,
    depositToTeam: mocks.depositToTeam,
    depositPreview: mocks.depositPreview,
    listAccess: mocks.access, claimKey: mocks.claimKey,
  },
}))
vi.mock('@/api/groups', () => ({ userGroupsAPI: { getAvailable: mocks.groups } }))
vi.mock('@/api/teamKeyVerification', () => ({
  teamKeyVerificationAPI: { getVerificationFactors: async () => null },
  needsKeyVerification: () => true,
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({
  showWarning: mocks.showWarning, showError: mocks.showError, showSuccess: mocks.showSuccess,
}) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 17 }, refreshUser: mocks.refreshUser }) }))
vi.mock('@/stores/teams', () => ({
  useTeamsStore: () => ({
    myTeams: [{ id: 7, name: 'A' }, { id: 8, name: 'B' }],
    fetchMyTeams: async () => [],
    setActiveTeamId: mocks.setActiveTeamId,
  }),
}))
vi.mock('vue-i18n', async original => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

function detail(id: number) {
  return { id, name: `Team ${id}`, status: 'active', my_role: mocks.role, my_status: 'active',
    max_members: 20, max_api_keys: 50, description: 'initial', daily_limit_usd: 15, allow_member_key_creation: false }
}

enableAutoUnmount(afterEach)
afterEach(() => { vi.useRealTimers() })
beforeEach(() => {
  clearViewCache()
  vi.clearAllMocks()
  mocks.role = 'member'
  mocks.detail.mockImplementation(async id => detail(id))
  for (const list of [mocks.keys, mocks.invites, mocks.ledger]) list.mockResolvedValue({ items: [], total: 0 })
  mocks.access.mockResolvedValue({ items: [], total: 0, pending_review: 0, ready_to_claim: 0, my_pending: 0 })
  mocks.members.mockResolvedValue([])
  mocks.groups.mockResolvedValue([])
  mocks.usage.mockResolvedValue({ actual_cost: 12, requests: 3, members: [] })
  mocks.attention.mockResolvedValue(null)
  mocks.refreshUser.mockResolvedValue(undefined)
})

async function mountWorkspace(tab: string, id = '7') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/teams/:id', component: TeamWorkspaceView },
      { path: '/teams', component: { template: '<div />' } },
    ],
  })
  await router.push(`/teams/${id}?tab=${tab}`)
  const wrapper = shallowMount(RouterView, {
    attachTo: document.body,
    global: {
      plugins: [router],
      stubs: {
        TeamWorkspaceView: false,
        TeamOverviewPanel: false,
        TeamFields: false,
        FilterBar: false,
        TablePageLayout: { template: '<div><slot name="filters"/><slot name="table"/><slot name="pagination"/></div>' },
        RefreshButton: false,
        TeamRequestsPanel: false,
        TeamReceipts: false,
        TeamBillingPanel: false,
        TeamFundsDialog: false,
        TeamFormDialog: false,
        TeamVerification: false,
        TeamWorkspaceMembersPanel: false,
        TeamWorkspaceKeysPanel: false,
        SearchInput: false,
        Pagination: false,
        TeamMemberDialog: false,
        SegmentedControl: false,
        TeamInvitations: false,
        TeamKeyDialog: false,
        TeamSettingsPanel: false,
        TeamOwnership: false,
        TeamWalletCheck: false,
        TeamDepositCheck: false,
        KeyFactorVerification: false,
        TeamLoadError: false,
        ConfirmationPrompt: false,
        ConsoleTabs: false,
        UTextarea: false,
        MoreActions: { template: '<div><slot /></div>' },
        DataTable: {
          props: ['data'],
          template: `<div><div v-for="row in data" :key="row.id">
            <slot name="cell-member" :row="row" /><slot name="cell-name" :row="row" /><slot name="cell-actions" :row="row" />
          </div></div>`,
        },
        UAlert: false,
        UInput: false,
        UButton: false,
        UFormField: { template: '<div><slot /></div>' },
        BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },

        AppLayout: { template: '<main><slot name="actions" /><slot /></main>' },
        ApiKeySecretDialog: { props: ['secret'], template: '<output>{{ secret }}</output>' },
      },
    },
  })
  await flushPromises()
  return { wrapper, router }
}

async function openWorkspace() {
  const { wrapper, router } = await mountWorkspace('requests')
  const claim = wrapper.getComponent(TeamRequestsPanel).props('claim')
  return { wrapper, router, claim: () => claim(88, { method: 'password', password: 'fixture' }) }
}

function unloadPrevented() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('personal deposits', () => {
  it('allows 4 reviews and 3 live requests, checks updated availability and never resubmits credentials on refresh', async () => {
    mocks.role = 'admin'
    const funds = {
      balance: 100, frozen_balance: 0, pending_debits: 0, reserved_amount: 0, available: 93, estimated_amount: 7,
      waiting_requests: 3, review_requests: 4, active_requests: 7, frozen_mismatch: false,
    }
    mocks.depositPreview.mockResolvedValueOnce(funds).mockResolvedValue({
      ...funds, estimated_amount: 0, review_requests: 0, balance: 40, available: 40, waiting_requests: 0, active_requests: 0,
    })
    const { wrapper, router } = await mountWorkspace('billing')
    const byID = (id: string) => wrapper.get(`[data-testid="${id}"]`)
    await byID('open-deposit-btn').trigger('click')
    await flushPromises()
    await byID('deposit-all').trigger('click')
    expect((byID('deposit-amount-input').element as HTMLInputElement).value).toBe('93')
    await byID('deposit-amount-input').setValue('94')
    expect(wrapper.text()).toContain('teams.billing.contribution')
    expect(byID('submit-deposit-btn').attributes('disabled')).toBeDefined()
    await wrapper.get('#team-deposit-form').trigger('submit')
    expect(mocks.depositToTeam).not.toHaveBeenCalled()
    await byID('deposit-amount-input').setValue('50')
    expect(byID('submit-deposit-btn').attributes('disabled')).toBeUndefined()
    const password = () => wrapper.get('#team-deposit-form input[type=password]')
    await password().setValue('fixture')
    let reject!: (error: unknown) => void
    mocks.depositToTeam.mockReturnValueOnce(new Promise((_, fail) => { reject = fail }))
    await wrapper.get('#team-deposit-form').trigger('submit')
    await wrapper.get('#team-deposit-form').trigger('submit')
    expect(mocks.depositToTeam).toHaveBeenCalledTimes(1)
    const first = mocks.depositToTeam.mock.calls[0][1]
    expect(first).toMatchObject({ amount: 50, password: 'fixture' })
    expect(first).not.toHaveProperty('wait_for_settlement')
    await router.push('/teams/8')
    expect(router.currentRoute.value.path).toBe('/teams/7')
    reject({ reason: 'USER_INSUFFICIENT_BALANCE' })
    await flushPromises()
    expect(mocks.showError).toHaveBeenCalledWith('teams.billing.depositFunds.updated')
    expect(mocks.depositPreview).toHaveBeenCalledTimes(2)
    expect(mocks.depositToTeam).toHaveBeenCalledTimes(1)
    expect((password().element as HTMLInputElement).value).toBe('')
    expect((byID('deposit-amount-input').element as HTMLInputElement).value).toBe('50')
    expect(byID('submit-deposit-btn').attributes('disabled')).toBeDefined()
    await byID('deposit-all').trigger('click')
    mocks.depositToTeam.mockResolvedValueOnce({})
    await wrapper.get('#team-deposit-form').trigger('submit')
    await flushPromises()
    expect(mocks.depositToTeam).toHaveBeenLastCalledWith(7, expect.objectContaining({
      ref_id: first.ref_id, amount: 40, password: undefined,
    }))
    expect(mocks.refreshUser).toHaveBeenCalledOnce()
    expect(wrapper.find('#team-deposit-form').exists()).toBe(false)
    await router.push('/teams')
    expect(router.currentRoute.value.path).toBe('/teams')
  })
})

describe('one-time team key receipt', () => {
  it('keeps the workspace mounted until the key arrives, then releases navigation', async () => {
    const { wrapper, router, claim } = await openWorkspace()
    let finish!: (key: { id: number; key: string }) => void
    mocks.claimKey.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    expect(unloadPrevented()).toBe(false)
    const pending = claim()
    expect(unloadPrevented()).toBe(true)
    await router.push('/teams')
    await router.push('/teams/8?tab=requests')
    expect(router.currentRoute.value.path).toBe('/teams/7')
    expect(mocks.showWarning).toHaveBeenCalledWith('teams.access.claimInProgress')
    const switcher = wrapper.getComponent('[data-testid="workspace-team-switcher"]')
    expect(switcher.props('disabled')).toBe(true)
    switcher.vm.$emit('update:modelValue', 8)
    expect(mocks.setActiveTeamId).not.toHaveBeenCalledWith(8)
    await expect(claim()).rejects.toThrow('teams.access.claimInProgress')
    expect(mocks.claimKey).toHaveBeenCalledTimes(1)

    finish({ id: 34, key: 'one-time-fixture' })
    await pending
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('one-time-fixture')
    expect(unloadPrevented()).toBe(false)
    expect(switcher.props('disabled')).toBe(false)
    await router.push('/teams')
    expect(router.currentRoute.value.path).toBe('/teams')
    expect(wrapper.find('output').exists()).toBe(false)
  })

  it('does not trap the member after a failed claim or a missing credential', async () => {
    const { router, claim } = await openWorkspace()
    mocks.claimKey.mockRejectedValueOnce(new Error('rejected')).mockResolvedValueOnce({})
    await expect(claim()).rejects.toThrow('rejected')
    expect(unloadPrevented()).toBe(false)
    await expect(claim()).rejects.toThrow('teams.access.noCredential')
    expect(unloadPrevented()).toBe(false)
    await router.push('/teams/8?tab=requests')
    expect(router.currentRoute.value.path).toBe('/teams/8')
  })
})

describe('workspace navigation and loading', () => {
  it('keeps the compact picker in sync with permitted deep links and actionable member tasks', async () => {
    mocks.access.mockResolvedValue({ items: [], total: 1, pending_review: 3, ready_to_claim: 1, my_pending: 2 })
    const { wrapper, router } = await mountWorkspace('usage&source=report#focus')
    const picker = wrapper.get<HTMLSelectElement>('[data-testid=workspace-view-picker]')
    expect(picker.attributes('aria-label')).toBe('teams.workspace.tabsLabel')
    expect(picker.element.value).toBe('usage')
    expect(picker.find('option[value=billing]').exists()).toBe(false)
    expect(picker.find('option[value=activity]').exists()).toBe(false)
    expect(picker.get('option[value=requests]').text()).toBe('teams.overview.myTab (1)')
    await wrapper.get('[data-testid=workspace-tasks]').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(picker.element)
    expect(picker.attributes('aria-controls')).toBe('team-workspace-panel-requests')
    expect(picker.element.value).toBe('requests')
    await picker.setValue('keys')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'keys', source: 'report' })
    expect(router.currentRoute.value.hash).toBe('#focus')
    expect(wrapper.get('#team-workspace-tab-keys').attributes('aria-selected')).toBe('true')
  })

  it('opens sent invitations from the overview and keeps member, wallet and settings work separate', async () => {
    mocks.role = 'owner'
    mocks.attention.mockResolvedValueOnce({ pending_invitations: 2, near_limit: [] })
    mocks.invites.mockResolvedValue({ items: [], total: 2 })
    const { wrapper, router } = await mountWorkspace('overview')
    expect(mocks.ledger).not.toHaveBeenCalled()
    expect(mocks.members).not.toHaveBeenCalled()
    const click = async (selector: string) => {
      await wrapper.get(selector).trigger('click')
      await flushPromises()
    }
    await click('[data-testid=todo-invites]')
    expect(router.currentRoute.value.query.tab).toBe('members')
    expect(wrapper.get<HTMLDetailsElement>('[data-testid=team-invitations-panel]').element.open).toBe(true)
    expect(mocks.invites).toHaveBeenCalledOnce()
    await click('#team-workspace-tab-overview')
    await click('[data-testid=overview-ledger]')
    expect(mocks.ledger).toHaveBeenCalledOnce()
    expect(wrapper.get('[data-testid=team-panel-settings]').isVisible()).toBe(false)
    await click('#team-workspace-tab-settings')
    expect(wrapper.find('[data-testid=team-panel-billing]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=team-panel-settings]').isVisible()).toBe(true)
  })

  it('shows a claim instead of a competing request and respects explicit empty action lists', async () => {
    mocks.access.mockResolvedValue({ items: [], total: 1, ready_to_claim: 1, pending_review: 0, my_pending: 0 })
    mocks.detail.mockResolvedValueOnce({ ...detail(7), my_quota_limit: 50, allowed_actions: [] })
    const { wrapper, router } = await mountWorkspace('overview')
    expect(wrapper.get('[data-testid=overview-requests]').text()).not.toContain('teams.access.quota')
    expect(wrapper.find('[data-testid=overview-key]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=create-invite-btn]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=overview-ledger]').exists()).toBe(false)
    await wrapper.get('[data-testid=todo-claim]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('requests')
  })

  it('opens the invite editor from overview and never carries an admin role or email into a shared link', async () => {
    mocks.role = 'owner'
    mocks.createInvite.mockResolvedValueOnce({ token: 'share' })
    const { wrapper, router } = await mountWorkspace('overview')
    await wrapper.get('[data-testid=create-invite-btn]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('members')
    await wrapper.get('[data-testid=invite-email-input]').setValue('person@test.invalid')
    await wrapper.get('#create-team-invite-form select').setValue('admin')
    await wrapper.get('[data-testid=invite-type-link]').trigger('click')
    const form = wrapper.get('#create-team-invite-form')
    expect(form.text()).toContain('teams.invitations.linkHint')
    await form.trigger('submit')
    await flushPromises()
    expect(mocks.createInvite).toHaveBeenCalledWith(7, expect.objectContaining({
      invite_type: 'link', role: 'member', send_email: false, invitee_email: undefined, max_uses: 5,
    }))
    expect(wrapper.get('[data-testid=created-invite-token-panel]').text()).toContain('teams.invitations.createdOnceHint')
  })

  it('opens a permitted deep link once, preserves unrelated query and hash, and clears usage drill-down on history changes', async () => {
    mocks.role = 'owner'
    mocks.keys.mockResolvedValue({ items: [{ id: 71, name: 'Night', allowed_actions: [] }], total: 1 })
    const { wrapper, router } = await mountWorkspace('keys&source=report#focus')
    expect(mocks.keys).toHaveBeenCalledOnce()
    expect(mocks.members).toHaveBeenCalledOnce()
    expect(mocks.invites).not.toHaveBeenCalled()
    expect(mocks.usage).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="edit-team-key-71"]').exists()).toBe(false)
    await wrapper.get('#team-workspace-tab-keys').trigger('click')
    expect(mocks.keys).toHaveBeenCalledOnce()
    await wrapper.get('#team-workspace-panel-keys .theme-action-link').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'usage', source: 'report' })
    expect(router.currentRoute.value.hash).toBe('#focus')
    expect(wrapper.getComponent({ name: 'TeamUsagePanel' }).props('initialKey')).toBe(71)
    await router.push('/teams/7?tab=members')
    await flushPromises()
    expect(mocks.invites).toHaveBeenCalledOnce()
    await router.push('/teams/7?tab=usage')
    await flushPromises()
    expect(wrapper.getComponent({ name: 'TeamUsagePanel' }).props('initialKey')).toBeNull()
  })

  it('opens a member key request from the active shortcut with only their authorized groups', async () => {
    mocks.detail.mockResolvedValueOnce({ ...detail(7), my_allowed_group_ids: [2, 3], allowed_actions: ['request_key'] })
    mocks.groups.mockResolvedValue([{ id: 1, status: 'active' }, { id: 2, status: 'active' }, { id: 3, status: 'active', subscription_type: 'subscription' }])
    const { wrapper, router } = await mountWorkspace('keys')
    expect(mocks.members).not.toHaveBeenCalled()
    expect(mocks.access).toHaveBeenCalledWith(7, 1, 1)
    await wrapper.get('button.btn-primary').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('requests')
    expect(mocks.access).toHaveBeenLastCalledWith(7, 1, 10)
    expect(wrapper.get<HTMLSelectElement>('[data-testid=request-group]').element.value).toBe('2')
    expect(wrapper.findAll('[data-testid=request-group] option')).toHaveLength(2)
  })

  async function pendingKeySearch() {
    vi.useFakeTimers()
    mocks.keys.mockResolvedValue({ items: [], total: 60 })
    const { wrapper } = await mountWorkspace('keys')
    const panel = wrapper.get('#team-workspace-panel-keys')
    const input = panel.get<HTMLInputElement>('[placeholder="teams.keys.searchPlaceholder"]')
    await input.setValue('Daily')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    await input.setValue('Nightly')
    return { wrapper, panel, input }
  }

  it('pages and resizes team keys with the previous search until the new one settles', async () => {
    const { wrapper, panel, input } = await pendingKeySearch()
    wrapper.getComponent({ name: 'Pagination' }).vm.$emit('update:pageSize', 50)
    await flushPromises()
    expect(mocks.keys).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 1, page_size: 50, search: 'Daily' }))
    await panel.get('[aria-label="pagination.next"]').trigger('click')
    await flushPromises()
    expect(mocks.keys).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 2, page_size: 50, search: 'Daily' }))
    expect(input.element.value).toBe('Nightly')

    await vi.advanceTimersByTimeAsync(300)
    expect(mocks.keys).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 1, page_size: 50, search: 'Nightly' }))
  })

  it('stays on the unfiltered key page after clearing a pending search', async () => {
    const { panel } = await pendingKeySearch()
    await panel.findAll('button').find(button => button.text() === 'teams.usage.clear')!.trigger('click')
    await flushPromises()
    await panel.get('[aria-label="pagination.next"]').trigger('click')
    await vi.advanceTimersByTimeAsync(300)
    expect(mocks.keys).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 2, search: undefined }))
  })

  it('retries only the failed key list and resets the page when a filter changes', async () => {
    mocks.keys.mockRejectedValueOnce(new Error('keys offline')).mockResolvedValue({ items: [], total: 60 })
    const { wrapper } = await mountWorkspace('keys')
    const panel = wrapper.get('#team-workspace-panel-keys')
    expect(panel.get('[role=alert]').text()).toContain('keys offline')
    await panel.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(panel.find('[role=alert]').exists()).toBe(false)
    wrapper.getComponent({ name: 'Pagination' }).vm.$emit('update:page', 3)
    await flushPromises()
    expect(mocks.keys).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 3 }))
    await panel.get('select').setValue('expired')
    await flushPromises()
    expect(mocks.keys).toHaveBeenLastCalledWith(7, expect.objectContaining({ page: 1, status: 'expired' }))
    expect(mocks.keys).toHaveBeenCalledTimes(4)
    expect(mocks.detail).toHaveBeenCalledOnce()
  })

  it('ignores an old detail response before writing to either the cache or the active team', async () => {
    const { wrapper } = await mountWorkspace('requests')
    let resolve!: (team: ReturnType<typeof detail>) => void
    mocks.detail.mockReturnValueOnce(new Promise(done => { resolve = done }))
      .mockResolvedValueOnce({ ...detail(7), name: 'Latest' })
    await wrapper.get('[data-testid="workspace-refresh-btn"]').trigger('click')
    wrapper.getComponent(TeamRequestsPanel).vm.$emit('changed')
    await flushPromises()
    resolve({ ...detail(7), name: 'Old' })
    await flushPromises()
    expect(wrapper.get('main').attributes('title')).toBe('Latest')
    expect(getViewCache('user:teams:detail:7')).toMatchObject({ name: 'Latest' })
    expect(mocks.setActiveTeamId).toHaveBeenCalledTimes(2)
  })

  it('does not request a forbidden ledger and falls back on status changes', async () => {
    mocks.role = 'owner'
    mocks.detail.mockResolvedValueOnce({ ...detail(7), allowed_actions: [] })
    const { wrapper, router } = await mountWorkspace('billing')
    expect(wrapper.get('#team-workspace-tab-overview').attributes('aria-selected')).toBe('true')
    expect(wrapper.find('#team-workspace-tab-activity').exists()).toBe(false)
    expect(mocks.ledger).not.toHaveBeenCalled()
    await router.push('/teams/7?tab=keys')
    await flushPromises()
    expect(wrapper.find('[data-testid="create-team-key-btn"]').exists()).toBe(false)
    mocks.detail.mockResolvedValueOnce({ ...detail(7), status: 'disabled' })
    await wrapper.get('[data-testid="workspace-refresh-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('#team-workspace-tab-overview').attributes('aria-selected')).toBe('true')
    expect(wrapper.find('#team-workspace-tab-keys').exists()).toBe(false)
    expect(wrapper.findComponent(TeamRequestsPanel).exists()).toBe(false)
    const picker = wrapper.get<HTMLSelectElement>('[data-testid=workspace-view-picker]')
    expect(picker.element.value).toBe('overview')
    expect(picker.find('option[value=requests], option[value=keys]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=workspace-tasks]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-disabled-alert"]').exists()).toBe(true)
  })

  it('rejects a malformed route id without loading a different team', async () => {
    const { wrapper } = await mountWorkspace('keys', '7other')
    expect(wrapper.get('[data-testid="team-workspace-error"]').text()).toContain('teams.workspace.invalidId')
    expect(mocks.detail).not.toHaveBeenCalled()
    expect(mocks.keys).not.toHaveBeenCalled()
  })

  it('keeps a cached team on a transient failure, then clears its data if access was revoked', async () => {
    mocks.role = 'owner'
    setViewCache('user:teams:detail:7', detail(7))
    mocks.detail.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce({ status: 403 })
    const { wrapper } = await mountWorkspace('billing')
    expect(wrapper.get('[data-testid="team-workspace-error"]').text()).toContain('offline')
    expect(wrapper.find('[data-testid="team-panel-billing"]').exists()).toBe(true)
    await wrapper.get('[data-testid="team-workspace-error"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="team-panel-billing"]').exists()).toBe(false)
    expect(getViewCache('user:teams:detail:7')).toBeUndefined()
  })

  it('keeps another member’s email out of both the roster and its search results', async () => {
    mocks.members.mockResolvedValue(Array.from({ length: 6 }, (_, i) => ({ id: i, user_id: 17 + i, role: 'member', username: `User ${i}`, email: `private${i}@test.invalid` })))
    const { wrapper } = await mountWorkspace('members')
    expect(mocks.invites).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('private0@test.invalid')
    expect(wrapper.text()).not.toContain('private1@test.invalid')
    await wrapper.get('[data-testid="member-search"]').setValue('private1')
    expect(wrapper.text()).not.toContain('User 1')
    await wrapper.get('[data-testid="member-search"]').setValue('#18')
    expect(wrapper.text()).toContain('User 1')
    expect(wrapper.find('[data-testid="edit-member-18"]').exists()).toBe(false)
  })
})

describe('workspace settings', () => {
  it('keeps only edited fields on refresh, guards team selection and saves a minimal patch', async () => {
    mocks.role = 'owner'
    const { wrapper, router } = await mountWorkspace('settings')
    const name = () => wrapper.get<HTMLInputElement>('input[name=name]')
    await name().setValue('Draft')
    await wrapper.get('input[name=daily_limit_usd]').setValue('')
    mocks.detail.mockResolvedValueOnce({ ...detail(7), name: 'Server', description: 'remote change' })
    await wrapper.get('[data-testid="workspace-refresh-btn"]').trigger('click')
    await flushPromises()
    expect(name().element.value).toBe('Draft')
    expect(wrapper.get<HTMLTextAreaElement>('textarea[name=description]').element.value).toBe('remote change')
    await router.push('/teams/7?tab=keys')
    wrapper.getComponent('[data-testid="workspace-team-switcher"]').vm.$emit('update:modelValue', 8)
    await flushPromises()
    const prompt = wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(dialog => dialog.props('show'))!
    expect(prompt.props('title')).toBe('teams.settings.discardTitle')
    prompt.vm.$emit('cancel')
    await flushPromises()
    expect(mocks.setActiveTeamId).not.toHaveBeenCalledWith(8)
    expect(router.currentRoute.value.path).toBe('/teams/7')
    await router.push('/teams/7?tab=settings')
    await wrapper.get('#team-settings-form').trigger('submit')
    await flushPromises()
    expect(mocks.update).toHaveBeenCalledWith(7, { name: 'Draft', clear_daily_limit: true })
    await router.push('/teams/8?tab=settings')
    await flushPromises()
    expect(name().element.value).toBe('Team 8')
  })

  it('requires confirmation to pause and prevents a platform lock from being lifted', async () => {
    mocks.role = 'owner'
    const { wrapper } = await mountWorkspace('settings')
    await wrapper.get('select[name=status]').setValue('disabled')
    await wrapper.get('#team-settings-form').trigger('submit')
    expect(mocks.update).not.toHaveBeenCalled()
    const pause = wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(dialog => dialog.props('show'))!
    expect(pause.props('title')).toBe('teams.settings.pauseTitle')
    mocks.detail.mockResolvedValueOnce({ ...detail(7), status: 'disabled', paused_by_owner: false })
    pause.vm.$emit('confirm')
    await flushPromises()
    expect(mocks.update).toHaveBeenCalledWith(7, { status: 'disabled' })
    expect(wrapper.get('select[name=status]').attributes('disabled')).toBeDefined()
  })
})

describe('team mutations', () => {
  it('allows only an explicit confirmed IP clear and ignores the unchanged key fields', async () => {
    mocks.role = 'owner'
    mocks.keys.mockResolvedValue({ total: 1, items: [{ id: 81, name: 'Local', status: 'active', group_id: 10, ip_whitelist: ['127.0.0.1'], allowed_actions: ['edit'] }] })
    const { wrapper } = await mountWorkspace('keys')
    await wrapper.get('[data-testid="edit-team-key-81"]').trigger('click')
    await wrapper.get('#team-api-key-form textarea').setValue('')
    await wrapper.get('#team-api-key-form').trigger('submit')
    expect(mocks.updateKey).not.toHaveBeenCalled()
    await wrapper.get('#team-api-key-form input[type=checkbox]').setValue(true)
    await wrapper.get('#team-api-key-form').trigger('submit')
    await flushPromises()
    expect(mocks.updateKey).toHaveBeenCalledWith(7, 81, { ip_whitelist: [] })
  })

  it('preserves delayed key and invitation receipts in order across team switches, even after a return visit', async () => {
    mocks.role = 'owner'
    mocks.groups.mockResolvedValue([{ id: 10, status: 'active' }])
    let finishKey!: (result: object) => void
    let finishInvite!: (result: object) => void
    mocks.createKey.mockReturnValueOnce(new Promise(resolve => { finishKey = resolve }))
    mocks.createInvite.mockReturnValueOnce(new Promise(resolve => { finishInvite = resolve }))
    const { wrapper, router } = await mountWorkspace('keys')
    await wrapper.get('[data-testid="create-team-key-btn"]').trigger('click')
    await wrapper.get('[data-testid="team-key-name-input"]').setValue('Daily')
    await wrapper.get('#team-api-key-form input[type=password]').setValue('fixture')
    await wrapper.get('#team-api-key-form').trigger('submit')
    expect(mocks.createKey).toHaveBeenCalledWith(7, expect.objectContaining({ name: 'Daily', group_id: 10 }))
    await router.push('/teams/8?tab=members')
    await flushPromises()
    await wrapper.get('[data-testid="create-invite-btn"]').trigger('click')
    await wrapper.get('[data-testid="invite-email-input"]').setValue('test@example.test')
    await wrapper.get('#create-team-invite-form').trigger('submit')
    expect(mocks.createInvite).toHaveBeenCalledWith(8, expect.objectContaining({ invitee_email: 'test@example.test' }))
    await router.push('/teams/7?tab=keys')
    await flushPromises()
    finishKey({ id: 52, key: 'one-time-key' })
    finishInvite({ token: 'share/?' })
    await flushPromises()
    expect(wrapper.get('[data-testid="detached-secret-receipt-value"]').text()).toBe('one-time-key')
    expect(wrapper.get('[data-testid="detached-secret-receipt-team"]').text()).toContain('Team 7')
    expect(wrapper.find('output').exists()).toBe(false)
    await wrapper.get('[data-testid="detached-secret-receipt-done"]').trigger('click')
    expect(wrapper.get('[data-testid="detached-invite-receipt-team"]').text()).toContain('Team 8')
    expect(wrapper.get('[data-testid="detached-invite-receipt-url"]').text()).toContain('/teams/invite/share%2F%3F')
    await wrapper.get('[data-testid="detached-invite-receipt-done"]').trigger('click')
    expect(wrapper.text()).not.toContain('one-time-key')
    expect(wrapper.text()).not.toContain('share/?')
  })

  it('checks the withdrawable cap, resets credentials after a failure and reuses the same reference only for a retry', async () => {
    mocks.role = 'owner'
    mocks.wallet.mockResolvedValue({ balance: 50, owner_cap: 40, withdrawable: 40, frozen_balance: 0 })
    mocks.withdraw.mockRejectedValueOnce(new Error('retry')).mockResolvedValue({})
    const { wrapper } = await mountWorkspace('billing')
    const open = async () => {
      await wrapper.get('[data-testid="open-withdraw-btn"]').trigger('click')
      await flushPromises()
    }
    const submit = () => wrapper.get('#team-withdraw-form').trigger('submit')
    const amount = () => wrapper.get('[data-testid="withdraw-amount-input"]')
    await open()
    await amount().setValue('41')
    await submit()
    expect(mocks.withdraw).not.toHaveBeenCalled()
    await amount().setValue('40')
    await wrapper.get('#team-withdraw-form input[type=password]').setValue('fixture')
    await submit()
    await flushPromises()
    const first = mocks.withdraw.mock.calls[0][1]
    expect(first.password).toBe('fixture')
    await submit()
    await flushPromises()
    expect(mocks.withdraw).toHaveBeenLastCalledWith(7, expect.objectContaining({ ref_id: first.ref_id, password: undefined }))
    await open()
    await amount().setValue('2')
    await submit()
    await flushPromises()
    expect(mocks.withdraw.mock.calls[2][1].ref_id).not.toBe(first.ref_id)
  })
})
