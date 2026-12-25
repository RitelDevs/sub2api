import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount, shallowMount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import GroupFormDialog from '@/features/admin-groups/GroupFormDialog.vue'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'
import type { AdminGroup } from '@/types'

vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 41 }, isSimpleMode: false }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({}) }))
vi.mock('@/api/admin', () => ({ adminAPI: { groups: {
  getAll: async () => [], getModelAllowlistCandidates: async () => [],
} } }))

enableAutoUnmount(afterEach)
beforeEach(() => localStorage.clear())
const selector = '[data-testid="new-feature-badge"]'

function dialog(pinia: ReturnType<typeof createPinia>, group?: AdminGroup) {
  return shallowMount(GroupFormDialog, {
    props: { group, mediaEntry: true, visibleGroups: [], submitting: false },
    global: {
      plugins: [pinia],
      stubs: {
        BaseDialog: { template: '<div><slot /></div>' }, ModelAllowlistEditor: false,
        SwitchField: false, MediaPricingFields: false, NewFeatureBadge: false,
      },
    },
  })
}

it.each(['create', 'edit'] as const)('shares model and 8K notices across group dialogs after dismissal from %s', async mode => {
  expect(new Set(Object.values(NEW_FEATURE_NOTICES)).size).toBe(Object.values(NEW_FEATURE_NOTICES).length)
  const pinia = createPinia()
  const old = NEW_FEATURE_NOTICES.persistentProbe
  useNewFeatureNoticeStore(pinia).dismiss(41, old)
  const dialogs = { create: dialog(pinia), edit: dialog(pinia, { id: 7, platform: 'gemini' } as AdminGroup) }
  const models = `[data-section="models"] ${selector}`
  const media = `[data-section="media"] ${selector}`
  for (const form of Object.values(dialogs)) {
    expect(form.find(models).exists()).toBe(true)
    expect(form.find(media).exists()).toBe(true)
  }
  await dialogs[mode].get(models).trigger('click')
  for (const form of Object.values(dialogs)) {
    expect(form.find(models).exists()).toBe(false)
    expect(form.find(media).exists()).toBe(true)
  }
  await dialogs[mode].get(media).trigger('click')
  for (const form of Object.values(dialogs)) expect(form.find(media).exists()).toBe(false)

  const fresh = createPinia()
  const notice = (noticeId: string, userId: number) => mount(NewFeatureBadge, {
    props: { noticeId, userId }, global: { plugins: [fresh] },
  }).find(selector).exists()
  for (const id of [NEW_FEATURE_NOTICES.groupPublishedModels, NEW_FEATURE_NOTICES.geminiImage8kPricing]) {
    expect(notice(id, 41)).toBe(false)
    expect(notice(id, 42)).toBe(true)
  }
  expect(notice('group-published-models-future-C', 41)).toBe(true)
  expect(useNewFeatureNoticeStore(fresh).isDismissed(41, old)).toBe(true)
})
