import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AnnouncementsView from '../AnnouncementsView.vue'

const { list, create, update } = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: {
  groups: { getAll: async () => [] }, announcements: { list, create, update },
} }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
vi.mock('@/stores/announcements', () => ({ useAnnouncementStore: () => ({ fetchAnnouncements: vi.fn() }) }))
vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

enableAutoUnmount(afterEach)
const audience = [{ all_of: [{ type: 'user', operator: 'in', user_ids: [9] }] }]
const base = { title: 'Update', content: 'Content', status: 'draft', notify_mode: 'silent' }

async function mountPage() {
  const wrapper = mount(AnnouncementsView, { global: { stubs: {
    AppLayout: { template: '<main><slot name="actions" /><slot /></main>' },
    TablePageLayout: { template: '<div><slot name="table" /></div>' },
    BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
    AnnouncementReadStatusDialog: true, AnnouncementPopup: true, ConfirmDialog: true,
    NewFeatureBadge: true, AnnouncementUserPicker: true, Icon: true, teleport: true,
  } } })
  await flushPromises()
  return wrapper
}

describe('announcement site targeting', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    list.mockResolvedValue({ items: [
      { ...base, id: 1, targeting: {} },
      { ...base, id: 2, targeting: { include_subsites: true, any_of: audience } },
    ], total: 2, pages: 1 })
  })

  it('shows both scopes and saves an explicit opt-out without changing the audience or the list draft', async () => {
    const wrapper = await mountPage()
    const titles = wrapper.findAll('.list-title')
    expect(titles[0].text()).toContain('admin.announcements.mainOnly')
    expect(titles[1].text()).toContain('admin.announcements.allSites')
    await wrapper.findAll('button[title="common.edit"]')[1].trigger('click')
    const toggle = wrapper.get('#announcement-subsites')
    expect(toggle.attributes('aria-checked')).toBe('true')
    await toggle.trigger('click')
    expect(titles[1].text()).toContain('admin.announcements.allSites')
    await wrapper.get('#announcement-form').trigger('submit')
    expect(update).toHaveBeenCalledWith(2, { targeting: { include_subsites: false, any_of: audience } })
  })

  it('preserves legacy targeting for unrelated edits and defaults new announcements to the main site', async () => {
    const wrapper = await mountPage()
    await wrapper.get('button[title="common.edit"]').trigger('click')
    await wrapper.get('#announcement-form textarea').setValue('Revised')
    await wrapper.get('#announcement-form').trigger('submit')
    await flushPromises()
    expect(update).toHaveBeenCalledWith(1, { content: 'Revised' })
    await wrapper.get('main > button.btn-primary').trigger('click')
    const toggle = wrapper.get('#announcement-subsites')
    expect(toggle.attributes('aria-checked')).toBe('false')
    await toggle.trigger('click')
    await wrapper.get('#announcement-form input[type="text"]').setValue('New')
    await wrapper.get('#announcement-form textarea').setValue('Content')
    await wrapper.get('[data-testid="announcement-targeting-mode-users"]').trigger('change')
    await wrapper.get('[data-testid="announcement-targeting-mode-all"]').trigger('change')
    await wrapper.get('#announcement-form').trigger('submit')
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'New', targeting: { include_subsites: true, any_of: [] },
    }))
  })
})
