import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, ChannelModelPricing } from '@/api/admin/channels'
import { clickButton, mountChannelView, platformCheckbox, type View } from './channelViewTestUtils'

const api = vi.hoisted(() => ({
  channels: { list: vi.fn(), getById: vi.fn(), update: vi.fn(), remove: vi.fn(), create: vi.fn() },
  groups: { getAll: vi.fn() },
  settings: { getWebSearchEmulationConfig: vi.fn() },
  accounts: { getById: vi.fn(), list: vi.fn() },
}))
const app = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: api }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 41 }, isAdmin: true }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string, params?: { name?: string }) => params?.name ? `${key} ${params.name}` : key }),
}))

function channel(): Channel {
  const price: ChannelModelPricing = {
    platform: 'openai', models: ['example'], billing_mode: 'token',
    input_price: 0.000002, output_price: null, cache_write_price: 0, cache_write_12h_price: 0.000001,
    cache_read_price: null, image_input_price: null, image_output_price: 0.000003, per_request_price: null,
    ultrafast_multiplier: 1.25, reasoning_effort_multipliers: { high: 2 }, intervals: [],
    time_pricing: { timezone: 'UTC', weekdays_only: true, periods: [{ start_time: '08:00:00', end_time: '10:00:00', multiplier: 2.5 }] },
  }
  return {
    id: 7, name: 'Example', description: 'Description', status: 'active', billing_model_source: 'response_model',
    features_config: { future: { keep: 1 }, bedrock_cc_compat: true, expose_response_model: true, web_search_emulation: { openai: true } },
    group_ids: [1, 2], restrict_models: true, model_mapping: { openai: { alias: 'example' } }, model_pricing: [price],
    account_stats_pricing_rules: [{ name: 'A', account_ids: [40], group_ids: [1], pricing: [price] }],
    apply_pricing_to_account_stats: false, created_at: '', updated_at: '',
  }
}
const groups = [
  { id: 1, name: 'own', platform: 'openai' }, { id: 2, name: 'Claude', platform: 'anthropic' },
  { id: 3, name: 'occupied', platform: 'openai' }, { id: 4, name: 'shared', platform: 'composite' },
]

let wrapper: View
let row: Channel
function mount(query = {}) {
  wrapper = mountChannelView({ BaseDialog: false, Select: false, teleport: true, NewFeatureBadge: true }, query, document.body)
  return flushPromises()
}
async function submit() {
  await wrapper.get('#channel-form').trigger('submit')
  await flushPromises()
}
function pendingStatusChange() {
  let finish!: (channel: Channel) => void
  api.channels.update.mockReturnValueOnce(new Promise<Channel>(resolve => { finish = resolve }))
  return finish
}
const tab = (value: string) => wrapper.get(`[data-testid="channel-tab-${value}"]`)
const group = (id: number) => wrapper.get<HTMLInputElement>(`[data-tab="openai"] [data-field="groups"] input[value="${id}"]`)

beforeEach(() => {
  vi.resetAllMocks()
  row = channel()
  api.channels.list.mockImplementation(async (_page, size) => ({
    items: size === 1000 ? [row, { id: 8, group_ids: [3], name: 'Other' }] : [row], total: 1,
  }))
  api.channels.getById.mockResolvedValue(row)
  api.groups.getAll.mockResolvedValue(groups)
  api.settings.getWebSearchEmulationConfig.mockResolvedValue({ enabled: true, providers: [{}] })
  api.accounts.getById.mockRejectedValue(new Error('missing'))
  api.accounts.list.mockResolvedValue({ items: [{ id: 40, name: 'Old' }, { id: 42, name: 'New' }] })
})
afterEach(() => {
  wrapper.unmount()
  document.body.replaceChildren()
  vi.useRealTimers()
})

describe('channel workflows', () => {
  it('opens deep links on demand, navigates with the keyboard and round-trips channel and stats pricing separately', async () => {
    await mount({ edit_channel: '7' })
    expect(api.channels.getById).toHaveBeenCalledWith(7)
    expect(api.accounts.getById).not.toHaveBeenCalled()
    expect(wrapper.find('[data-tab="openai"]').exists()).toBe(false)
    await tab('basic').trigger('keydown', { key: 'End' })
    await flushPromises()
    expect(document.activeElement).toBe(tab('openai').element)
    expect(api.accounts.getById).toHaveBeenCalledWith(40)
    expect(wrapper.get('[data-field="rules"]').text()).toContain('#40')
    expect(group(1).element.checked).toBe(true)
    expect(group(1).element.disabled).toBe(false)
    expect(group(3).element.disabled).toBe(true)
    expect(wrapper.text()).toContain('Other')
    await group(4).setValue(true)
    await tab('anthropic').trigger('click')
    await wrapper.get('[data-tab="anthropic"] input[value="4"]').setValue(true)
    await submit()
    expect(api.channels.update).toHaveBeenCalledOnce()
    const [id, request] = api.channels.update.mock.calls[0]
    expect(id).toBe(7)
    expect(request.group_ids).toEqual([2, 4, 1])
    expect(request).toMatchObject({
      status: 'active', model_mapping: row.model_mapping, restrict_models: true, billing_model_source: 'response_model',
      features_config: row.features_config, apply_pricing_to_account_stats: false, model_pricing: row.model_pricing,
    })
    const [rule] = request.account_stats_pricing_rules
    expect(rule).toMatchObject({ name: 'A', group_ids: [1], account_ids: [40] })
    expect(rule.pricing[0]).toMatchObject({ time_pricing: null, cache_write_price: 0, input_price: 0.000002, reasoning_effort_multipliers: { high: 2 } })
    expect(rule.pricing[0]).not.toHaveProperty('ultrafast_multiplier')
  })

  it('selects accounts with Enter, closes only the popup with Escape, then returns focus to the edit action', async () => {
    await mount()
    const edit = wrapper.get<HTMLButtonElement>('[title="common.edit"]')
    edit.element.focus()
    await edit.trigger('click')
    await flushPromises()
    await tab('openai').trigger('click')
    const picker = wrapper.get('[data-field="rules"] button[aria-haspopup="listbox"]')
    await picker.trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(api.accounts.list).toHaveBeenCalledWith(1, 20, { platform: 'openai', search: '' }, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('[role="option"]').attributes('aria-disabled')).toBe('true')
    await wrapper.get('[role="combobox"]').trigger('keydown', { key: 'Enter' })
    expect(wrapper.get('[data-field="rules"]').text()).toContain('New #42')
    expect(api.channels.update).not.toHaveBeenCalled()
    await picker.trigger('click')
    await flushPromises()
    await wrapper.get('[role="combobox"]').trigger('keydown', { key: 'Escape' })
    expect(document.activeElement).toBe(picker.element)
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    await picker.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('#channel-form').exists()).toBe(false)
    expect(document.activeElement).toBe(edit.element)
  })

  it('keeps the failed group lookup from submitting an incomplete update and retries without reopening', async () => {
    api.groups.getAll.mockRejectedValueOnce(new Error('offline'))
    await mount()
    expect(api.groups.getAll).not.toHaveBeenCalled()
    expect(api.settings.getWebSearchEmulationConfig).not.toHaveBeenCalled()
    await clickButton(wrapper, 'common.edit')
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.groups.failedToLoad')
    expect(wrapper.get('[form="channel-form"]').attributes('disabled')).toBeDefined()
    await clickButton(wrapper, 'common.retry')
    await submit()
    expect(api.channels.update.mock.calls[0][1].group_ids.sort()).toEqual([1, 2])
  })

  it.each([
    ['empty models', { models: [] }, 'emptyModelsInPricing'],
    ['overlapping models', { models: ['Foo*', 'foo-test'] }, 'modelConflict'],
    ['missing request price', { billing_mode: 'per_request' }, 'perRequestPriceRequired'],
    ['missing image price', { billing_mode: 'image' }, 'perRequestPriceRequired'],
    ['invalid multiplier', { ultrafast_multiplier: 0 }, 'multiplierPositive'],
    ['invalid timezone', { time_pricing: { timezone: 'invalid', periods: [{ multiplier: 1 }] } }, 'timePricingValidation.timezone'],
  ] as const)('reveals unvisited invalid pricing for %s', async (_, patch, error) => {
    Object.assign(row.model_pricing[0], patch)
    await mount({ edit_channel: 7 })
    await submit()
    expect(app.showError).toHaveBeenCalledWith(expect.stringContaining(error))
    expect(tab('openai').attributes('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(wrapper.get('[data-field="pricing"]').element)
    expect(api.channels.update).not.toHaveBeenCalled()
  })

  it('edits mappings in place, keeps disabled platform data and validates only enabled sections', async () => {
    await mount({ edit_channel: 7 })
    await tab('openai').trigger('click')
    await wrapper.get('[data-field="mapping"] button').trigger('click')
    const sources = wrapper.findAll('[placeholder="admin.channels.form.mappingSource"]')
    await sources[1].setValue('ALIAS')
    await submit()
    expect(app.showError).toHaveBeenCalledWith('admin.channels.mappingConflict')
    expect(api.channels.update).not.toHaveBeenCalled()
    await tab('basic').trigger('click')
    await platformCheckbox(wrapper, 'openai').setValue(false)
    await platformCheckbox(wrapper, 'openai').setValue(true)
    await tab('openai').trigger('click')
    expect(wrapper.findAll<HTMLInputElement>('[placeholder="admin.channels.form.mappingSource"]')[1].element.value).toBe('ALIAS')
    await tab('basic').trigger('click')
    await platformCheckbox(wrapper, 'openai').setValue(false)
    await submit()
    expect(api.channels.update.mock.calls[0][1]).toMatchObject({
      group_ids: [2], model_mapping: {}, model_pricing: [], account_stats_pricing_rules: [],
      features_config: { web_search_emulation: { openai: false }, bedrock_cc_compat: true },
    })
  })

  it('focuses the missing name from another platform and preserves form input after save failure', async () => {
    await mount({ edit_channel: 7 })
    const name = wrapper.get('[data-field="name"]')
    await name.setValue('  ')
    await tab('openai').trigger('click')
    await submit()
    expect(document.activeElement).toBe(name.element)
    expect(api.channels.update).not.toHaveBeenCalled()
    await name.setValue('Retained')
    api.channels.update.mockRejectedValueOnce({ message: 'Retry save' })
    await submit()
    expect(app.showError).toHaveBeenCalledWith('Retry save')
    expect(wrapper.get<HTMLInputElement>('[data-field="name"]').element.value).toBe('Retained')
    await submit()
    expect(api.channels.update).toHaveBeenCalledTimes(2)
    expect(wrapper.find('#channel-form').exists()).toBe(false)
  })

  it.each([['', ''], ['   ', ''], ['  New description  ', 'New description']])(
    'submits the edited channel description including explicit clears (%j)', async (value, expected) => {
      await mount()
      await clickButton(wrapper, 'common.edit')
      const description = wrapper.get<HTMLTextAreaElement>('textarea[placeholder="admin.channels.form.descriptionPlaceholder"]')
      expect(description.element.value).toBe(row.description)
      await description.setValue(value)
      await submit()
      expect(app.showError).not.toHaveBeenCalled()
      expect(api.channels.update).toHaveBeenCalledOnce()
      expect(api.channels.update.mock.calls[0][1]).toHaveProperty('description', expected)
    }
  )

  it('edits the prices and version returned together by a quick status change', async () => {
    row.updated_at = '2026-12-23T12:01:02.123456Z'
    const saved: Channel = {
      ...row, status: 'disabled', updated_at: '2026-12-23T12:01:02.123457Z',
      model_pricing: [{ ...row.model_pricing[0], input_price: 7e-6 }],
    }
    api.channels.update.mockResolvedValueOnce(saved)
    await mount()
    await wrapper.get('[data-row="7"] [role="switch"]').trigger('click')
    await flushPromises()
    await clickButton(wrapper, 'common.edit')
    await submit()
    expect(api.channels.update.mock.calls[1][1]).toMatchObject({
      status: 'disabled', expected_updated_at: saved.updated_at, model_pricing: saved.model_pricing,
    })
  })

  it('ignores a late status response after a refresh replaced the same channel', async () => {
    const finish = pendingStatusChange()
    await mount()
    await wrapper.get('[data-row="7"] [role="switch"]').trigger('click')
    const late: Channel = { ...row, status: 'disabled', updated_at: '2026-12-23T12:01:02.123457Z' }
    row = { ...row, name: 'Refreshed', updated_at: '2026-12-23T12:01:02.123458Z' }
    await wrapper.get('[title="common.refresh"]').trigger('click')
    await flushPromises()
    finish(late)
    await flushPromises()
    await clickButton(wrapper, 'common.edit')
    await submit()
    expect(api.channels.update.mock.calls[1][1]).toMatchObject({
      name: 'Refreshed', status: 'active', expected_updated_at: row.updated_at,
    })
  })

  it('debounces searches, resets selection, and serializes quick status changes under a filter', async () => {
    await mount({ edit_channel: 'bad' })
    expect(api.channels.getById).not.toHaveBeenCalled()
    vi.useFakeTimers()
    await wrapper.get('[data-row-select="7"]').setValue(true)
    const search = wrapper.get('[type="search"]')
    await search.setValue('Ex')
    await search.setValue('Example')
    expect(wrapper.find('[data-testid="channel-bulk-actions"]').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(299)
    expect(api.channels.list).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1)
    expect(api.channels.list).toHaveBeenLastCalledWith(1, 50, { search: 'Example', status: undefined, sort_by: 'created_at', sort_order: 'desc' }, expect.anything())
    await wrapper.get('select').setValue('active')
    await flushPromises()
    const finish = pendingStatusChange()
    const toggle = wrapper.get('[data-row="7"] [role="switch"]')
    await toggle.trigger('click')
    await toggle.trigger('click')
    expect(api.channels.update).toHaveBeenCalledOnce()
    expect(api.channels.update).toHaveBeenCalledWith(7, { status: 'disabled' })
    finish({ ...row, status: 'disabled', updated_at: '2026-12-23T12:01:02.123457Z' })
    await flushPromises()
    expect(api.channels.list).toHaveBeenCalledTimes(4)
  })
})
