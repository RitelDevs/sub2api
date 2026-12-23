import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import UsageTable from '../UsageTable.vue'
import { serverLatency } from './fixtures/serverLatency'

const app = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

const row = {
  ...serverLatency, request_id: 'client-id', upstream_request_id: 'provider-id',
  input_tokens: 100, image_input_tokens: 40, output_tokens: 20, image_output_tokens: 15,
  input_cost: 0.0006, image_input_cost: 0.0008, output_cost: 0.00015, image_output_cost: 0.0006,
  image_count: 1, billing_mode: 'token', actual_cost: 0.00215, total_cost: 0.00215,
  cache_creation_tokens: 12, cache_creation_5m_tokens: 5, cache_creation_1h_tokens: 7,
  cache_ttl_overridden: true, cache_read_tokens: 8,
}
const columns = [
  { key: 'tokens', label: 'Tokens', primary: true },
  { key: 'cost', label: 'Cost', primary: true, sortable: true },
]
const global = { stubs: { UsageTimingDialog: true, Icon: true, Teleport: true } }
const wrappers: ReturnType<typeof mount>[] = []
function render(data = [row]) {
  const wrapper = mount(UsageTable, { props: { data, columns }, global })
  wrappers.push(wrapper)
  return wrapper
}

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('UsageTable details through DataTable', () => {
  it('keeps the desktop panel open across the hover gap and switches rows and kinds exclusively', async () => {
    vi.useFakeTimers()
    const wrapper = render([row, { ...row, id: 98, actual_cost: 1.23 }])
    const tokens = wrapper.get('button[aria-label="usage.tokenDetails"]')
    const cost = wrapper.get('tr[data-row-id="98"] button[aria-label="usage.costDetails"]')
    await tokens.trigger('mouseenter')
    expect(tokens.attributes('aria-expanded')).toBe('true')
    await tokens.trigger('mouseleave')
    await vi.advanceTimersByTimeAsync(100)
    await wrapper.get('[role="tooltip"]').trigger('mouseenter')
    await vi.advanceTimersByTimeAsync(150)
    expect(wrapper.get('[role="tooltip"]').text()).toContain('usage.totalTokens')
    await wrapper.get('[role="tooltip"]').trigger('mouseleave')
    await cost.trigger('mouseenter')
    await vi.advanceTimersByTimeAsync(150)
    expect(wrapper.findAll('[role="tooltip"]')).toHaveLength(1)
    expect(wrapper.get('[role="tooltip"]').text()).toContain('$1.23000000')
    expect(wrapper.get('[role="tooltip"]').text()).not.toContain('usage.totalTokens')
    expect(tokens.attributes('aria-expanded')).toBe('false')
    expect(cost.attributes('aria-expanded')).toBe('true')
    await cost.trigger('mouseleave')
    await vi.advanceTimersByTimeAsync(120)
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    expect(cost.attributes('aria-expanded')).toBe('false')
  })

  it('splits text and image counts and unit prices without double counting images or cache writes', async () => {
    const wrapper = render()
    await wrapper.get('button[aria-label="usage.tokenDetails"]').trigger('click')
    const tokens = wrapper.get('[role="tooltip"]')
    expect(tokens.findAll('.font-semibold').map(value => value.text())).toEqual([
      '60', '40', '5', '15', '5', '7', 'usage.cacheTtlOverridden1h', '8', '6.7%', '140',
    ])
    expect(tokens.findAll('.badge').map(badge => badge.text())).toEqual(['5m', '1h', 'R-5m'])
    await wrapper.get('button[aria-label="usage.costDetails"]').trigger('click')
    const costs = wrapper.get('[role="tooltip"]').text()
    expect(costs).toContain('usage.inputTokenPrice$10.0000 usage.perMillionTokens')
    expect(costs).toContain('usage.imageInputTokenPrice$20.0000 usage.perMillionTokens')
    expect(costs).toContain('usage.outputTokenPrice$30.0000 usage.perMillionTokens')
    expect(costs).toContain('usage.imageOutputTokenPrice$40.0000 usage.perMillionTokens')
    expect(costs).not.toContain('usage.imageUnitPrice')
  })

  it('falls back to aggregate writes and omits absent text counts and zero output prices', async () => {
    const wrapper = render([{
      ...row, cache_creation_5m_tokens: 0, cache_creation_1h_tokens: 0,
      image_input_tokens: 100, image_output_tokens: 0, output_cost: 0,
    }])
    await wrapper.get('button[aria-label="usage.tokenDetails"]').trigger('click')
    const tokens = wrapper.get('[role="tooltip"]').text()
    expect(tokens).toContain('admin.usage.cacheCreationTokens12')
    expect(tokens).toContain('R-1Husage.cacheTtlOverridden5m')
    expect(tokens).not.toContain('admin.usage.inputTokens')
    expect(tokens).toContain('usage.imageInputTokens100')
    await wrapper.get('button[aria-label="usage.costDetails"]').trigger('click')
    const costs = wrapper.get('[role="tooltip"]').text()
    expect(costs).not.toContain('usage.inputTokenPrice')
    expect(costs).not.toContain('usage.outputTokenPrice')
    expect(costs).not.toContain('usage.imageOutputTokenPrice')
  })

  it('forwards sorting and page slots and renders both ID actions and typed times in expanded rows', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const details = ['request_id', 'upstream_request_id', 'content_reasoning_first_ms',
      'content_visible_text_first_ms', 'content_response_byte_first_ms']
    const wrapper = mount(UsageTable, {
      props: {
        data: [{ ...row, content_timing: {
          reasoning_first_ms: 0, visible_text_first_ms: 60_500, response_byte_first_ms: 3_599_500,
          status: 'measured', source: 'fixture', scope: 'fixture',
          reasoning_streaming_capability: 'unknown', capability_source: 'none',
        } }],
        columns: [...columns, ...details.map(key => ({ key, label: key, primary: false }))],
        expandRowKey: row.id, serverSideSort: true, defaultSortKey: 'cost', defaultSortOrder: 'desc',
      },
      slots: {
        'billed-amount': '<template #billed-amount="{ row }">bill {{ row.request_id }}</template>',
        'detail-actions': '<template #detail-actions="{ row }">action {{ row.id }}</template>',
      },
      global,
    })
    wrappers.push(wrapper)
    await wrapper.get('th[data-column-key="cost"]').trigger('click')
    expect(wrapper.emitted('sort')).toEqual([['cost', 'asc']])
    expect(wrapper.get('td[data-column-key="cost"]').text()).toContain('bill client-id')
    expect(wrapper.get('.usage-row-actions').text()).toBe(`action ${row.id}`)
    const expanded = wrapper.get('.usage-row-details')
    expect(expanded.findAll('dd').map(cell => cell.text())).toEqual(['client-id', 'provider-id', '0ms', '1m 1s', '1h 0m'])
    const client = expanded.get('[data-field="request_id"] button')
    const upstream = expanded.get('[data-field="upstream_request_id"] button')
    await client.trigger('click')
    await upstream.trigger('click')
    expect(writeText.mock.calls).toEqual([['client-id'], ['provider-id']])
    expect(app.showSuccess.mock.calls).toEqual([['admin.usage.requestIdCopied'], ['admin.usage.upstreamRequestIdCopied']])
    expect(client.attributes('title')).toBe('keys.copyToClipboard')
    expect(upstream.attributes('title')).toBe('keys.copied')
    writeText.mockRejectedValueOnce(new Error('denied'))
    await client.trigger('click')
    expect(app.showError).toHaveBeenCalledWith('common.copyFailed')
  })
})
