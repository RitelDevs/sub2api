import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { defineComponent, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Panel from './SmartOpsSidebarSettings.vue'
import Badge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS, SMART_OPS_MENU_ITEMS } from '@/constants/smartOpsMenu'
import zh from '@/i18n/locales/zh'
import hk from '@/i18n/locales/zh-Hant-HK'
import en from '@/i18n/locales/en'
import { settingsLocation } from '@/utils/settingsSearch'
import fields from '@/utils/adminSettingsIndex'

vi.mock('@/stores', () => ({
  useAuthStore: () => ({ user: { id: 41 } }),
  useAppStore: () => ({ cachedPublicSettings: { pelican_showcase_enabled: true, teams_enabled: false } }),
}))
const settings = {
  catfk_enabled: true, affiliate_enabled: false, agent_reseller_enabled: true, support_ticket_enabled: false,
  channel_monitor_enabled: false, available_channels_enabled: true, payment_enabled: false, subscription_enabled: true,
  plugin_management_enabled: false, risk_control_enabled: false, request_capture_enabled: false,
}
const props = { modelValue: [], hidden: [], settings }
function setup(locale = 'zh') {
  return { stubs: { RouterLink: RouterLinkStub }, plugins: [createPinia(), createI18n({ legacy: false, locale, messages: { zh, en, 'zh-Hant-HK': hk } })] }
}
beforeEach(() => localStorage.clear())
describe('smart operations sidebar settings', () => {
  it('keeps user and admin selections independent of smart operations bulk actions', async () => {
    const Harness = defineComponent({
      components: { Panel },
      setup: () => ({ settings, menus: ref(['/connect']), hidden: ref([...DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS, '/admin/future-entry']) }),
      template: '<form><Panel v-model="hidden" v-model:hidden="menus" :settings="settings"/></form>',
    })
    const wrapper = mount(Harness, { global: setup() })
    const total = SMART_OPS_MENU_ITEMS.length
    const visible = SMART_OPS_MENU_ITEMS.filter(item => !wrapper.vm.hidden.includes(item.path)).length
    expect(wrapper.findAll('[role="switch"]')).toHaveLength(total + 10)
    expect(wrapper.findAll('details [role="switch"][aria-checked="true"]')).toHaveLength(visible)
    expect(wrapper.text()).toContain(`已选择 ${visible} / ${total} 个入口`)
    expect(wrapper.findAll('button').every(button => button.attributes('type') === 'button')).toBe(true)
    expect(wrapper.get('#smart-ops-sidebar-overview').attributes('aria-checked')).toBe('false')
    await wrapper.get('#smart-ops-sidebar-overview').trigger('click')
    expect(wrapper.vm.hidden).not.toContain('/admin/qqbot/overview')
    await wrapper.get('#smart-ops-sidebar-overview').trigger('click')
    expect(wrapper.vm.hidden).toContain('/admin/qqbot/overview')
    for (const former of ['channel-operations', 'account-ops']) {
      expect(wrapper.find(`#smart-ops-sidebar-${former}`).exists()).toBe(false)
    }
    for (const path of ['profit-operations', 'ai-ops']) {
      await wrapper.get(`#smart-ops-sidebar-${path}`).trigger('click')
      expect(wrapper.vm.hidden).toContain(`/admin/${path}`)
    }
    expect(wrapper.get('#smart-ops-sidebar-connect').attributes('aria-checked')).toBe('false')
    await wrapper.get('#smart-ops-sidebar-proxies').trigger('click')
    const channelConfig = wrapper.get('#smart-ops-sidebar-channel-config')
    expect(channelConfig.attributes('aria-label')).toBe(zh.channelConfig.title)
    expect(channelConfig.attributes('aria-checked')).toBe('true')
    await channelConfig.trigger('click')
    expect(wrapper.vm.hidden).toContain('/admin/channel-config')
    expect(channelConfig.attributes('aria-checked')).toBe('false')
    expect(wrapper.get('#smart-ops-sidebar-token-guard-v2').attributes('aria-checked')).toBe('true')
    await wrapper.findAll('button').find(button => button.text() === '全部隐藏')!.trigger('click')
    expect(SMART_OPS_MENU_ITEMS.every(item => wrapper.vm.hidden.includes(item.path))).toBe(true)
    await wrapper.findAll('button').find(button => button.text() === '全部显示')!.trigger('click')
    expect(wrapper.vm.hidden).toEqual(['/admin/future-entry'])
    expect(wrapper.findAll('details [role="switch"]').every(toggle => toggle.attributes('aria-checked') === 'true')).toBe(true)
    expect(wrapper.vm.menus).toEqual(['/connect', '/admin/proxies'])
    await wrapper.get('#smart-ops-sidebar-connect').trigger('click')
    expect(wrapper.vm.menus).toEqual(['/admin/proxies'])
  })
  it('links to real sections, reflects unsaved feature flags and opens separate admin pages in new tabs', async () => {
    const wrapper = mount(Panel, { props, global: setup() })
    const links = wrapper.findAllComponents(RouterLinkStub)
    expect(links).toHaveLength(15)
    for (const link of links) {
      const url = new URL(String(link.props('to')), 'http://localhost')
      if (url.pathname === '/admin/settings') {
        expect(settingsLocation(undefined, url.hash)).toEqual({ tab: url.searchParams.get('tab'), anchor: url.hash.slice(1), linked: true })
        const id = url.searchParams.get('field')
        if (id) expect(fields.find(field => field.id === id), id).toMatchObject({ tab: url.searchParams.get('tab'), section: url.hash.slice('#settings-section-'.length) })
        expect(link.attributes('target')).toBeUndefined()
      } else {
        expect(link.attributes('target')).toBe('_blank')
        expect(link.attributes('rel')).toContain('noopener')
      }
    }
    const row = (path: string) => links.find(link => String(link.props('to')).endsWith(path))!.element.closest('li')!
    expect(row('/admin/pelican-tests').textContent).toContain('已启用')
    expect(row('#settings-section-features-affiliate').textContent).toContain('已启用')
    expect(links.some(link => String(link.props('to')).includes('field=features.affiliate.agentReseller'))).toBe(true)
    expect(row('#settings-section-payment-catfk').textContent).toContain('已启用')
    await wrapper.setProps({ settings: { ...settings, catfk_enabled: false, agent_reseller_enabled: false } })
    expect(row('#settings-section-payment-catfk').textContent).toContain('未启用')
    expect(row('#settings-section-features-affiliate').textContent).toContain('未启用')
    expect(links.some(link => String(link.props('to')).includes('field=features.affiliate.enabled'))).toBe(true)
    expect(wrapper.emitted('update:hidden')).toBeUndefined()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
  it.each(['zh', 'zh-Hant-HK', 'en'])('renders translated labels and scope explanation in %s', locale => {
    const wrapper = mount(Panel, { props, global: setup(locale) })
    expect(wrapper.text()).not.toMatch(/admin\.settings\.|\.title\b|nav\.|common\./)
    expect(wrapper.text()).toContain(String(SMART_OPS_MENU_ITEMS.length))
    const badge = wrapper.getComponent(Badge)
    expect(badge.props('noticeId')).toBe(NEW_FEATURE_NOTICES.sidebarVisibility)
    expect(badge.find('[data-testid="new-feature-badge"]').exists()).toBe(true)
  })
})
