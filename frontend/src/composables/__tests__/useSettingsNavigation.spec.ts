import { defineComponent, h, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RequestSettings from '@/features/admin-settings/features/RequestSettings.vue'
import SettingsGroup from '@/features/admin-settings/SettingsGroup.vue'
import { useSettingsForm } from '@/features/admin-settings/settingsForm'
import OpenAIWebSocketIngressSettings from '@/components/settings/OpenAIWebSocketIngressSettings.vue'
import zh from '@/i18n/locales/zh'
import { focusSettingsLocation, useSettingsNavigation } from '../useSettingsNavigation'

enableAutoUnmount(afterEach)
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn() })
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })
const messages = () => createI18n({ legacy: false, locale: 'zh', messages: { zh } })

describe('settings field navigation', () => {
  it('moves between two real controls in one section and clears the destination on manual tab selection', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/admin/settings', component: {} }, { path: '/admin/risk-control', component: {} },
    ] })
    const path = '/admin/settings?tab=features&keep=1&field=features.riskControl.'
    const hash = '#settings-section-features-risk-control'
    await router.push(path + 'enabled' + hash)
    const wrapper = mount(defineComponent({
      setup() {
        const nav = useSettingsNavigation()
        const form = useSettingsForm()
        form.risk_control_enabled = form.cyber_session_block_enabled = false
        void nextTick(nav.focusLinkedSection)
        return () => h('form', [
          h('button', { type: 'button', id: 'settings-tab-general', onClick: () => nav.selectSettingsTab('general') }),
          h('div', { id: 'settings-panel-features' }, [
            h(SettingsGroup, { task: 'records' }, () => h(RequestSettings, { form })),
          ]),
        ])
      },
    }), { attachTo: document.body, global: { plugins: [createPinia(), messages(), router], stubs: { SettingsUserSelector: true } } })
    await flushPromises()
    expect(wrapper.get('details').element.open).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('[data-settings-field="features.riskControl.enabled"]').element)
    await router.push(path + 'cyberSessionBlock' + hash)
    await flushPromises()
    const toggle = wrapper.get('[data-settings-field="features.riskControl.cyberSessionBlock"]')
    expect(document.activeElement).toBe(toggle.element)
    expect(toggle.attributes('aria-checked')).toBe('false')
    expect(toggle.attributes('tabindex')).toBeUndefined()
    await wrapper.get('#settings-tab-general').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'general', keep: '1' })
    expect(router.currentRoute.value.hash).toBe('')
  })

  it('focuses an unselected segmented option without activating it', () => {
    document.body.innerHTML = '<div id="settings-panel-gateway"></div>'
    const wrapper = mount(OpenAIWebSocketIngressSettings, {
      attachTo: '#settings-panel-gateway', props: { modelValue: 'enabled', dirty: false, saving: false },
      global: { plugins: [messages()] },
    })
    focusSettingsLocation('gateway', '#settings-section-openai-websocket-ingress', 'admin.settings.openaiWebSocketIngress.modes.auto.title')
    expect(document.activeElement).toBe(wrapper.get('[data-testid="openai-ws-ingress-mode-auto"]').element)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('waits for a resource within its own panel, stops after user focus moves and reports hidden fields', async () => {
    vi.useFakeTimers()
    document.body.innerHTML = `<div id="settings-panel-general"><label data-settings-field="smtp.port">Other tab</label></div>
      <div id="settings-panel-email"><h2 id="settings-section-smtp"></h2><input></div>`
    const panel = document.getElementById('settings-panel-email')!
    const hidden = vi.fn()
    const focus = (id: unknown) => focusSettingsLocation('email', '#settings-section-smtp', id, hidden)
    focus('smtp.port')
    expect(document.activeElement).toBe(panel.firstElementChild)
    panel.insertAdjacentHTML('beforeend', '<label data-settings-field="smtp.port">Port</label>')
    await Promise.resolve()
    expect(document.activeElement).toBe(panel.lastElementChild)
    focus('smtp.host')
    const input = panel.querySelector('input')!
    input.focus()
    panel.insertAdjacentHTML('beforeend', '<label data-settings-field="smtp.host">Host</label>')
    await vi.advanceTimersByTimeAsync(1600)
    expect(document.activeElement).toBe(input)
    expect(hidden).not.toHaveBeenCalled()
    focus('smtp.password')
    await vi.advanceTimersByTimeAsync(1600)
    expect(hidden).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(panel.firstElementChild)
    expect(focus('bad"] , input, [id="')).toBeUndefined()
    expect(focus(['smtp.host'])).toBeUndefined()
  })
})
