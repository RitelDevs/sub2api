import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import CollaborationView from '../CollaborationView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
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
  teams_enabled: true, subsites_enabled: false, subsite_opening_fee: 15.25, subsite_platform_prefix_min_length: 4,
  subsite_platform_domain_suffixes: ['one.example', 'two.example'], subsite_platform_reserved_prefixes: ['admin', 'www'],
}
const site = { id: 1, owner_user_id: 2, site_name: 'shop', status: 'pending', opening_fee_status: 'charged', opening_fee_amount: 15.25 }
const settingsURL = '/admin/collaboration/settings'
beforeEach(() => {
  vi.resetAllMocks()
  api.get.mockImplementation(async path => {
    if (path === settingsURL) return { data: { ...settings, server_only: true } }
    if (path === '/admin/subsites') return { data: [site, { ...site, id: 2, status: 'closed', opening_fee_status: 'refunded' }] }
    return { data: { items: [] } }
  })
})
async function mountPage() {
  const page = mount(CollaborationView, { global: { plugins: [createPinia()], stubs: { BaseDialog: true, Select: true } } })
  await flushPromises()
  return page
}

it('loads the opening policy and saves one normalized settings snapshot through step-up', async () => {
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
  expect(api.put).toHaveBeenCalledTimes(2)
  expect(api.put).toHaveBeenLastCalledWith(settingsURL, {
    teams_enabled: true, subsites_enabled: true, subsite_opening_fee: 0, subsite_platform_prefix_min_length: 6,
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
