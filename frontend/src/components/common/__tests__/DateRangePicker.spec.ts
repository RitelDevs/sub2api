import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'

import DateRangePicker from '../DateRangePicker.vue'

enableAutoUnmount(afterEach)
afterEach(() => vi.useRealTimers())

const messages: Record<string, string> = {
  'dates.today': 'Today',
  'dates.yesterday': 'Yesterday',
  'dates.last24Hours': 'Last 24 Hours',
  'dates.last7Days': 'Last 7 Days',
  'dates.last14Days': 'Last 14 Days',
  'dates.last30Days': 'Last 30 Days',
  'dates.thisMonth': 'This Month',
  'dates.lastMonth': 'Last Month',
  'dates.startDate': 'Start Date',
  'dates.endDate': 'End Date',
  'dates.apply': 'Apply',
  'dates.selectDateRange': 'Select date range'
}

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => messages[key] ?? key,
    locale: ref('en')
  })
}))

const formatLocalDate = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

describe('DateRangePicker', () => {
  it.each(['2026-09-09T14:12:00+09:00', '2026-09-08T22:12:00-07:00'])('accepts offset-bearing fixed ranges: %s', async (startDate) => {
    const endDate = '2026-09-10T14:12:00+09:00'
    const wrapper = mount(DateRangePicker, {
      props: { startDate, endDate, enableTime: true, preset: null },
      global: { stubs: { Icon: true } }
    })
    await wrapper.find('.date-picker-trigger').trigger('click')
    const start = new Date(startDate)
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe(
      formatLocalDate(start) + 'T' + String(start.getHours()).padStart(2, '0') + ':' + String(start.getMinutes()).padStart(2, '0')
    )
    expect(wrapper.find('.date-picker-apply').attributes('disabled')).toBeUndefined()
    await wrapper.find('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')?.[0]).toEqual([{ startDate, endDate, preset: null }])
    wrapper.unmount()
  })

  it('emits minute-aligned rolling ranges and preserves calendar presets', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-10T06:30:48Z'))
    const wrapper = mount(DateRangePicker, {
      props: { startDate: '2026-09-09T06:30:00Z', endDate: '2026-09-10T06:30:00Z', enableTime: true, preset: 'last24Hours' },
      global: { stubs: { Icon: true } }
    })
    try {
      expect(wrapper.text()).toContain('Last 24 Hours')
      await wrapper.find('.date-picker-trigger').trigger('click')
      expect(wrapper.findAll('input[type="datetime-local"]')).toHaveLength(2)
      await wrapper.find('.date-picker-apply').trigger('click')
      expect(wrapper.emitted('change')?.[0]).toEqual([{
        startDate: '2026-09-09T06:31:00.000Z', endDate: '2026-09-10T06:31:00.000Z', preset: 'last24Hours'
      }])
      await wrapper.find('.date-picker-trigger').trigger('click')
      await wrapper.findAll('.date-picker-preset').find((b) => b.text() === 'Today')!.trigger('click')
      await wrapper.find('.date-picker-apply').trigger('click')
      expect(wrapper.emitted('update:startDate')?.[1]?.[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    } finally { wrapper.unmount(); vi.useRealTimers() }
  })

  it('keeps manual minute inputs fixed, even for exactly 24 hours', async () => {
    const wrapper = mount(DateRangePicker, {
      props: { startDate: '2026-09-09', endDate: '2026-09-10', enableTime: true, preset: null },
      global: { stubs: { Icon: true } }
    })
    await wrapper.find('.date-picker-trigger').trigger('click')
    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('2026-09-08T14:37')
    await inputs[1].setValue('2026-09-09T14:37')
    await wrapper.find('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')?.[0]).toEqual([{
      startDate: new Date('2026-09-08T14:37').toISOString(),
      endDate: new Date('2026-09-09T14:37').toISOString(), preset: null
    }])
    wrapper.unmount()
  })

  it('rejects equal, reversed and empty boundaries', async () => {
    const wrapper = mount(DateRangePicker, {
      props: { startDate: '2026-09-09', endDate: '2026-09-10', enableTime: true, preset: null },
      global: { stubs: { Icon: true } }
    })
    await wrapper.find('.date-picker-trigger').trigger('click')
    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('2026-09-09T14:37')
    for (const end of ['2026-09-09T14:37', '2026-09-09T14:36', '']) {
      await inputs[1].setValue(end)
      expect(wrapper.find('.date-picker-apply').attributes('disabled')).toBeDefined()
      await wrapper.find('.date-picker-apply').trigger('click')
      expect(wrapper.emitted('change')).toBeUndefined()
    }
    wrapper.unmount()
  })

  it('displays timestamp dates in the browser timezone and cancels drafts on reopen', async () => {
    const start = '2026-09-09T23:37:00Z'
    const wrapper = mount(DateRangePicker, {
      props: { startDate: start, endDate: '2026-09-10T23:37:00Z', enableTime: true, preset: null },
      global: { stubs: { Icon: true } }
    })
    await wrapper.find('.date-picker-trigger').trigger('click')
    const input = wrapper.find('input')
    const expected = new Date(start)
    expect((input.element as HTMLInputElement).value).toBe(
      formatLocalDate(expected) + 'T' + String(expected.getHours()).padStart(2, '0') + ':' + String(expected.getMinutes()).padStart(2, '0')
    )
    await input.setValue('2026-09-08T10:00')
    await wrapper.find('.date-picker-trigger').trigger('click')
    await wrapper.find('.date-picker-trigger').trigger('click')
    expect(wrapper.emitted('change')).toBeUndefined()
    expect((wrapper.find('input').element as HTMLInputElement).value).not.toBe('2026-09-08T10:00')
    wrapper.unmount()
  })

  it('uses last 24 hours as the default recognized preset', () => {
    const now = new Date()
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)

    const wrapper = mount(DateRangePicker, {
      props: {
        startDate: formatLocalDate(yesterday),
        endDate: formatLocalDate(now)
      },
      global: {
        stubs: {
          Icon: true
        }
      }
    })

    expect(wrapper.text()).toContain('Last 24 Hours')
  })

  it('emits range updates with last24Hours preset when applied', async () => {
    const now = new Date()
    const today = formatLocalDate(now)

    const wrapper = mount(DateRangePicker, {
      props: {
        startDate: today,
        endDate: today
      },
      global: {
        stubs: {
          Icon: true
        }
      }
    })

    await wrapper.find('.date-picker-trigger').trigger('click')
    const presetButton = wrapper.findAll('.date-picker-preset').find((node) =>
      node.text().includes('Last 24 Hours')
    )
    expect(presetButton).toBeDefined()

    await presetButton!.trigger('click')
    await wrapper.find('.date-picker-apply').trigger('click')

    const nowAfterClick = new Date()
    const yesterdayAfterClick = new Date(nowAfterClick.getTime() - 24 * 60 * 60 * 1000)
    const expectedStart = formatLocalDate(yesterdayAfterClick)
    const expectedEnd = formatLocalDate(nowAfterClick)

    expect(wrapper.emitted('update:startDate')?.[0]).toEqual([expectedStart])
    expect(wrapper.emitted('update:endDate')?.[0]).toEqual([expectedEnd])
    expect(wrapper.emitted('change')?.[0]).toEqual([
      {
        startDate: expectedStart,
        endDate: expectedEnd,
        preset: 'last24Hours'
      }
    ])
  })

  it('keeps yesterday through today as calendar dates when the 24-hour shortcut is hidden', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 9, 15))
    const wrapper = mount(DateRangePicker, {
      props: { startDate: '2026-11-08', endDate: '2026-11-09', showLast24Hours: false },
      global: { stubs: { Icon: true } }
    })

    expect(wrapper.get('.date-picker-trigger').text()).not.toContain('Last 24 Hours')
    await wrapper.get('.date-picker-trigger').trigger('click')
    expect(wrapper.findAll('.date-picker-preset').map(button => button.text())).not.toContain('Last 24 Hours')
    expect(wrapper.findAll('.date-picker-preset').map(button => button.text())).toContain('Last 7 Days')

    const inputs = wrapper.findAll<HTMLInputElement>('input[type="date"]')
    await inputs[0].setValue('2026-11-06')
    await inputs[0].setValue('2026-11-08')
    expect(wrapper.get('.date-picker-trigger').text()).not.toContain('Last 24 Hours')
    await wrapper.get('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')?.[0]).toEqual([{
      startDate: '2026-11-08', endDate: '2026-11-09', preset: null
    }])
  })

  it.each([false, true])('preserves an unapplied range when hiding its 24-hour shortcut (rolling: %s)', async (rolling24Hours) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const now = new Date(2026, 10, 9, 15)
    vi.setSystemTime(now)
    const start = new Date(now.getTime() - 86_400_000)
    const startDate = rolling24Hours ? start.toISOString() : formatLocalDate(start)
    const endDate = rolling24Hours ? now.toISOString() : formatLocalDate(now)
    const wrapper = mount(DateRangePicker, {
      props: { startDate: '2026-10-01', endDate: '2026-10-07', rolling24Hours },
      global: { stubs: { Icon: true } }
    })

    await wrapper.get('.date-picker-trigger').trigger('click')
    await wrapper.findAll('.date-picker-preset').find(button => button.text() === 'Last 24 Hours')!.trigger('click')
    await wrapper.setProps({ showLast24Hours: false })
    expect(wrapper.get('.date-picker-trigger').text()).not.toContain('Last 24 Hours')
    expect(wrapper.findAll('.date-picker-preset').map(button => button.text())).not.toContain('Last 24 Hours')
    expect(wrapper.findAll<HTMLInputElement>('input[type="date"]').map(input => input.element.value)).toEqual([
      formatLocalDate(start), formatLocalDate(now)
    ])

    await wrapper.setProps({ showLast24Hours: true })
    // The trigger describes the applied range until the draft is submitted.
    expect(wrapper.get('.date-picker-trigger').text()).not.toContain('Last 24 Hours')
    expect(wrapper.findAll<HTMLInputElement>('input[type="date"]').map(input => input.element.value)).toEqual([formatLocalDate(start), formatLocalDate(now)])
    await wrapper.setProps({ showLast24Hours: false })
    await wrapper.get('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')?.[0]).toEqual([{ startDate, endDate, preset: null }])
  })
})

describe('date field accessibility contract', () => {
  it('forwards label and description to the real field, while disabled closes and blocks interaction', async () => {
    const wrapper = mount(DateRangePicker, {
      props: { startDate: '2026-09-09', endDate: '2026-09-10', id: 'report-range' },
      attrs: { class: 'field-layout', 'aria-labelledby': 'range-label', 'aria-describedby': 'range-hint' }
    })
    const trigger = wrapper.get('.date-picker-trigger')
    expect(trigger.attributes('id')).toBe('report-range')
    expect(trigger.attributes('aria-labelledby')).toBe('range-label')
    expect(trigger.attributes('aria-describedby')).toBe('range-hint')
    expect(wrapper.get('.field-layout').attributes('aria-labelledby')).toBeUndefined()
    await trigger.trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    await wrapper.setProps({ disabled: true })
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(trigger.attributes('disabled')).toBeDefined()
    await trigger.trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('names the field and associates invalid draft boundaries with one error', async () => {
    const wrapper = mount(DateRangePicker, { props: { startDate: '2026-09-09', endDate: '2026-09-10', ariaLabel: 'Report period', error: true } })
    expect(wrapper.get('.date-picker-trigger').attributes('aria-label')).toBe('Report period')
    expect(wrapper.get('.date-picker-trigger').attributes('aria-invalid')).toBe('true')
    await wrapper.get('.date-picker-trigger').trigger('click')
    await wrapper.findAll('input')[1].setValue('2026-09-08')
    const errorId = wrapper.get('[role="alert"]').attributes('id')
    expect(errorId).toBeTruthy()
    for (const input of wrapper.findAll('input')) {
      expect(input.attributes('aria-invalid')).toBe('true')
      expect(input.attributes('aria-describedby')).toBe(errorId)
    }
    expect(wrapper.findAll('button').every(button => button.attributes('type') === 'button')).toBe(true)
    wrapper.unmount()
  })
})

let wrapper: ReturnType<typeof mount<typeof DateRangePicker>>

async function chooseDraft() {
  wrapper = mount(DateRangePicker, {
    props: {
      startDate: '2026-09-13', endDate: '2026-09-13',
      'onUpdate:startDate': (startDate: string) => { void wrapper.setProps({ startDate }) },
      'onUpdate:endDate': (endDate: string) => { void wrapper.setProps({ endDate }) },
    },
  })
  await wrapper.get('.date-picker-trigger').trigger('click')
  await wrapper.findAll('.date-picker-preset').find(node => node.text() === 'Last 7 Days')!.trigger('click')
}

describe('DateRangePicker unapplied changes', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 13, 12)) })

  it.each(['outside', 'escape', 'toggle'])('discards draft dates when dismissed with %s', async (method) => {
    await chooseDraft()
    if (method === 'outside') document.body.click()
    else if (method === 'escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    else await wrapper.get('.date-picker-trigger').trigger('click')
    await nextTick()
    expect(wrapper.emitted('change')).toBeUndefined()
    expect(wrapper.get('.date-picker-trigger').text()).toContain('Today')
    await wrapper.get('.date-picker-trigger').trigger('click')
    expect(wrapper.findAll<HTMLInputElement>('input[type="date"]').map(input => input.element.value))
      .toEqual(['2026-09-13', '2026-09-13'])
  })

  it('retains a newly applied range after the parent accepts both updates', async () => {
    await chooseDraft()
    await wrapper.get('.date-picker-apply').trigger('click')
    await nextTick()
    expect(wrapper.emitted('change')).toEqual([[{ startDate: '2026-09-07', endDate: '2026-09-13', preset: '7days' }]])
    expect(wrapper.get('.date-picker-trigger').text()).toContain('Last 7 Days')
    await wrapper.get('.date-picker-trigger').trigger('click')
    expect(wrapper.findAll<HTMLInputElement>('input[type="date"]').map(input => input.element.value))
      .toEqual(['2026-09-07', '2026-09-13'])
  })
})

async function reopenNextDay() {
  const w = mount(DateRangePicker, { props: { startDate: '2026-09-30', endDate: '2026-09-30' }, global: { stubs: { Icon: true } } })
  await w.get('.date-picker-trigger').trigger('click')
  expect(w.findAll('input[type="date"]')[1].attributes('max')).toBe('2026-10-01')
  await w.get('.date-picker-trigger').trigger('click')
  vi.setSystemTime(new Date(2026, 9, 1, 0, 1))
  await w.get('.date-picker-trigger').trigger('click')
  return w
}
describe('date presets after midnight', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 30, 23, 59)) })
  it.each([
    ['Today', '2026-10-01'],
    ['Last 7 Days', '2026-09-25'],
    ['This Month', '2026-10-01'],
  ])('refreshes %s when the page stays mounted overnight', async (label, startDate) => {
    const w = await reopenNextDay()
    await w.findAll('.date-picker-preset').find(b => b.text() === label)!.trigger('click')
    await w.get('.date-picker-apply').trigger('click')
    expect(w.emitted('change')?.[0]?.[0]).toMatchObject({ startDate, endDate: '2026-10-01' })
  })
  it('updates the maximum selectable date when reopened', async () => {
    const w = await reopenNextDay()
    expect(w.findAll('input[type="date"]')[1].attributes('max')).toBe('2026-10-02')
  })
})

const mountRolling = (startDate = '2026-09-30', endDate = '2026-10-01') => mount(DateRangePicker, {
  props: { startDate, endDate, rolling24Hours: true },
  global: { stubs: { Icon: true } }
})

describe('DateRangePicker rolling 24 hours', () => {
  beforeEach(() => vi.useFakeTimers())

  it.each([
    '2026-10-01T00:00:00.123+09:00',
    '2026-10-01T23:59:59.999+09:00',
    // A rolling day remains 24 hours across both DST transitions.
    '2026-03-08T03:30:00.123-04:00',
    '2026-11-01T01:30:00.123-05:00'
  ])('emits precise instants for [now - 24h, now) at %s', async (instant) => {
    const now = new Date(instant)
    vi.setSystemTime(now)
    const wrapper = mountRolling()
    await wrapper.get('.date-picker-trigger').trigger('click')
    await wrapper.findAll('.date-picker-preset').find(b => b.text() === 'Last 24 Hours')!.trigger('click')
    await wrapper.get('.date-picker-apply').trigger('click')

    const startDate = new Date(now.getTime() - 86_400_000).toISOString()
    const endDate = now.toISOString()
    expect(wrapper.emitted('change')?.[0]).toEqual([{ startDate, endDate, preset: 'last24Hours' }])
    expect(wrapper.emitted('update:startDate')?.[0]).toEqual([startDate])
    expect(wrapper.emitted('update:endDate')?.[0]).toEqual([endDate])
    expect(Date.parse(endDate) - Date.parse(startDate)).toBe(86_400_000)
  })

  it('anchors the window to Apply even when midnight passes after selecting the preset', async () => {
    vi.setSystemTime(new Date('2026-09-30T23:59:59.999+09:00'))
    const wrapper = mountRolling()
    await wrapper.get('.date-picker-trigger').trigger('click')
    await wrapper.findAll('.date-picker-preset').find(b => b.text() === 'Last 24 Hours')!.trigger('click')
    const appliedAt = new Date('2026-10-01T00:00:00.123+09:00')
    vi.setSystemTime(appliedAt)
    await wrapper.get('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')?.[0]?.[0]).toEqual({
      startDate: new Date(appliedAt.getTime() - 86_400_000).toISOString(),
      endDate: appliedAt.toISOString(),
      preset: 'last24Hours'
    })
  })

  it('does not recognize two manually supplied dates as a rolling window', () => {
    vi.setSystemTime(new Date(2026, 9, 1, 12))
    expect(mountRolling().get('.date-picker-trigger').text()).not.toContain('Last 24 Hours')
  })

  it('keeps timestamp props usable in date inputs and manual edits switch to calendar dates', async () => {
    const now = new Date(2026, 9, 1, 0, 1, 2, 123)
    vi.setSystemTime(now)
    const wrapper = mountRolling(new Date(now.getTime() - 86_400_000).toISOString(), now.toISOString())
    expect(wrapper.get('.date-picker-trigger').text()).toContain('Last 24 Hours')
    await wrapper.get('.date-picker-trigger').trigger('click')
    const inputs = wrapper.findAll<HTMLInputElement>('input[type="date"]')
    expect(inputs.map(i => i.element.value)).toEqual(['2026-09-30', '2026-10-01'])
    await inputs[0].setValue('2026-09-29')
    await wrapper.get('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')?.[0]?.[0]).toEqual({
      startDate: '2026-09-29', endDate: '2026-10-01', preset: null
    })
  })

  it.each([
    ['Today', '2026-10-01', '2026-10-01'],
    ['Yesterday', '2026-09-30', '2026-09-30'],
    ['Last 7 Days', '2026-09-25', '2026-10-01'],
    ['Last 14 Days', '2026-09-18', '2026-10-01'],
    ['Last 30 Days', '2026-09-02', '2026-10-01'],
    ['This Month', '2026-10-01', '2026-10-01'],
    ['Last Month', '2026-09-01', '2026-09-30']
  ])('preserves calendar dates for %s', async (label, startDate, endDate) => {
    vi.setSystemTime(new Date(2026, 9, 1, 0, 1))
    const wrapper = mountRolling()
    await wrapper.get('.date-picker-trigger').trigger('click')
    await wrapper.findAll('.date-picker-preset').find(b => b.text() === label)!.trigger('click')
    await wrapper.get('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({ startDate, endDate })
  })
})
