import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import LegalDocumentView from '../LegalDocumentView.vue'

const state = vi.hoisted(() => ({ id: 'terms', load: vi.fn(), locale: 'zh' }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { documentId: state.id } }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: state.locale } }) }))
vi.mock('@/stores', () => ({
  useAuthStore: () => ({ isAuthenticated: false }),
  useAppStore: () => ({ fetchPublicSettings: state.load, cachedPublicSettings: {
    login_agreement_documents: [{ id: '', title: 'terms', content_md: '# Scope\nBody' }]
  } })
}))
vi.mock('@/components/layout/PublicHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/components/common/DialogMarkdown.vue', () => ({ default: { props: ['content'], template: '<section>{{ content }}</section>' } }))

describe('LegalDocumentView', () => {
  it('resolves an agreement linked by title and keeps its distinct first heading', async () => {
    state.load.mockResolvedValue({})
    const wrapper = mount(LegalDocumentView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.get('section').text()).toBe('## Scope\nBody')
    wrapper.unmount()
  })
  it('keeps the bundled Chinese document readable if settings are unavailable', async () => {
    state.id = 'admin-compliance'
    state.locale = 'zh-Hant-HK'
    state.load.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mount(LegalDocumentView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.get('section').text()).toContain('版本')
    wrapper.unmount()
  })
})
