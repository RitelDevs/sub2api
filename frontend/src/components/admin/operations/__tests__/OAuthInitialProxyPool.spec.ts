import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import Pool from '../OAuthInitialProxyPool.vue'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, args?: { count?: number }) => args?.count === undefined ? key : `${key}:${args.count}`, locale: ref('zh') }) }))
beforeEach(() => { localStorage.clear(); setActivePinia(createPinia()) })
it('summarizes a large pool and links to IP management without proxy selection controls', async () => {
 const ids = Array.from({ length: 1000 }, (_, i) => i + 1)
 const w = mount(Pool, {
  props: { enabled: true, modelValue: ids, userId: 41 },
  global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
 })
 expect(w.get('[data-testid="oauth-pool-count"]').text()).toContain('1000')
 expect(w.get('[data-testid="manage-oauth-pool"]').attributes('href')).toBe('/admin/proxies#oauth')
 expect(w.findAll('input[type="checkbox"]')).toHaveLength(1)
 await w.get('[data-testid="auto-proxy-enabled"]').setValue(false)
 expect(w.emitted('update:enabled')?.[0]).toEqual([false])
 expect(w.emitted('update:modelValue')).toBeUndefined()
 w.unmount()
})
it('shows an empty-pool action without changing stored IDs', () => {
 const w = mount(Pool, { global: { stubs: { RouterLink: true } }, props: { enabled: true, modelValue: [] } })
 expect(w.get('[role="alert"]').text()).toBe('autoConfig.oauthPool.empty')
 expect(w.emitted('update:modelValue')).toBeUndefined()
 w.unmount()
})
it('dismisses the single management notice under its own id', async () => {
 const w = mount(Pool, { global: { stubs: { RouterLink: true } }, props: { enabled: false, userId: 41 } })
 expect(w.findAll('[data-testid="new-feature-badge"]')).toHaveLength(1)
 await w.get('[data-testid="new-feature-badge"]').trigger('click'); await flushPromises()
 expect(w.find('[data-testid="new-feature-badge"]').exists()).toBe(false)
 expect(useNewFeatureNoticeStore().isDismissed(41, NEW_FEATURE_NOTICES.oauthProxyPoolManagement)).toBe(true)
 w.unmount()
})
