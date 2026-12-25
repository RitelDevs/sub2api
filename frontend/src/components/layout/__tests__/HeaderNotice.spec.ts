import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useAnnouncementStore } from '@/stores/announcements'
import HeaderNotice from '../HeaderNotice.vue'

vi.mock('@/api', () => ({ announcementsAPI: {} }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const notice = {
  id: 1, title: 'Maintenance', content: 'Details', notify_mode: 'silent' as const,
  created_at: '2026-12-01', updated_at: '2026-12-01', show_in_header: true
}

enableAutoUnmount(afterEach)
beforeEach(() => { setActivePinia(createPinia()) })
afterEach(() => { vi.useRealTimers() })

describe('header notice', () => {
  it('takes no space without a header announcement', () => {
    expect(mount(HeaderNotice).find('button').exists()).toBe(false)
  })

  it('opens the notice it shows and lets the reader step through several', async () => {
    const second = { ...notice, id: 2, title: 'Pricing' }
    useAnnouncementStore().headerAnnouncements = [notice, second]
    const wrapper = mount(HeaderNotice)
    const [open, next] = wrapper.findAll('button')
    expect(open!.text()).toBe('Maintenance')
    await next!.trigger('click')
    expect(open!.text()).toBe('Pricing')
    await open!.trigger('click')
    expect(wrapper.emitted('open')).toEqual([[second]])
    await next!.trigger('click')
    expect(open!.text()).toBe('Maintenance')
  })

  it('removes the notice at expiry without a refresh', async () => {
    vi.useFakeTimers()
    useAnnouncementStore().headerAnnouncements = [{ ...notice, ends_at: new Date(Date.now() + 1000).toISOString() }]
    const wrapper = mount(HeaderNotice)
    expect(wrapper.findAll('button')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.find('button').exists()).toBe(false)
  })
})
