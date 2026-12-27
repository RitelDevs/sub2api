import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import CollaborationView from '../CollaborationView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
const app = vi.hoisted(() => ({ fetchPublicSettings: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: api }))
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => ({ user: { id: 42 } }) }))
vi.mock('@/utils/accountConfig', () => ({ centralAccountEnabled: false }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot name="actions"/><slot/></main>' } }))
vi.mock('@/components/auth/TotpStepUpDialog.vue', () => ({ default: {
  props: ['controller'], template: '<button v-if="controller.visible.value" class="verify" @click="controller.onVerified()" />',
} }))
enableAutoUnmount(afterEach)
const settings = {
  commission_freeze_days: 10, commission_platform_percent: 3, subsites_enabled: false, subsite_opening_fee: 15.25, subsite_platform_prefix_min_length: 4,
  subsite_platform_domain_suffixes: ['one.example', 'two.example'], subsite_platform_reserved_prefixes: ['admin', 'www'],
}
const site = { id: 1, owner_user_id: 2, site_name: 'shop', status: 'pending', opening_fee_status: 'charged', opening_fee_amount: 15.25 }
const teamURL = '/admin/collaboration/settings'
const settingsURL = '/admin/subsites/settings'
const groupURL = '/admin/subsites/1/groups'
const walletURL = '/admin/subsites/commissions'
beforeEach(() => {
  vi.resetAllMocks()
  api.get.mockImplementation(async path => {
    if (path === teamURL) return { data: { teams_enabled: true, server_only: true } }
    if (path === walletURL) return { data: { frozen: '2', available: '12', lifetime: '14', debt: '0', entries: [], more: false } }
    if (path === '/admin/groups/all') return { data: [{ id: 8, name: 'Original' }, { id: 101, name: 'Later' }] }
    if (path === groupURL) return { data: [{ group_id: 8, group_name: 'Original', display_name: 'Local' }] }
    if (path === settingsURL) return { data: { ...settings, server_only: true } }
    if (path === '/admin/subsites') return { data: [site, { ...site, id: 2, status: 'closed', opening_fee_status: 'refunded' },
      { ...site, id: 3, site_name: 'Active', status: 'active', owner_user_id: 47, rebate_mode: 'resale' }] }
    throw new Error(`Unexpected GET ${path}`)
  })
})
async function mountPage(wallet = false) {
  const page = mount(CollaborationView, { global: { plugins: [createPinia()], stubs: {
    BaseDialog: { props: ['show'], template: '<div v-if="show"><slot/><slot name="footer"/></div>' },
    Teleport: true, CommissionPanel: !wallet,
  } } })
  await flushPromises()
  return page
}

it('loads the opening policy and saves separate team and normalized subsite settings through step-up', async () => {
  const page = await mountPage()
  const form = page.get('#collaboration-settings')
  expect(page.getComponent(NewFeatureBadge).props()).toMatchObject({ noticeId: NEW_FEATURE_NOTICES.substationCenter, userId: 42 })
  await form.get('summary').trigger('click')
  const [suffixes, reserved] = form.findAll<HTMLTextAreaElement>('textarea')
  expect(suffixes.element.value).toBe('one.example\ntwo.example')
  expect(reserved.element.value).toBe('admin\nwww')
  await form.findAll('[role=switch]')[1].trigger('click')
  await form.get('input[min="0"]').setValue(0)
  await form.get('input[min="1"]').setValue(6)
  await suffixes.setValue(' first.example  \n\n second.example ')
  await reserved.setValue('  ADMIN \n \n APi ')
  api.put.mockRejectedValueOnce({ reason: 'STEP_UP_REQUIRED' })
  await form.trigger('submit')
  await flushPromises()
  expect(app.fetchPublicSettings).not.toHaveBeenCalled()
  await page.get('button.verify').trigger('click')
  await flushPromises()
  expect(api.put).toHaveBeenCalledTimes(3)
  expect(api.put.mock.calls.slice(0, 2)).toEqual([[teamURL, { teams_enabled: true }], [teamURL, { teams_enabled: true }]])
  expect(api.put).toHaveBeenLastCalledWith(settingsURL, {
    commission_freeze_days: 10, commission_platform_percent: 3, subsites_enabled: true, subsite_opening_fee: 0, subsite_platform_prefix_min_length: 6,
    subsite_platform_domain_suffixes: ['first.example', 'second.example'], subsite_platform_reserved_prefixes: ['admin', 'api'],
  })
  expect(app.fetchPublicSettings).toHaveBeenCalledWith(true)
})

it('keeps unsaved policy changes across approvals and failed saves and allows clearing the reserved list', async () => {
  const page = await mountPage()
  expect(page.text()).toContain('companySites.feeStatus.charged $15.25')
  expect(page.text()).toContain('companySites.feeStatus.refunded')
  const form = page.get('#collaboration-settings')
  await form.get('summary').trigger('click')
  await form.findAll('textarea')[1].setValue('')
  await page.get('li .btn-tonal').trigger('click')
  await flushPromises()
  expect(api.put).toHaveBeenCalledWith('/admin/subsites/1/status', { status: 'active' })
  api.put.mockRejectedValueOnce(new Error('offline'))
  await form.trigger('submit')
  await flushPromises()
  expect(page.get('[role=alert]').text()).toContain('offline')
  await form.trigger('submit')
  await flushPromises()
  expect(api.put).toHaveBeenLastCalledWith(settingsURL, { ...settings, subsite_platform_reserved_prefixes: [] })
  expect(app.fetchPublicSettings).toHaveBeenCalledOnce()
})

it('blocks incomplete policy writes and retries a failed settings read', async () => {
  api.get.mockRejectedValueOnce(new Error('Unavailable'))
  const page = await mountPage()
  expect(page.get('[role=alert]').text()).toContain('Unavailable')
  expect(page.find('form').exists()).toBe(false)
  api.get.mockResolvedValueOnce({ data: { teams_enabled: true } }).mockResolvedValueOnce({ data: { subsites_enabled: false } })
  await page.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(page.find('form').exists()).toBe(false)
  await page.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(page.get<HTMLInputElement>('[name=commission_freeze_days]').element.value).toBe('10')
  expect(page.get<HTMLInputElement>('[name=commission_platform_percent]').element.value).toBe('3')
  expect(api.put).not.toHaveBeenCalled()
})

it('retains zero and fractional commission values and retries only the failed write', async () => {
  const page = await mountPage()
  const form = page.get('#collaboration-settings')
  await form.get('summary').trigger('click')
  await form.findAll('[role=switch]')[0].trigger('click')
  await form.get('[name=commission_freeze_days]').setValue('0')
  await form.get('[name=commission_platform_percent]').setValue('0.123456')
  api.put.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Save failed'))
  await form.trigger('submit')
  await flushPromises()
  expect(page.get('[role=alert]').text()).toContain('Save failed')
  expect(app.fetchPublicSettings).not.toHaveBeenCalled()
  expect(app.showSuccess).not.toHaveBeenCalled()
  await form.trigger('submit')
  await flushPromises()
  const policy = { ...settings, commission_freeze_days: 0, commission_platform_percent: 0.123456 }
  expect(api.put.mock.calls).toEqual([[teamURL, { teams_enabled: false }], [settingsURL, policy], [settingsURL, policy]])
  expect(app.fetchPublicSettings.mock.calls).toEqual([[true]])
})

it.each([0, 1])('uses the complete catalog and sends only new group IDs (added %i)', async added => {
  const page = await mountPage()
  expect(api.get).not.toHaveBeenCalledWith('/admin/groups/all', expect.anything())
  await page.get('li .btn-secondary').trigger('click')
  await flushPromises()
  const form = page.get('#subsite-admin-form')
  expect(form.find('input[type=number]').exists()).toBe(false)
  expect(form.text()).toContain('Local')
  await form.get('.select-trigger').trigger('click')
  const options = form.findAll('[role=option]')
  expect(options.map(row => row.text())).toEqual(['Original', 'Later'])
  expect(options[0].attributes('aria-disabled')).toBe('true')
  await options[0].trigger('click')
  await form.trigger('submit')
  expect(api.put).not.toHaveBeenCalled()
  await options[1].trigger('click')
  api.put.mockResolvedValueOnce({ data: { added } })
  await form.trigger('submit')
  await flushPromises()
  expect(api.put.mock.calls).toEqual([[groupURL, { group_ids: [101] }]])
  expect(api.get.mock.calls.filter(([path]) => path === groupURL)).toHaveLength(2)
  if (added) expect(app.showSuccess).toHaveBeenCalledWith('common.saved')
  else {
    expect(page.get('[role=alert]').text()).toContain('companySites.groupNotAdded')
    expect(app.showSuccess).not.toHaveBeenCalled()
  }
})

it('mounts the admin wallet, scopes adjustments to a site and replays the same operation after verification', async () => {
  const page = await mountPage(true)
  const wallet = page.get('[data-testid=commission-wallet]')
  const query = { source: '', frozen: false, page: 1, start: undefined, end: undefined }
  expect(api.get).toHaveBeenCalledWith(walletURL, { params: { ...query, subsite_id: 0 } })
  expect(wallet.find('[name=amount]').exists()).toBe(false)
  await wallet.get('[name=subsite_id]').setValue('1')
  await flushPromises()
  expect(api.get).toHaveBeenLastCalledWith(walletURL, { params: { ...query, subsite_id: 1 } })
  expect(wallet.text()).toContain('$12')
  await wallet.get('[name=amount]').setValue('-1.25')
  await wallet.get('[name=reason]').setValue(' correction ')
  api.post.mockRejectedValueOnce({ reason: 'STEP_UP_REQUIRED' }).mockResolvedValueOnce({ data: { code: '' } })
  await wallet.findAll('form')[1].trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledTimes(1)
  await wallet.get('.verify').trigger('click')
  await flushPromises()
  const call = ['/admin/subsites/1/commissions', { source: 'admin_adjust', amount: '-1.25', reason: 'correction', operation_id: expect.any(String) }]
  expect(api.post.mock.calls).toEqual([call, call])
  expect(api.post.mock.calls[1][1].operation_id).toBe(api.post.mock.calls[0][1].operation_id)
  expect(wallet.get('output').text()).toBe('companySites.wallet.done')
})

it('configures self-operated routing and confirms a reversal against the selected owner and settlement', async () => {
  const page = await mountPage(true)
  const wallet = page.get('[data-testid=commission-wallet]')
  api.get.mockResolvedValueOnce({ data: {
    frozen: '2', available: '12', lifetime: '14', debt: '0', more: false,
    entries: [{ id: 51, subsite_id: 3, settlement_id: 65, source: 'usage', amount: '2', request_id: 'request-51', created_at: '2026-12-01T11:00:00Z' }],
  } })
  await wallet.get('[name=subsite_id]').setValue('3')
  await flushPromises()
  await wallet.get('[name=rebate_mode]').setValue('self')
  await wallet.get('[name=account_id]').setValue('123')
  await wallet.findAll('form')[2].trigger('submit')
  await flushPromises()
  expect(api.put.mock.calls).toEqual([['/admin/subsites/3/upstream', { rebate_mode: 'self', account_id: 123 }]])
  expect(wallet.text()).toContain('request-51')
  await wallet.get('[placeholder="companySites.wallet.refundID"]').setValue('refund-001')
  await wallet.findAll('form')[3].trigger('submit')
  expect(api.post).not.toHaveBeenCalled()
  expect(wallet.text()).toContain('companySites.wallet.confirmRefund')
  await wallet.get('.btn-danger').trigger('click')
  await flushPromises()
  expect(api.post.mock.calls).toEqual([['/admin/affiliates/agents/47/ledger/65/reversals', { operation_id: 'refund-001' }]])
})
