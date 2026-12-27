import { createPinia, setActivePinia } from "pinia"
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminGroup } from '@/types'
import GroupsView from '@/views/admin/GroupsView.vue'
import { adminAPI } from '@/api/admin'
import DataTable from '@/components/common/DataTable.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import PricingEntryCard from '@/components/admin/channel/PricingEntryCard.vue'
import ModelAllowlistEditor from '@/components/admin/group/ModelAllowlistEditor.vue'
import CodexManifestAccountsField from '@/components/admin/group/CodexManifestAccountsField.vue'

const {
  listCompositeRoutes,
  listGroups,
  duplicateGroup,
  updateGroup,
  getModelAllowlistCandidates,
  getUsageSummary,
  getCapacitySummary,
  getLiveCapability,
  showSuccess,
  showError
} = vi.hoisted(() => ({
  listCompositeRoutes: vi.fn(),
  listGroups: vi.fn(),
  duplicateGroup: vi.fn(),
  updateGroup: vi.fn(),
  getModelAllowlistCandidates: vi.fn(),
  getUsageSummary: vi.fn(),
  getCapacitySummary: vi.fn(),
  getLiveCapability: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn()
}))

const authState = vi.hoisted(() => ({ isSimpleMode: false }))

vi.mock('vue-router', async () => ({
  ...await vi.importActual<typeof import('vue-router')>('vue-router'),
  useRoute: () => ({ query: {} }),
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    groups: {
      list: listGroups,
      listCompositeRoutes,
      updateCompositeRoute: vi.fn(),
      deleteCompositeRoute: vi.fn(),
      duplicate: duplicateGroup,
      getModelAllowlistCandidates,
      getUsageSummary,
      getCapacitySummary,
      getLiveCapability,
      getAll: vi.fn(),
      create: vi.fn(),
      update: updateGroup,
      delete: vi.fn(),
      updateSortOrder: vi.fn()
    },
    accounts: {
      list: vi.fn(),
      getById: vi.fn()
    }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showSuccess, showError })
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => authState
}))


vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key })
  }
})

const sourceGroup: AdminGroup = {
  id: 42,
  name: 'Primary',
  description: null,
  platform: 'openai',
  rate_multiplier: 1,
  rpm_limit: 0,
  is_exclusive: false,
  status: 'active',
  subscription_type: 'standard',
  daily_limit_usd: null,
  weekly_limit_usd: null,
  monthly_limit_usd: null,
  allow_image_generation: false,
  allow_batch_image_generation: false,
  image_rate_independent: false,
  image_rate_multiplier: 1,
  batch_image_discount_multiplier: 0.5,
  batch_image_hold_multiplier: 0.6,
  image_price_1k: null,
  image_price_2k: null,
  image_price_4k: null,
  image_price_8k: null,
  video_rate_independent: false,
  video_rate_multiplier: 1,
  video_price_480p: null,
  video_price_720p: null,
  video_price_1080p: null,
  web_search_price_per_call: null,
  peak_rate_enabled: false,
  peak_start: '',
  peak_end: '',
  peak_rate_multiplier: 1,
  claude_code_only: false,
  fallback_group_id: null,
  fallback_group_id_on_invalid_request: null,
  allow_messages_dispatch: false,
  default_mapped_model: '',
  messages_dispatch_model_config: undefined,
  require_oauth_only: false,
  require_privacy_set: false,
  created_at: '2026-07-16T00:00:00Z',
  updated_at: '2026-07-16T00:00:00Z',
  model_routing: null,
  model_routing_enabled: false,
  mcp_xml_inject: true,
  supported_model_scopes: [],
  account_count: 1,
  active_account_count: 1,
  rate_limited_account_count: 0,
  model_allowlist: undefined,
  sort_order: 10
}

const AppLayoutStub = defineComponent({
  template: '<main><slot name="actions" /><slot /></main>'
})

const TablePageLayoutStub = defineComponent({
  template: '<section><slot name="actions" /><slot name="filters" /><slot name="table" /><slot name="pagination" /></section>'
})

const DataTableStub = defineComponent({
  props: {
    data: { type: Array, default: () => [] },
    columns: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false }
  },
  template: '<div><div v-for="row in data" :key="row.id"><slot name="cell-actions" :row="row" /></div></div>'
})

const BaseDialogStub = defineComponent({
  props: {
    show: { type: Boolean, default: false }
  },
  template: '<div v-if="show"><slot /><slot name="footer" /></div>'
})

function mountView(realTables = false) {
  return mount(GroupsView, {
    global: {
      stubs: {
        AppLayout: AppLayoutStub,
        TablePageLayout: TablePageLayoutStub,
        DataTable: realTables ? false : DataTableStub,
        Pagination: true,
        BaseDialog: BaseDialogStub,
        ConfirmDialog: true,
        EmptyState: true,
        Select: true,
        PlatformIcon: true,
        Icon: true,
        GroupCapacityBadge: true,
        GroupRateMultipliersModal: true,
        GroupRPMOverridesModal: true,
        VueDraggable: true
      }
    }
  })
}

describe('GroupsView duplicate action', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    authState.isSimpleMode = false
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const fn of [
      listCompositeRoutes,
      listGroups,
      duplicateGroup,
      vi.mocked(adminAPI.groups.create),
      updateGroup,
      getModelAllowlistCandidates,
      getUsageSummary,
      getCapacitySummary,
      getLiveCapability,
      showSuccess,
      showError
    ]) {
      fn.mockReset()
    }

    listGroups.mockResolvedValue({
      items: [sourceGroup],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1
    })
    duplicateGroup.mockResolvedValue({
      ...sourceGroup,
      id: 43,
      name: 'Primary (Copy)',
      status: 'inactive'
    })
    getModelAllowlistCandidates.mockResolvedValue([])
    getUsageSummary.mockResolvedValue([])
    getCapacitySummary.mockResolvedValue([])
    getLiveCapability.mockResolvedValue({ supported: false })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it.each(['success', 'error'])('ignores an old composite route load after switching groups: %s', async (outcome) => {
    let finishA!: (value: unknown) => void
    let failA!: (value: unknown) => void
    let finishB!: (value: unknown) => void
    listCompositeRoutes.mockImplementationOnce(() => new Promise((resolve, reject) => { finishA = resolve; failA = reject }))
      .mockImplementationOnce(() => new Promise(resolve => { finishB = resolve }))
    const wrapper = mountView()
    await flushPromises()
    const vm = wrapper.vm as any
    const loadingA = vm.handleCompositeRoutes(sourceGroup)
    const loadingB = vm.handleCompositeRoutes({ ...sourceGroup, id: 43 })
    if (outcome === 'success') finishA([{ id: 1, priority: 1 }])
    else failA(new Error('stale A error'))
    await loadingA
    await flushPromises()
    expect(vm.compositeRoutes).toEqual([])
    expect(vm.compositeRoutesLoading).toBe(true)
    expect(showError).not.toHaveBeenCalled()
    finishB([{ id: 2, priority: 1 }])
    await loadingB
    expect(vm.compositeRoutes).toEqual([{ id: 2, priority: 1 }])
    expect(vm.compositeRoutesLoading).toBe(false)
    wrapper.unmount()
  })

  it('rejects an old route load after close and reopen of the same group', async () => {
    let finishOld!: (value: unknown) => void
    listCompositeRoutes.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve }))
      .mockResolvedValueOnce([{ id: 3, priority: 1 }])
    const wrapper = mountView()
    await flushPromises()
    const vm = wrapper.vm as any
    const oldLoad = vm.handleCompositeRoutes(sourceGroup)
    vm.closeCompositeRoutesModal()
    await vm.handleCompositeRoutes(sourceGroup)
    finishOld([{ id: 1, priority: 1 }])
    await oldLoad
    expect(vm.compositeRoutes).toEqual([{ id: 3, priority: 1 }])
    wrapper.unmount()
  })

  it('restores composite detail fields and retains exact update/delete targets in the final main column', async () => {
    const route = { id: 77, public_model: 'model-77', match_type: 'exact', target_platform: 'openai', upstream_model: 'upstream-77', endpoint: 'any', priority: 7, enabled: false, notes: 'notes-77' }
    listCompositeRoutes.mockResolvedValue([route])
    vi.mocked(adminAPI.groups.updateCompositeRoute).mockResolvedValue(route as any)
    vi.mocked(adminAPI.groups.deleteCompositeRoute).mockResolvedValue(undefined)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const wrapper = mountView(true)
    await flushPromises()
    await (wrapper.vm as any).handleCompositeRoutes({ ...sourceGroup, platform: 'composite' })
    await flushPromises()
    const table = wrapper.findAllComponents(DataTable).find(table => table.props('columnOrderKey') === 'admin-group-composite-routes')!
    expect(table.props('columns').every(column => column.primary === true)).toBe(true)
    table.getComponent(ColumnSettings).vm.$emit('toggle', 'target')
    table.getComponent(ColumnSettings).vm.$emit('toggle', 'scope')
    table.getComponent(ColumnSettings).vm.$emit('toggle', 'actions')
    await flushPromises()
    wrapper.unmount()
    const restored = mountView(true)
    try {
      await flushPromises()
      await (restored.vm as any).handleCompositeRoutes({ ...sourceGroup, platform: 'composite' })
      await flushPromises()
      const records = restored.findAllComponents(DataTable).find(table => table.props('columnOrderKey') === 'admin-group-composite-routes')!
      expect(records.find('th[data-column-key="target"]').exists()).toBe(false)
      expect(records.findAll('tr[data-index="0"] td[data-column-key]').at(-1)?.attributes('data-column-key')).toBe('actions')
      await records.get('[data-test="toggle-details"]').trigger('click')
      let detail = records.get('.table-detail-row')
      expect(detail.text()).toContain('upstream-77')
      expect(detail.text()).toContain('admin.groups.compositeRoutes.priority')
      expect(detail.text()).toContain('7')
      expect(detail.find('button[title="common.edit"]').exists()).toBe(false)
      await records.get('tr[data-index="0"] td[data-column-key="actions"] button[title="common.edit"]').trigger('click')
      expect((restored.vm as any).compositeRouteForm.public_model).toBe('model-77')
      expect((restored.vm as any).compositeRouteEditingId).toBe(77)
      await restored.findAll('form').find(form => form.text().includes('admin.groups.compositeRoutes.editRoute'))!.trigger('submit')
      await flushPromises()
      expect(adminAPI.groups.updateCompositeRoute).toHaveBeenCalledWith(42, 77, expect.objectContaining({ public_model: 'model-77', upstream_model: 'upstream-77', priority: 7, enabled: false, notes: 'notes-77' }))
      if (!records.find('.table-detail-row').exists()) await records.get('[data-test="toggle-details"]').trigger('click')
      detail = records.get('.table-detail-row')
      await records.get('tr[data-index="0"] td[data-column-key="actions"] button[title="common.delete"]').trigger('click')
      const confirmation = restored.findAllComponents(ConfirmDialog).find(dialog => dialog.props('show'))!
      expect(confirmation.props('message')).toBe('admin.groups.compositeRoutes.deleteConfirm')
      expect(adminAPI.groups.deleteCompositeRoute).not.toHaveBeenCalled()
      confirmation.vm.$emit('confirm'); await flushPromises()
      expect(adminAPI.groups.deleteCompositeRoute).toHaveBeenCalledWith(42, 77)
      expect(localStorage.getItem('admin-group-composite-routes')).toBeTruthy()
      expect(localStorage.getItem('table-columns:groups:v1')).toBeNull()
    } finally { restored.unmount() }
  })

  it('windows 140 mobile composite routes in the original priority and ID order with every field', async () => {
    vi.stubGlobal('innerWidth', 390)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    vi.stubGlobal('innerHeight', 240)
    const routes = Array.from({ length: 140 }, (_, index) => ({ id: 140 - index, public_model: `model-${140 - index}`, match_type: 'exact', target_platform: 'openai', upstream_model: `upstream-${140 - index}`, endpoint: 'responses', priority: (140 - index) % 3, enabled: false, notes: '' }))
    listCompositeRoutes.mockResolvedValue(routes)
    const wrapper = mountView(true)
    try {
      await flushPromises()
      await (wrapper.vm as any).handleCompositeRoutes({ ...sourceGroup, platform: 'composite' })
      await flushPromises()
      const table = wrapper.findAllComponents(DataTable).find(table => table.props('columnOrderKey') === 'admin-group-composite-routes')!
      expect(table.props('data')).toHaveLength(140)
      expect(table.props('data').map(route => route.id)).toEqual([...routes].sort((a, b) => a.priority - b.priority || a.id - b.id).map(route => route.id))
      expect(table.props('rowKey')).toBe('id')
      expect(table.findAll('.table-record').length).toBeGreaterThan(0)
      expect(table.findAll('.table-record').length).toBeLessThan(40)
      const first = table.findAll('.table-record')[0]
      expect(first.findAll('[data-field]').map(field => field.attributes('data-field'))).toEqual(['public_model', 'target', 'scope', 'actions'])
      expect(first.text()).toContain('model-3')
      expect(first.text()).toContain('upstream-3')
      expect(first.text()).toContain('admin.accounts.status.inactive')
      expect(first.get('button[title="common.edit"]').exists()).toBe(true)
      expect(first.get('button[title="common.delete"]').exists()).toBe(true)
    } finally { wrapper.unmount() }
  })

  it('duplicates the selected group, reports success, and refreshes the list', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="group-duplicate"]').trigger('click')
    await flushPromises()

    expect(duplicateGroup).toHaveBeenCalledTimes(1)
    expect(duplicateGroup).toHaveBeenCalledWith(42)
    expect(showSuccess).toHaveBeenCalledWith('admin.groups.duplicateSuccess')
    expect(listGroups).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('hides advanced group actions in simple mode', async () => {
    authState.isSimpleMode = true
    const compositeGroup = { ...sourceGroup, platform: 'composite' }
    listGroups.mockResolvedValueOnce({ items: [compositeGroup], total: 1, page: 1, page_size: 20, pages: 1 })
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.find('[data-testid="group-duplicate"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="group-composite-routes"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="group-rate-multipliers"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="group-rpm-overrides"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ignores repeated clicks while the duplicate request is in flight', async () => {
    let resolveDuplicate!: (value: AdminGroup) => void
    duplicateGroup.mockImplementationOnce(
      () => new Promise<AdminGroup>((resolve) => { resolveDuplicate = resolve })
    )
    const wrapper = mountView()
    await flushPromises()

    const button = wrapper.get('[data-testid="group-duplicate"]')
    void button.trigger('click')
    void button.trigger('click')
    await wrapper.vm.$nextTick()

    expect(duplicateGroup).toHaveBeenCalledTimes(1)
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toBe('admin.groups.duplicating')

    resolveDuplicate({ ...sourceGroup, id: 43, name: 'Primary (Copy)', status: 'inactive' })
    await flushPromises()
    expect(wrapper.get('[data-testid="group-duplicate"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows the API error and restores the action when duplication fails', async () => {
    duplicateGroup.mockRejectedValueOnce(new Error('duplicate failed'))
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="group-duplicate"]').trigger('click')
    await flushPromises()

    expect(showError).toHaveBeenCalledWith('duplicate failed')
    expect(wrapper.get('[data-testid="group-duplicate"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('does not report a successful duplicate as failed when the refresh fails', async () => {
    listGroups
      .mockResolvedValueOnce({
        items: [sourceGroup],
        total: 1,
        page: 1,
        page_size: 20,
        pages: 1
      })
      .mockRejectedValueOnce(new Error('refresh failed'))
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('[data-testid="group-duplicate"]').trigger('click')
    await flushPromises()

    expect(showSuccess).toHaveBeenCalledWith('admin.groups.duplicateSuccess')
    expect(showError).toHaveBeenCalledWith('admin.groups.failedToLoad')
    expect(showError).not.toHaveBeenCalledWith('admin.groups.duplicateFailed')
    wrapper.unmount()
  })

  it('shows the standardized API message when updating a group fails', async () => {
    updateGroup.mockRejectedValueOnce({
      status: 409,
      code: 409,
      message: 'group name already exists',
      reason: 'GROUP_EXISTS'
    })
    const wrapper = mountView()
    await flushPromises()

    const editButton = wrapper.findAll('button').find((button) => button.text() === 'common.edit')
    expect(editButton).toBeTruthy()
    await editButton!.trigger('click')
    await flushPromises()
    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()

    expect(updateGroup).toHaveBeenCalledTimes(1)
    expect(showError).toHaveBeenCalledWith('group name already exists')
    wrapper.unmount()
  })

  async function openCreate() {
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid="groups-create-btn"]').trigger('click')
    return { wrapper, form: wrapper.get('#create-group-form'), platform: wrapper.getComponent('[data-testid="create-group-platform"]') }
  }

  async function openEdit(group: object) {
    listGroups.mockResolvedValue({ items: [group], total: 1, page: 1, page_size: 20, pages: 1 })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click')
    await flushPromises()
    return { wrapper, form: wrapper.get('#edit-group-form') }
  }

  it.each(['create', 'edit'])('validates and saves the displayed model allowlist on %s', async mode => {
    const create = vi.mocked(adminAPI.groups.create)
    getModelAllowlistCandidates.mockResolvedValue(['first', 'second'])
    const { wrapper, form } = mode === 'create' ? await openCreate() : await openEdit({
      ...sourceGroup, model_allowlist: { enabled: true, models: ['first'] },
    })
    try {
      await flushPromises()
      const editor = wrapper.getComponent(ModelAllowlistEditor)
      if (mode === 'create') {
        await form.get('[data-testid="group-form-name"]').setValue('Allowlist')
        await editor.get('[role="switch"]').trigger('click')
      }
      const boxes = editor.findAll<HTMLInputElement>('label > input[type="checkbox"]')
      expect(boxes.map(box => box.element.checked)).toEqual([true, mode === 'create'])
      for (const box of boxes) await box.setValue(false)
      await form.trigger('submit')
      expect(showError).toHaveBeenCalledWith('admin.groups.modelAllowlist.emptySelectionError')
      expect(create).not.toHaveBeenCalled()
      expect(updateGroup).not.toHaveBeenCalled()

      await boxes[1].setValue(true)
      const input = editor.get('input[type="text"]')
      await input.setValue('  gpt-*-codex  ')
      await input.trigger('keydown.enter')
      await editor.findAll('[aria-label="admin.groups.modelAllowlist.moveUp"]')[2].trigger('click')
      await form.trigger('submit')
      await flushPromises()
      const payload = expect.objectContaining({ model_allowlist: { enabled: true, models: ['gpt-*-codex', 'second'] } })
      if (mode === 'create') expect(create).toHaveBeenCalledWith(payload)
      else expect(updateGroup).toHaveBeenCalledWith(sourceGroup.id, payload)
    } finally {
      wrapper.unmount()
    }
  })

  it('blocks an empty publication policy and creates only the wildcard rule, without expanding its matches', async () => {
    getModelAllowlistCandidates.mockResolvedValue(['astra', 'luna-chat', 'luna-next'])
    const { wrapper, form } = await openCreate()
    try {
      await flushPromises()
      await form.get('[data-testid="group-form-name"]').setValue('Public models')
      const editor = wrapper.getComponent(ModelAllowlistEditor)
      await editor.get('[aria-label="admin.groups.modelAllowlist.title"]').trigger('click')
      await editor.findAll('fieldset button').find(button => button.text() === 'admin.groups.modelAllowlist.clearAll')!.trigger('click')
      await form.trigger('submit')
      await flushPromises()
      expect(adminAPI.groups.create).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.groups.modelAllowlist.emptySelectionError')
      expect(form.get<HTMLDetailsElement>('[data-section="models"]').element.open).toBe(true)
      const entry = editor.get('[aria-label="admin.groups.modelAllowlist.customPlaceholder"]')
      await entry.setValue('luna-*')
      await entry.trigger('keydown.enter')
      await form.trigger('submit')
      await flushPromises()
      expect(adminAPI.groups.create).toHaveBeenCalledTimes(1)
      expect(adminAPI.groups.create).toHaveBeenCalledWith(expect.objectContaining({
        model_allowlist: { enabled: true, models: ['luna-*'] },
      }))
    } finally { wrapper.unmount() }
  })

  it('can search, clear and save a subset of the saved rules without candidates', async () => {
    getModelAllowlistCandidates.mockRejectedValue(new Error('candidate list unavailable'))
    const { wrapper, form } = await openEdit({
      ...sourceGroup, model_allowlist: { enabled: true, models: ['astra', 'luna-*'] },
    })
    try {
      const editor = wrapper.getComponent(ModelAllowlistEditor)
      expect(editor.text()).toContain('admin.groups.modelAllowlist.unavailable')
      const search = editor.get('[aria-label="admin.groups.modelAllowlist.search"]')
      await search.setValue('LUNA')
      const enter = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' })
      expect(search.element.dispatchEvent(enter)).toBe(false)
      await editor.findAll('fieldset button').find(button => button.text() === 'admin.groups.modelAllowlist.clearAll')!.trigger('click')
      await form.trigger('submit')
      await flushPromises()
      expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({
        model_allowlist: { enabled: true, models: ['astra'] },
      }))
    } finally { wrapper.unmount() }
  })

  it('retries the same group without undoing edits made during the request', async () => {
    let finish!: (models: string[]) => void
    getModelAllowlistCandidates.mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const { wrapper, form } = await openEdit({
      ...sourceGroup, model_allowlist: { enabled: true, models: ['astra', 'luna-*'] },
    })
    try {
      const editor = wrapper.getComponent(ModelAllowlistEditor)
      await editor.get('[role="status"] + button').trigger('click')
      expect(getModelAllowlistCandidates).toHaveBeenCalledTimes(2)
      expect(getModelAllowlistCandidates).toHaveBeenLastCalledWith(42, 'openai')
      expect(editor.get('[role="status"]').text()).toBe('admin.groups.modelAllowlist.loading')
      await editor.get('input[type=checkbox]').setValue(false)
      finish(['ASTRA', 'luna-chat', 'luna-next'])
      await flushPromises()
      expect(editor.find('[role="status"]').exists()).toBe(false)
      expect(editor.findAll('input[type=checkbox]')).toHaveLength(4)
      await form.trigger('submit')
      await flushPromises()
      expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({
        model_allowlist: { enabled: true, models: ['luna-*'] },
      }))
    } finally { wrapper.unmount() }
  })

  it('creates an 8K price, previews the multiplier and starts the next group without a price', async () => {
    const { wrapper, form, platform } = await openCreate()
    try {
      await form.get('[data-testid="group-form-name"]').setValue('Images')
      platform.vm.$emit('update:modelValue', 'gemini')
      await flushPromises()
      const price = form.get<HTMLInputElement>('[name="image_price_8k"]')
      expect(price.element.value).toBe('')
      expect(price.element.placeholder).toBe('')
      const preview = form.get('[data-section="media"] dl')
      expect(preview.text()).not.toContain('8K')
      await form.get('[data-testid="group-form-multiplier"]').setValue('2')
      await price.setValue('0.45')
      expect(preview.text()).toContain('8K$0.9')
      await form.trigger('submit')
      await flushPromises()
      expect(adminAPI.groups.create).toHaveBeenCalledWith(expect.objectContaining({ image_price_8k: 0.45 }))
      await wrapper.get('[data-testid="groups-create-btn"]').trigger('click')
      wrapper.getComponent('[data-testid="create-group-platform"]').vm.$emit('update:modelValue', 'gemini')
      await flushPromises()
      expect(wrapper.get<HTMLInputElement>('[name="image_price_8k"]').element.value).toBe('')
    } finally { wrapper.unmount() }
  })

  it.each([['', -1], ['0', 0]] as const)('edits a saved 8K price to "%s" without changing 4K', async (input, saved) => {
    const { wrapper, form } = await openEdit({ ...sourceGroup, image_price_4k: 0.2, image_price_8k: 0.4 })
    try {
      const price = form.get<HTMLInputElement>('[name="image_price_8k"]')
      expect(price.element.value).toBe('0.4')
      await price.setValue(input)
      const preview = form.get('[data-section="media"] dl')
      expect(preview.text().includes('8K')).toBe(input === '0')
      await form.trigger('submit')
      await flushPromises()
      expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({ image_price_4k: 0.2, image_price_8k: saved }))
    } finally { wrapper.unmount() }
  })

  it('keeps the model allowlist out of both simple mode dialogs', async () => {
    authState.isSimpleMode = true
    const create = await openCreate()
    expect(create.wrapper.findComponent(ModelAllowlistEditor).exists()).toBe(false)
    create.wrapper.unmount()
    const edit = await openEdit(sourceGroup)
    expect(edit.wrapper.findComponent(ModelAllowlistEditor).exists()).toBe(false)
    edit.wrapper.unmount()
    expect(getModelAllowlistCandidates).not.toHaveBeenCalled()
  })

  it('creates DeepSeek tool overrides in billing units only for the selected platform', async () => {
    const { wrapper, form, platform } = await openCreate()
    const toolInputs = () => form.findAll<HTMLInputElement>('input[name^="deepseek-tools-"]')
    expect(toolInputs()).toHaveLength(0)
    platform.vm.$emit('update:modelValue', 'deepseek')
    await flushPromises()
    expect(toolInputs().map(input => input.attributes('placeholder'))).toEqual(['0.75', '0.75', '0.225', '0.45', '0.116'])
    expect(toolInputs().every(input => input.element.value === '')).toBe(true)
    await form.get('[data-testid="group-form-name"]').setValue('Tools')
    await toolInputs()[0].setValue('2')
    await toolInputs()[1].setValue('0')
    expect(wrapper.findAllComponents(PricingEntryCard)).toHaveLength(0)
    platform.vm.$emit('update:modelValue', 'openai')
    await flushPromises()
    expect(toolInputs()).toHaveLength(0)
    platform.vm.$emit('update:modelValue', 'deepseek')
    await flushPromises()
    await form.trigger('submit')
    await flushPromises()
    const payload = vi.mocked(adminAPI.groups.create).mock.lastCall![0]
    expect(payload.model_pricing?.map(entry => [entry.models, entry.per_request_price])).toEqual([
      [['deepseek-tools-search'], 2 / 1000], [['deepseek-tools-fetch'], 0],
    ])
    expect(payload.model_pricing?.every(entry => entry.platform === 'deepseek' && entry.billing_mode === 'per_request')).toBe(true)
    wrapper.unmount()
  })

  it('loads DeepSeek prices in list units and clears one tool without changing a shared model price', async () => {
    const rows = [
      { models: ['deepseek-tools-search', 'shared-model'], per_request_price: 0.002 },
      { models: ['deepseek-tools-fetch'], per_request_price: 0 },
      { models: ['deepseek-tools-ocr'], per_request_price: 0.0035 },
      { models: ['deepseek-tools-tts'], per_request_price: 0.00045 },
      { models: ['deepseek-tools-asr'], per_request_price: 0.116 / 3600 },
    ].map(row => ({ ...row, platform: 'deepseek', billing_mode: 'per_request', intervals: [] }))
    const wildcard = { platform: 'deepseek', models: ['deepseek-*'], billing_mode: 'token', input_price: 0.000001, intervals: [] }
    const group = { ...sourceGroup, platform: 'deepseek', model_pricing: [...rows, wildcard] }
    const { wrapper, form } = await openEdit(group)
    const inputs = form.findAll<HTMLInputElement>('input[name^="deepseek-tools-"]')
    expect(inputs.map(input => input.element.value)).toEqual(['2', '0', '3.5', '4.5', '0.116'])
    const cards = wrapper.findAllComponents(PricingEntryCard)
    expect(cards.map(card => card.props('entry').models)).toEqual([['shared-model'], ['deepseek-*']])
    cards[0].vm.$emit('update', { ...cards[0].props('entry'), models: ['shared-model', 'deepseek-tools-search'] })
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('admin.groups.deepseekToolPricing.conflict')
    await inputs[0].setValue('')
    await inputs[4].setValue('0.72')
    await form.trigger('submit')
    await flushPromises()
    const saved = vi.mocked(adminAPI.groups.update).mock.lastCall![1].model_pricing
    expect(saved).toContainEqual(expect.objectContaining(wildcard))
    expect(saved?.filter(entry => entry.billing_mode === 'per_request').map(entry => [entry.models, entry.per_request_price])).toEqual([
      [['shared-model'], 0.002], [['deepseek-tools-fetch'], 0], [['deepseek-tools-ocr'], 0.0035],
      [['deepseek-tools-tts'], 0.00045], [['deepseek-tools-asr'], 0.72 / 3600],
    ])
    wrapper.unmount()
  })

  it('saves only the active pricing rule after switching platforms during creation', async () => {
    const { wrapper, form, platform } = await openCreate()
    await form.get('[data-testid="group-form-name"]').setValue('Switch')
    platform.vm.$emit('update:modelValue', 'deepseek')
    await flushPromises()
    await form.get('[name="deepseek-tools-tts"]').setValue('3')
    platform.vm.$emit('update:modelValue', 'openai')
    await flushPromises()
    await form.findAll('button').find(button => button.text() === 'admin.groups.modelPricing.add')!.trigger('click')
    const card = wrapper.getComponent(PricingEntryCard)
    card.vm.$emit('update', { ...card.props('entry'), models: ['deepseek-tools-t*'], billing_mode: 'per_request', per_request_price: 0.002 })
    platform.vm.$emit('update:modelValue', 'deepseek')
    await flushPromises()
    expect(form.get<HTMLInputElement>('[name="deepseek-tools-tts"]').element.disabled).toBe(true)
    await form.trigger('submit')
    await flushPromises()
    expect(vi.mocked(adminAPI.groups.create).mock.lastCall![0].model_pricing).toEqual([
      expect.objectContaining({ models: ['deepseek-tools-t*'], per_request_price: 0.002 }),
    ])
    wrapper.unmount()
  })

  it('retains free and custom tool prices when renaming a composite group and adding a rule', async () => {
    const rows = [
      { platform: 'deepseek', models: ['deepseek-tools-search'], billing_mode: 'per_request', per_request_price: 0 },
      { platform: 'composite', models: ['deepseek-tools-ocr'], billing_mode: 'per_request', per_request_price: 0.003 },
    ]
    const group = { ...sourceGroup, platform: 'composite', model_pricing: rows }
    const { wrapper, form } = await openEdit(group)
    await form.get('[data-testid="edit-group-form-name"]').setValue('Renamed composite')
    await form.findAll('button').find(button => button.text() === 'admin.groups.modelPricing.add')!.trigger('click')
    const card = wrapper.findAllComponents(PricingEntryCard)[2]
    card.vm.$emit('update', { ...card.props('entry'), models: ['deepseek-tools-tts'], billing_mode: 'per_request', per_request_price: 0.004 })
    await form.trigger('submit')
    await flushPromises()
    const saved = vi.mocked(adminAPI.groups.update).mock.lastCall![1]
    expect(saved.name).toBe('Renamed composite')
    expect(saved.model_pricing).toEqual([
      ...rows.map(row => expect.objectContaining(row)),
      expect.objectContaining({ platform: 'composite', models: ['deepseek-tools-tts'], per_request_price: 0.004 }),
    ])
    wrapper.unmount()
  })

  it('removes DeepSeek-only wildcard models on submission after switching to OpenAI', async () => {
    const { wrapper, form, platform } = await openCreate()
    await form.get('[data-testid="group-form-name"]').setValue('Switched')
    platform.vm.$emit('update:modelValue', 'deepseek')
    await flushPromises()
    await form.findAll('button').find(button => button.text() === 'admin.groups.modelPricing.add')!.trigger('click')
    const card = wrapper.getComponent(PricingEntryCard)
    card.vm.$emit('update', { ...card.props('entry'), models: ['deepseek-tools-*', 'shared'], billing_mode: 'per_request', per_request_price: 0.002 })
    platform.vm.$emit('update:modelValue', 'openai')
    await flushPromises()
    await form.trigger('submit')
    await flushPromises()
    expect(vi.mocked(adminAPI.groups.create).mock.lastCall![0].model_pricing).toEqual([
      expect.objectContaining({ platform: 'openai', models: ['shared'], per_request_price: 0.002 }),
    ])
    wrapper.unmount()
  })

  it('loads, edits, and saves custom reasoning multipliers for group pricing', async () => {
    const group = {
      ...sourceGroup,
      model_pricing: [{
        platform: 'openai', models: ['example-model'], billing_mode: 'token',
        input_price: 3e-6, output_price: 15e-6, cache_write_price: null, cache_read_price: null,
        image_input_price: null, image_output_price: null, per_request_price: null,
        reasoning_effort_multipliers: { high: 1.5, max: 3 }, intervals: [], time_pricing: null,
      }],
    }
    listGroups.mockResolvedValue({ items: [group], total: 1, page: 1, page_size: 20, pages: 1 })
    updateGroup.mockResolvedValue(group)
    const wrapper = mountView()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click')
    await flushPromises()

    expect(wrapper.get<HTMLInputElement>('[data-reasoning-effort="high"]').element.value).toBe('1.5')
    await wrapper.get('[data-reasoning-effort="high"]').setValue('0.5')
    await wrapper.get('[data-reasoning-effort="max"]').setValue('')
    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()
    expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({
      model_pricing: [expect.objectContaining({ reasoning_effort_multipliers: { high: 0.5 } })],
    }))
    wrapper.unmount()
  })

  it('blocks saving an invalid group reasoning multiplier and allows clearing it', async () => {
    const group = {
      ...sourceGroup,
      model_pricing: [{
        platform: 'openai', models: ['example-model'], billing_mode: 'token',
        input_price: 3e-6, output_price: 15e-6, cache_write_price: null, cache_read_price: null,
        image_input_price: null, image_output_price: null, per_request_price: null,
        reasoning_effort_multipliers: { high: 1.5 }, intervals: [], time_pricing: null,
      }],
    }
    listGroups.mockResolvedValue({ items: [group], total: 1, page: 1, page_size: 20, pages: 1 })
    updateGroup.mockResolvedValue(group)
    const wrapper = mountView()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click')
    await flushPromises()

    await wrapper.get('[data-reasoning-effort="high"]').setValue('0')
    await wrapper.get('#edit-group-form').trigger('submit')
    expect(updateGroup).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith(expect.stringContaining('reasoningEffortMultiplierPositive'))

    await wrapper.get('[data-testid="reasoning-effort-multipliers"] button').trigger('click')
    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()
    expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({
      model_pricing: [expect.objectContaining({ reasoning_effort_multipliers: null })],
    }))
    wrapper.unmount()
  })

  it('updates manifest controls immediately and submits the displayed selection', async () => {
    vi.useFakeTimers()
    vi.mocked(adminAPI.accounts.list).mockResolvedValue({
      items: [{ id: 5, name: 'Manifest account' }]
    } as never)
    updateGroup.mockResolvedValue(sourceGroup)
    const wrapper = mountView()
    try {
      await flushPromises()
      const editButton = wrapper.findAll('button').find((button) => button.text() === 'common.edit')!
      await editButton.trigger('click')
      await flushPromises()

      const manifest = wrapper.getComponent(CodexManifestAccountsField)
      expect(manifest.props('modelValue')).toEqual({
        enabled: false, account_ids: [], fallback_to_scheduler: false, keep_hidden_auto_modes: false,
      })
      const toggle = wrapper.get('[data-testid="codex-manifest-toggle"]')
      await toggle.trigger('click')
      expect(toggle.attributes('aria-checked')).toBe('true')
      const search = wrapper.get('[data-testid="codex-manifest-search"]')
      await search.trigger('focus')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      expect(adminAPI.accounts.list).toHaveBeenCalledWith(
        1, 20, { search: '', platform: 'openai', group: '42' }, expect.anything()
      )
      await wrapper.get('[data-testid="codex-manifest-dropdown"] button').trigger('click')
      expect(wrapper.get('[data-testid="codex-manifest-selected-tags"]').text()).toContain('Manifest account')
      expect(manifest.props('modelValue')).toEqual({
        enabled: true, account_ids: [5], fallback_to_scheduler: false, keep_hidden_auto_modes: false,
      })

      await wrapper.get('[aria-label="remove account 5"]').trigger('click')
      expect(wrapper.find('[data-testid="codex-manifest-selected-tags"]').exists()).toBe(false)
      await wrapper.get('#edit-group-form').trigger('submit')
      expect(updateGroup).not.toHaveBeenCalled()
      expect(wrapper.find('[data-testid="codex-manifest-validation-error"]').exists()).toBe(true)

      await search.trigger('focus')
      await wrapper.get('[data-testid="codex-manifest-dropdown"] button').trigger('click')
      expect(wrapper.get('[data-testid="codex-manifest-selected-tags"]').text()).toContain('Manifest account')
      const fallback = wrapper.get('[data-testid="codex-manifest-fallback-toggle"]')
      await fallback.trigger('click')
      expect(fallback.attributes('aria-checked')).toBe('true')
      await fallback.trigger('click')
      expect(fallback.attributes('aria-checked')).toBe('false')
      await fallback.trigger('click')

      await toggle.trigger('click')
      expect(wrapper.find('[data-testid="codex-manifest-search"]').exists()).toBe(false)
      await toggle.trigger('click')
      expect(wrapper.get('[data-testid="codex-manifest-selected-tags"]').text()).toContain('Manifest account')
      await wrapper.get('#edit-group-form').trigger('submit')
      await flushPromises()
      expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({
        codex_models_manifest_config: {
          enabled: true, account_ids: [5], fallback_to_scheduler: true, keep_hidden_auto_modes: false
        }
      }))

      // Reopening reads the saved group afresh, without retaining the prior draft.
      await editButton.trigger('click')
      await flushPromises()
      expect(wrapper.get('[data-testid="codex-manifest-toggle"]').attributes('aria-checked')).toBe('false')
      expect(wrapper.find('[data-testid="codex-manifest-search"]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

})
