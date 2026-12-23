import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import SecurityAuditNav from '../SecurityAuditNav.vue'
import IPAuditView from '@/features/ip-audit/IPAuditView.vue'

const settings = reactive<{ risk_control_enabled?: boolean }>({})
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: settings }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/features/ip-risk/IPRiskSettings.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/features/ip-audit/IPAuditPanel.vue', () => ({ default: { template: '<div />' } }))
const paths = ['/admin/risk-control', '/admin/prompt-audit', '/admin/safety-prompt-audit', '/admin/ip-audit']

function routerFixture() {
  return createRouter({ history: createMemoryHistory(), routes: paths.map(path => ({ path, component: { template: '<div />' } })) })
}

describe('security audit navigation', () => {
  beforeEach(() => { settings.risk_control_enabled = true })

  it('keeps IP audit available while the risk flag loads and follows later changes in order', async () => {
    delete settings.risk_control_enabled
    const router = routerFixture()
    await router.push('/admin/ip-audit')
    const wrapper = mount(SecurityAuditNav, { props: { active: '/admin/ip-audit' }, global: { plugins: [router] } })
    const links = () => wrapper.findAll('a').map(link => [link.attributes('href'), link.text()])
    expect(wrapper.get('nav').attributes('aria-label')).toBe('nav.securityAudit')
    expect(links()).toEqual([['/admin/ip-audit', 'ipAudit.title']])
    settings.risk_control_enabled = true
    await nextTick()
    expect(links()).toEqual([
      ['/admin/risk-control', 'nav.contentModeration'],
      ['/admin/prompt-audit', 'nav.promptAudit'],
      ['/admin/safety-prompt-audit', 'admin.safetyPromptAudit.nav'],
      ['/admin/ip-audit', 'ipAudit.title'],
    ])
    settings.risk_control_enabled = false
    await nextTick()
    expect(links()).toEqual([['/admin/ip-audit', 'ipAudit.title']])
    wrapper.unmount()
  })

  it('keeps exactly the current page highlighted across all four routes including query/hash deep links', async () => {
    const router = routerFixture()
    await router.push(paths[0]); await router.isReady()
    const wrapper = mount({ components: { SecurityAuditNav }, template: '<SecurityAuditNav :active="$route.path" />' }, { global: { plugins: [createPinia(), router] } })
    for (const path of paths) {
      await router.push(`${path}?tab=config#settings`); await flushPromises()
      expect(wrapper.findAll('a')).toHaveLength(4)
      const active = wrapper.findAll('[aria-current="page"]')
      expect(active).toHaveLength(1)
      expect(active[0].attributes('href')).toBe(path)
    }
    wrapper.unmount()
  })

  it('leaves section navigation to AppLayout and highlights only the active IP subtab', async () => {
    const router = routerFixture()
    await router.push('/admin/ip-audit?tab=config'); await router.isReady()
    const wrapper = mount(IPAuditView, { global: { plugins: [createPinia(), router], stubs: { AppLayout: { template: '<div><slot /></div>' }, IPRiskSettings: true, IPAuditPanel: true } } })
    expect(wrapper.findComponent(SecurityAuditNav).exists()).toBe(false)
    expect(wrapper.get('[data-testid=ip-tab-config]').attributes('aria-checked')).toBe('true')
    wrapper.unmount()
  })
})
