import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { expect, it } from 'vitest'
import QQCommunityNav from '@/components/admin/qqbot/QQCommunityNav.vue'
import zh from '@/i18n/locales/zh'
import { useAuthStore } from '@/stores/auth'
import type { User } from '@/types'

it('marks exactly one local QQ page active across all QQ workspaces', async () => {
  const pinia = createPinia(); setActivePinia(pinia)
  useAuthStore().user = { id: 1, role: 'admin' } as User
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] })
  await router.push('/admin/qqbot/overview'); await router.isReady()
  const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
  const w = mount(QQCommunityNav, { global: { plugins: [pinia, router, i18n] } })
  // AppLayout owns the page title and section tabs. The local strip must not duplicate them.
  expect(w.find('h1').exists()).toBe(false)
  expect(w.findAll('nav')).toHaveLength(1)
  const sub = w.get('nav[aria-label="QQ 机器人"]')
  for (const name of ['overview', 'setup', 'groups', 'config', 'activities', 'bindings', 'records']) {
    const path = '/admin/qqbot/' + name
    await router.push(path + '?tab=test')
    expect(sub.findAll('a[aria-current="page"]')).toHaveLength(1)
    expect(sub.get('a[aria-current="page"]').attributes('href')).toBe(path)
  }
  w.unmount()
})
