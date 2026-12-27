import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PelicanSelfWorks from '../PelicanSelfWorks.vue'

const self = vi.hoisted(() => ({ grouped: vi.fn(), list: vi.fn(), setPublic: vi.fn(), item: vi.fn(), remove: vi.fn() }))
vi.mock('@/api/pelicanSelf', () => ({ pelicanSelf: self, SELF_PAGE_SIZE: 5 }))
vi.mock('@/api/pelicanShowcase', () => ({ getShowcaseItem: vi.fn() }))
vi.mock('@/utils/format', () => ({ formatRelativeTime: () => '', formatDateTimeToMinute: () => '' }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

function mountWorks(scope: 'user' | 'mine' | 'admin') {
  return mount(PelicanSelfWorks, {
    props: { scope },
    global: { stubs: {
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot/><slot name="footer"/></div>' },
      PelicanShowcaseRow: { template: '<div><slot/></div>' },
      PelicanArtworkPreview: true, PlatformIcon: true, Icon: true,
      ConfirmDialog: {
        props: ['show'], emits: ['confirm'],
        template: `<button v-if="show" class="confirm" @click="$emit('confirm')" />`,
      },
    } },
  })
}

const work = { model_id: 'model', reasoning_effort: 'high', latency_ms: 3000, question: 'pond', id: 7, group_id: 2, group_name: 'B', platform: 'openai', group_count: 2, generated_at: new Date().toISOString() }

beforeEach(() => {
  vi.resetAllMocks()
  self.item.mockResolvedValue({ response_text: '<svg />' })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Pelican user artwork', () => {
  it('keeps admin diagnostics for private jobs without fetching them, then confirms a public takedown once', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const details = { status: 'success', cost: 0, user_id: 42, request_id: 'trace-42' }
    const personal = { ...work, question: 'private prompt', private: { ...details, personal: true } }
    const published = { ...work, id: 8, private: details }
    self.list.mockResolvedValueOnce({ items: [personal, published], has_more: false })
      .mockResolvedValueOnce({ items: [personal, { ...published, private: { ...details, removed: true } }], has_more: false })
    const wrapper = mountWorks('admin')
    await flushPromises()
    const hidden = wrapper.get('[data-testid="self-work-7"]')
    expect(hidden.text()).toContain('privateWork')
    expect(hidden.text()).not.toContain('private prompt')
    expect(hidden.text()).toContain('trace-42')
    expect(hidden.text()).toContain('$0.000000')
    expect(hidden.find('button').exists()).toBe(false)
    expect(self.item.mock.calls).toEqual([['admin', 8]])
    await wrapper.get('[data-testid="self-work-8"] [data-testid=self-remove]').trigger('click')
    expect(self.remove).not.toHaveBeenCalled()
    await wrapper.get('.confirm').trigger('click')
    await flushPromises()
    expect(self.remove.mock.calls).toEqual([[8]])
    expect(wrapper.get('[data-testid="self-work-8"]').text()).toContain('removed')
    expect(wrapper.find('[data-testid=self-remove]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ignores an old admin response and keeps the submitted filters on the next page', async () => {
    vi.useFakeTimers()
    let resolveOld!: (value: unknown) => void
    self.list.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
      .mockResolvedValueOnce({ items: [work], has_more: true })
      .mockResolvedValueOnce({ items: [{ ...work, id: 8 }], has_more: false })
    const wrapper = mountWorks('admin')
    await wrapper.get('[data-testid=self-filter-question]').setValue(' pond ')
    await vi.advanceTimersByTimeAsync(300)
    resolveOld({ items: [{ ...work, id: 9 }], has_more: false })
    await flushPromises()
    expect(wrapper.find('[data-testid=self-work-9]').exists()).toBe(false)
    await wrapper.get('[data-testid=self-next]').trigger('click')
    await flushPromises()
    expect(self.list).toHaveBeenLastCalledWith('admin', { group: '', model: '', question: 'pond', page: 2 })
    expect(wrapper.find('[data-testid=self-work-8]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('compares a personal replay against its public source and repeats using the personal record', async () => {
    self.grouped.mockResolvedValue([{ ...work, private: { status: 'success', personal: true, source_kind: 'user', source_id: 3 } }])
    self.item.mockImplementation(async (_scope, id) => ({ group_name: 'B', response_text: `<svg data-id="${id}"></svg>` }))
    const wrapper = mountWorks('mine')
    await flushPromises()
    await wrapper.get('[data-testid=self-compare]').trigger('click')
    await flushPromises()
    expect(self.item.mock.calls).toEqual([['mine', 7], ['user', 3]])
    expect(wrapper.get('[data-testid=self-comparison]').findAll('pelican-artwork-preview-stub').map(frame => frame.attributes('html')))
      .toEqual([3, 7].map(id => expect.stringContaining(`data-id="${id}"`)))
    await wrapper.get('[data-testid=self-preview-repeat]').trigger('click')
    expect(wrapper.emitted('repeat')?.[0][0]).toMatchObject({ kind: 'mine', item: { id: 7 } })
    wrapper.unmount()
  })

  it('keeps each group independent when switching and loading more', async () => {
    self.grouped.mockResolvedValueOnce([work, { ...work, id: 8, group_id: 3, group_name: 'C', group_count: 1 }])
      .mockResolvedValueOnce([{ ...work, id: 6 }])
    const wrapper = mountWorks('user')
    await flushPromises()
    expect(wrapper.findAll('[data-testid^="showcase-group-"]')).toHaveLength(2)
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
    await wrapper.get('[data-testid="showcase-tab-2"]').trigger('click')
    expect(wrapper.find('[data-testid="self-work-8"]').exists()).toBe(false)
    await wrapper.get('[data-testid="self-more-2"]').trigger('click')
    await flushPromises()
    expect(self.grouped).toHaveBeenLastCalledWith('user', 2, 2)
    expect(wrapper.findAll('article')).toHaveLength(2)
    expect(wrapper.find('[data-testid="self-more-2"]').exists()).toBe(false)
    await wrapper.get('[data-testid="showcase-tab-all"]').trigger('click')
    expect(wrapper.findAll('article')).toHaveLength(3)
    expect(wrapper.find('[data-testid="self-visibility"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps older records visible while a new test completes', async () => {
    vi.useFakeTimers()
    const recent = { ...work, private: { status: 'running', cost: null } }
    self.grouped.mockResolvedValueOnce([recent]).mockResolvedValueOnce([{ ...work, id: 6 }])
      .mockResolvedValueOnce([{ ...work, private: { status: 'success', personal: true, cost: 0.02 } }])
    const wrapper = mountWorks('mine')
    try {
      await flushPromises()
      await wrapper.get('[data-testid="self-more-2"]').trigger('click')
      await vi.advanceTimersByTimeAsync(3000)
      expect(wrapper.get('[data-testid="self-work-7"]').text()).toContain('onlyMe')
      expect(wrapper.findAll('article')).toHaveLength(2)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('changes only the selected record after the server accepts a visibility change', async () => {
    self.grouped.mockResolvedValue([{ ...work, private: { status: 'success', personal: true, cost: 0.1 } }])
    self.item.mockResolvedValue({ response_text: '<svg />' })
    self.setPublic.mockRejectedValueOnce(new Error('denied')).mockResolvedValue(undefined)
    const wrapper = mountWorks('mine')
    await flushPromises()
    expect(self.grouped).toHaveBeenLastCalledWith('mine')
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
    await wrapper.get('article button').trigger('click')
    await flushPromises()
    const toggle = wrapper.get('[data-testid="self-visibility"]')
    await toggle.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('visibilityError')
    expect(toggle.attributes('aria-checked')).toBe('false')
    for (const value of [true, false]) {
      await toggle.trigger('click')
      await flushPromises()
      expect(self.setPublic).toHaveBeenLastCalledWith(7, value)
      expect(wrapper.get('article').text()).toContain(value ? 'published' : 'onlyMe')
      expect(toggle.attributes('aria-checked')).toBe(String(value))
    }
    wrapper.unmount()
  })
})
