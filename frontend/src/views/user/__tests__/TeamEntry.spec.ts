import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { createPinia } from 'pinia'
import { clearViewCache } from '@/utils/viewCache'
import { useTeamsStore } from '@/stores/teams'
import TeamsView from '../TeamsView.vue'
import TeamInviteAcceptView from '../TeamInviteAcceptView.vue'

const { api, auth } = vi.hoisted(() => ({
  api: {
    createTeam: vi.fn(), listMyTeams: vi.fn(), listMyInvitations: vi.fn(), declineInvitation: vi.fn(),
    getInvitationPreview: vi.fn(), acceptInvitationByToken: vi.fn(), acceptInvitationById: vi.fn(),
  },
  auth: { isAuthenticated: true, user: { id: 15, email: 'person@example.test' } },
}))
vi.mock('@/api/teams', () => ({ teamsAPI: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', async original => ({
  ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }),
}))

const token = 'tinv_' + 'af'.repeat(24)
const url = `/teams/invite/${token}`
const preview = { team_name: 'Example', role: 'member', team_status: 'active', quota_limit: 15, quota_period: 'monthly', valid: true }
const invitation = { id: 12, team_id: 7, team_name: 'A', status: 'pending', role: 'member' }
enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  clearViewCache()
  auth.isAuthenticated = true
  api.listMyTeams.mockResolvedValue([])
  api.listMyInvitations.mockResolvedValue([])
  api.getInvitationPreview.mockResolvedValue(preview)
})

async function open(path = '/teams') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/teams', component: TeamsView },
    { path: '/teams/invite/:token', component: TeamInviteAcceptView },
    { path: '/teams/:id', component: { template: '<main />' } },
    { path: '/:fallback(.*)', component: { template: '<main />' } },
  ] })
  await router.push(path)
  const pinia = createPinia()
  const layout = { template: '<main><slot name="actions" /><slot /></main>' }
  const wrapper = mount(RouterView, { global: {
    plugins: [router, pinia],
    stubs: { AppLayout: layout, AuthLayout: layout, BaseDialog: { template: '<div><slot/><slot name="footer"/></div>' } },
  } })
  await flushPromises()
  const get = (id: string) => wrapper.get(`[data-testid="${id}"]`)
  return { wrapper, router, get, teams: useTeamsStore(pinia) }
}

describe('team entry', () => {
  it('keeps the draft on failure, sends explicit zero and omitted budgets separately, then enters the new team', async () => {
    api.createTeam.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 17 })
    const { router, get, teams } = await open()
    expect(get('teams-empty-state').text()).toContain('teams.join.withLink')
    await get('create-team-btn').trigger('click')
    await vi.dynamicImportSettled()
    await get('create-team-name-input').setValue('  Studio  ')
    await get('create-team-daily-limit-input').setValue('0')
    await get('create-team-allow-member-keys-switch').trigger('click')
    await get('create-team-form').trigger('submit')
    await flushPromises()
    expect((get('create-team-name-input').element as HTMLInputElement).value.trim()).toBe('Studio')
    await get('create-team-form').trigger('submit')
    await flushPromises()
    expect(api.createTeam).toHaveBeenLastCalledWith({ name: 'Studio', max_members: 20, max_api_keys: 50,
      allow_member_key_creation: false, daily_limit_usd: 0, monthly_limit_usd: undefined, description: undefined })
    expect(teams.activeTeamId).toBe(17)
    expect(router.currentRoute.value.path).toBe('/teams/17')
  })

  it('rejects unrelated or cross-site links, previews the local token alone, and joins once on confirmation', async () => {
    api.acceptInvitationByToken.mockResolvedValue({ team_id: 7 })
    const { router, get, wrapper } = await open()
    await get('join-team-btn').trigger('click')
    await vi.dynamicImportSettled()
    for (const value of ['https://other.test' + url, '/register?aff=abc', window.location.origin + url + '?ref=mail#test']) {
      await get('join-team-input').setValue(value)
      await get('join-team-form').trigger('submit')
      await flushPromises()
    }
    expect(api.getInvitationPreview).toHaveBeenCalledOnce()
    expect(api.getInvitationPreview).toHaveBeenCalledWith(token)
    expect(router.currentRoute.value.fullPath).toBe(url)
    expect(api.acceptInvitationByToken).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(auth.user.email)
    expect(wrapper.text()).toContain('$15.00')
    const button = get('accept-invite-btn')
    await Promise.all([button.trigger('click'), button.trigger('click')])
    await flushPromises()
    expect(api.acceptInvitationByToken).toHaveBeenCalledOnce()
    expect(api.listMyInvitations).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/teams/7')
  })

  it('accepts a standalone token for preview and opens an existing membership without accepting again', async () => {
    api.getInvitationPreview.mockResolvedValue({ ...preview, team_id: 9, already_member: true })
    const { router, get, wrapper } = await open()
    await get('join-team-btn').trigger('click')
    await vi.dynamicImportSettled()
    await get('join-team-input').setValue(token)
    await get('join-team-form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe(url)
    expect(wrapper.find('[data-testid=accept-invite-btn]').exists()).toBe(false)
    await get('invite-open-team-btn').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/teams/9')
    expect(api.acceptInvitationByToken).not.toHaveBeenCalled()
  })

  it('uses the invitation alone for guest sign-in and signup redirects', async () => {
    auth.isAuthenticated = false
    const { get, wrapper } = await open(url + '?ref=mail#test')
    expect(get('invite-signin-btn').attributes('href')).toBe(`/login?redirect=${encodeURIComponent(url)}`)
    expect(get('invite-register-btn').attributes('href')).toBe(`/register?redirect=${encodeURIComponent(url)}`)
    expect(wrapper.find('[data-testid=accept-invite-btn]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(auth.user.email)
  })

  it('keeps an invalid invitation blocked when an earlier valid preview arrives late', async () => {
    let finish!: (value: typeof preview) => void
    api.getInvitationPreview.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ ...preview, valid: false, invalid_reason: 'TEAM_INVITATION_WRONG_TARGET' })
    const { wrapper, router, get } = await open(url)
    await router.push('/teams/invite/second')
    finish(preview)
    await flushPromises()
    expect(get('invite-invalid-alert').text()).toContain('teams.invitePage.wrongAccount')
    expect(wrapper.find('[data-testid=accept-invite-btn]').exists()).toBe(false)
  })

  it('keeps a declined invitation out of the inbox if refreshing fails and still accepts the other one by ID', async () => {
    api.listMyInvitations.mockResolvedValueOnce([invitation, { ...invitation, id: 13 }]).mockRejectedValueOnce(new Error('offline'))
    api.acceptInvitationById.mockResolvedValue({ team_id: 7 })
    const { wrapper, get, router } = await open()
    await get('decline-invite-12').trigger('click')
    await flushPromises()
    expect(api.declineInvitation).toHaveBeenCalledWith(12)
    expect(wrapper.find('[data-testid=pending-invite-12]').exists()).toBe(false)
    await get('accept-invite-13').trigger('click')
    await flushPromises()
    expect(api.acceptInvitationById).toHaveBeenCalledWith(13)
    expect(router.currentRoute.value.path).toBe('/teams/7')
  })
})
