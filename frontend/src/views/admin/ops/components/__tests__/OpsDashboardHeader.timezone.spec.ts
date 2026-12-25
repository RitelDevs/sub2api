import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import OpsDashboardHeader from '../OpsDashboardHeader.vue'

vi.mock('@/api', () => ({ adminAPI: { groups: { getAll: vi.fn().mockResolvedValue([]) } } }))
vi.mock('@/api/admin/ops', () => ({ opsAPI: { getRealtimeTrafficSummary: vi.fn().mockResolvedValue({ enabled: true, summary: null }) } }))
vi.mock('@/stores', () => ({ useAdminSettingsStore: () => ({ opsRealtimeMonitoringEnabled: true, setOpsRealtimeMonitoringEnabledLocal: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key })
}))
enableAutoUnmount(afterEach)
beforeEach(() => vi.stubEnv('TZ', 'Asia/Shanghai'))
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

async function openCustomRange(now: Date) {
  expect(now.getTimezoneOffset()).toBe(-480)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const wrapper = mount(OpsDashboardHeader, {
    // A native submit button only submits a connected form.
    attachTo: document.body,
    props: { platform: '', groupId: null, timeRange: '1h', queryMode: 'auto', loading: false, lastUpdated: null },
    global: { stubs: {
      Select: true, HelpTooltip: true, Icon: true,
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /></div>' }
    } }
  })
  await flushPromises()
  const selector = wrapper.findAllComponents({ name: 'Select' }).find(select =>
    select.props('options').some((option: { value: unknown }) => option.value === 'custom')
  )!
  selector.vm.$emit('update:modelValue', 'custom')
  await flushPromises()
  return wrapper
}

describe('ops custom time range timezone', () => {
  it.each([
    [14, 23, '2026-10-09T13:23', '2026-10-09T14:23'],
    [0, 15, '2026-10-08T23:15', '2026-10-09T00:15']
  ] as const)('prefills the previous local hour at %i:%i', async (hour, minute, start, end) => {
    const wrapper = await openCustomRange(new Date(2026, 9, 9, hour, minute))
    const inputs = wrapper.findAll<HTMLInputElement>('input[type="datetime-local"]')
    expect(inputs.map(input => input.element.value)).toEqual([start, end])
  })

  it('rejects a reversed range before sending a request', async () => {
    const wrapper = await openCustomRange(new Date(2026, 9, 9, 14, 23))
    await wrapper.get('input[type="datetime-local"]').setValue('2026-10-09T15:00')
    const confirm = wrapper.findAll('button').find(button => button.text() === 'common.confirm')!
    expect(confirm.attributes('disabled')).toBeDefined()
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.ops.customTimeRange.invalid')
    expect(wrapper.emitted('update:customTimeRange')).toBeUndefined()
  })

  it('submits the previous real hour without applying the timezone offset twice', async () => {
    const now = new Date(2026, 9, 9, 14, 23)
    const wrapper = await openCustomRange(now)
    await wrapper.findAll('button').find(button => button.text() === 'common.confirm')!.trigger('click')
    expect(wrapper.emitted('update:customTimeRange')).toEqual([
      [new Date(now.getTime() - 3600000).toISOString(), now.toISOString()]
    ])
  })
})
