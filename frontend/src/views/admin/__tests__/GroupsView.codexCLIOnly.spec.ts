import { createPinia, setActivePinia } from "pinia"
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminGroup } from '@/types'
import GroupsView from '@/views/admin/GroupsView.vue'

const mocks = vi.hoisted(() => ({
  listGroups: vi.fn(),
  getAntiDistillation: vi.fn(),
  saveAntiDistillation: vi.fn(),
  createGroup: vi.fn(),
  updateGroup: vi.fn(),
  getModelAllowlistCandidates: vi.fn(),
  getUsageSummary: vi.fn(),
  getCapacitySummary: vi.fn(),
  getLiveCapability: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    groups: {
      list: mocks.listGroups,
      getAntiDistillation: mocks.getAntiDistillation,
      saveAntiDistillation: mocks.saveAntiDistillation,
      create: mocks.createGroup,
      update: mocks.updateGroup,
      getModelAllowlistCandidates: mocks.getModelAllowlistCandidates,
      getUsageSummary: mocks.getUsageSummary,
      getCapacitySummary: mocks.getCapacitySummary,
      getLiveCapability: mocks.getLiveCapability,
      getAll: vi.fn().mockResolvedValue([]),
      duplicate: vi.fn(),
      delete: vi.fn(),
      updateSortOrder: vi.fn()
    },
    accounts: { list: vi.fn(), getById: vi.fn() }
  }
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.showSuccess, showError: mocks.showError }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isSimpleMode: false }) }))
vi.mock('@/stores/onboarding', () => ({
  useOnboardingStore: () => ({ isCurrentStep: vi.fn(() => false), nextStep: vi.fn() })
}))
vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t: (key: string) => key }) }
})

const baseGroup = {
  id: 42, name: 'Codex', description: null, platform: 'openai', rate_multiplier: 1, rpm_limit: 0,
  is_exclusive: false, status: 'active', subscription_type: 'standard',
  daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: null,
  allow_image_generation: false, allow_batch_image_generation: false,
  peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1,
  claude_code_only: false, fallback_group_id: null, fallback_group_id_on_invalid_request: null,
  allow_messages_dispatch: false, require_oauth_only: false, require_privacy_set: false,
  force_openai_fast: false, free_openai_fast: true, free_openai_ultrafast: true, codex_cli_only: true, block_subagents: true, stream_only: true,
  model_routing: null, model_routing_enabled: false, mcp_xml_inject: true, supported_model_scopes: [],
  account_count: 1, active_account_count: 1, rate_limited_account_count: 0, sort_order: 10,
  created_at: '2026-09-24T00:00:00Z', updated_at: '2026-09-24T00:00:00Z'
} as unknown as AdminGroup

// 同时渲染分组策略标记和编辑按钮。
const DataTableStub = defineComponent({
  props: { data: { type: Array, default: () => [] } },
  template: `<div><div v-for="row in data" :key="row.id" :data-testid="'group-row-' + row.id">
    <slot name="cell-name" :value="row.name" :row="row" /><slot name="cell-actions" :row="row" />
  </div></div>`
})

function mountView() {
  return mount(GroupsView, {
    global: {
      stubs: {
        AppLayout: defineComponent({ template: '<main><slot name="actions" /><slot /></main>' }),
        TablePageLayout: defineComponent({ template: '<section><slot name="actions" /><slot name="filters" /><slot name="table" /><slot name="pagination" /></section>' }),
        DataTable: DataTableStub,
        BaseDialog: defineComponent({ props: { show: Boolean }, template: '<div v-if="show"><slot /><slot name="footer" /></div>' }),
        Pagination: true, ConfirmDialog: true, EmptyState: true, Select: true, PlatformIcon: true, Icon: true,
        GroupCapacityBadge: true, GroupRateMultipliersModal: true, GroupRPMOverridesModal: true, VueDraggable: true
      }
    }
  })
}

const buttonByText = (wrapper: ReturnType<typeof mountView>, text: string) =>
  wrapper.findAll('button').find((button) => button.text() === text)

async function openEdit(wrapper: ReturnType<typeof mountView>) {
  await wrapper.get('[data-testid="group-row-42"]').findAll('button').find((b) => b.text() === 'common.edit')!.trigger('click')
  await flushPromises()
}

describe('GroupsView policy switches', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.clearAllMocks()
    mocks.listGroups.mockResolvedValue({ items: [baseGroup, { ...baseGroup, id: 43, name: 'Normal', codex_cli_only: false, stream_only: false }], total: 2, page: 1, page_size: 20, pages: 1 })
    mocks.getAntiDistillation.mockResolvedValue({ enabled: false, pause_minutes: 5 })
    mocks.saveAntiDistillation.mockImplementation((_id, config) => Promise.resolve(config))
    mocks.createGroup.mockResolvedValue(baseGroup)
    mocks.updateGroup.mockResolvedValue(baseGroup)
    mocks.getModelAllowlistCandidates.mockResolvedValue([])
    mocks.getUsageSummary.mockResolvedValue([])
    mocks.getCapacitySummary.mockResolvedValue([])
    mocks.getLiveCapability.mockResolvedValue({ supported: false })
  })
  afterEach(() => vi.restoreAllMocks())

  it.each(['group-codex-cli-only-badge', 'group-stream-only-badge'])('marks only the groups that have the policy with %s', async (badge) => {
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.find(`[data-testid="group-row-42"] [data-testid="${badge}"]`).exists()).toBe(true)
    expect(wrapper.find(`[data-testid="group-row-43"] [data-testid="${badge}"]`).exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    { name: 'codex-cli-only', platform: 'openai', created: { codex_cli_only: true }, updated: { codex_cli_only: false } },
    { name: 'stream-only', platform: 'anthropic', created: { stream_only: true }, updated: { stream_only: false } },
    { name: 'block-subagents', platform: 'openai', created: { block_subagents: true, codex_cli_only: false }, updated: { block_subagents: false, codex_cli_only: true } },
    {
      name: 'free-openai-ultrafast', platform: 'openai', selectPlatform: true,
      created: { platform: 'openai', free_openai_ultrafast: true, free_openai_fast: false, force_openai_fast: false, force_openai_ultrafast: false },
      updated: { free_openai_ultrafast: false, free_openai_fast: true, force_openai_fast: false }
    }
  ])('creates with $name off by default, and reloads and sends the saved value', async ({ name, platform, selectPlatform, created, updated }) => {
    mocks.listGroups.mockResolvedValue({ items: [{ ...baseGroup, platform }], total: 1, page: 1, page_size: 20, pages: 1 })
    const wrapper = mountView()
    await flushPromises()
    await buttonByText(wrapper, 'admin.groups.createGroup')!.trigger('click')
    await flushPromises()
    if (selectPlatform) {
      wrapper.findAllComponents({ name: 'Select' }).find(c => (c.props('options') as Array<{ value: string }> | undefined)?.some(o => o.value === 'openai') && c.props('modelValue') === 'anthropic')!
        .vm.$emit('update:modelValue', 'openai')
      await flushPromises()
    }
    const createToggle = wrapper.get(`[data-testid="create-${name}"]`)
    expect(createToggle.attributes('aria-checked')).toBe('false')
    await createToggle.trigger('click')
    await wrapper.get('#create-group-form input[type="text"]').setValue('Fixture')
    await wrapper.get('#create-group-form').trigger('submit')
    await flushPromises()
    expect(mocks.createGroup).toHaveBeenCalledOnce()
    expect(mocks.createGroup).toHaveBeenCalledWith(expect.objectContaining({ name: 'Fixture', ...created }))

    await openEdit(wrapper)
    const editToggle = wrapper.get(`[data-testid="edit-${name}"]`)
    expect(editToggle.attributes('aria-checked')).toBe('true')
    await editToggle.trigger('click')
    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()
    expect(mocks.updateGroup).toHaveBeenCalledWith(42, expect.objectContaining(updated))
    wrapper.unmount()
  })

  it.each(['anthropic', 'openai'])('opens and independently saves anti-distillation protection for %s', async (platform) => {
    mocks.listGroups.mockResolvedValue({ items: [{ ...baseGroup, platform }], total: 1, page: 1, page_size: 20, pages: 1 })
    const wrapper = mountView()
    await flushPromises()
    await openEdit(wrapper)
    expect(mocks.getAntiDistillation).toHaveBeenCalledWith(42)
    const settings = wrapper.get('[data-testid="group-anti-distillation-settings"]')
    await settings.get('[data-testid="anti-distillation-toggle"]').trigger('click')
    await settings.get('[data-testid="anti-distillation-minutes"]').setValue('9')
    await settings.get('[data-testid="anti-distillation-save"]').trigger('click')
    await flushPromises()
    expect(mocks.saveAntiDistillation).toHaveBeenCalledWith(42, { enabled: true, pause_minutes: 9 })
    expect(mocks.updateGroup).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
