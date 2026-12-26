import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import AutoRefreshButton from '../AutoRefreshButton.vue'
import BaseDialog from '../BaseDialog.vue'

const props = { enabled: false, countdown: 7, intervalSeconds: 30, intervals: [15, 30, 60] }
const i18n = () => createI18n({
  legacy: false, locale: 'zh-Hant-HK',
  messages: { 'zh-Hant-HK': { common: { close: '關閉', autoRefresh: {
    title: '自動重新整理', enable: '啟用', countdown: '剩下 {seconds} 秒', seconds: '{n} 秒'
  } } } }
})
const render = () => mount(AutoRefreshButton, { props, attachTo: document.body, global: { plugins: [i18n()] } })
enableAutoUnmount(afterEach)
afterEach(() => { vi.restoreAllMocks() })

describe('AutoRefreshButton', () => {
  it('keeps the menu open for both updates and renders the translated countdown', async () => {
    const wrapper = render()
    const trigger = wrapper.get('button')
    expect(trigger.text()).toBe('自動重新整理')
    await trigger.trigger('click')
    const choices = wrapper.findAll('.dropdown-item')
    expect(choices.map(item => item.text())).toEqual(['啟用', '15 秒', '30 秒', '60 秒'])
    await choices[0].trigger('click')
    expect(wrapper.emitted('update:enabled')).toEqual([[true]])
    await wrapper.setProps({ enabled: true })
    expect(trigger.text()).toBe('剩下 7 秒')
    await choices[3].trigger('click')
    expect(wrapper.emitted('update:interval')).toEqual([[60]])
    expect(trigger.attributes('aria-expanded')).toBe('true')
    await trigger.trigger('click')
    expect(wrapper.find('.dropdown-item').exists()).toBe(false)
  })

  it('moves with a scrolling ancestor and stops measuring after close or unmount', async () => {
    const wrapper = render()
    const trigger = wrapper.get('button')
    const rect = vi.spyOn(trigger.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 80, 120, 40))
    await trigger.trigger('click')
    await flushPromises()
    const menu = wrapper.get<HTMLElement>('.fixed')
    expect(menu.element.style.top).toBe('124px')
    rect.mockReturnValue(new DOMRect(20, 40, 120, 40))
    wrapper.element.dispatchEvent(new Event('scroll'))
    await flushPromises()
    expect(menu.element.style.top).toBe('84px')
    document.body.click()
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    rect.mockClear()
    window.dispatchEvent(new Event('resize'))
    expect(rect).not.toHaveBeenCalled()
    await trigger.trigger('click')
    await flushPromises()
    wrapper.unmount()
    rect.mockClear()
    window.dispatchEvent(new Event('scroll'))
    expect(rect).not.toHaveBeenCalled()
  })

  it('wraps keyboard focus and consumes only the first Escape in a drawer', async () => {
    const close = vi.fn()
    mount({
      components: { AutoRefreshButton, BaseDialog },
      setup: () => ({ props, close }),
      template: `<BaseDialog :show="true" title="Monitor" placement="right" @close="close">
        <AutoRefreshButton v-bind="props" />
      </BaseDialog>`
    }, { attachTo: document.body, global: { plugins: [i18n()] } })
    await flushPromises()
    const trigger = document.querySelector<HTMLButtonElement>('.drawer-content button[aria-expanded]')!
    const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true
    }))
    trigger.focus()
    press('ArrowUp')
    await flushPromises()
    expect(document.activeElement?.textContent).toBe('60 秒')
    press('ArrowDown')
    await flushPromises()
    expect(document.activeElement?.textContent).toBe('啟用')
    press('Escape')
    await flushPromises()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)
    expect(close).not.toHaveBeenCalled()
    press('Escape')
    expect(close).toHaveBeenCalledOnce()
  })
})
