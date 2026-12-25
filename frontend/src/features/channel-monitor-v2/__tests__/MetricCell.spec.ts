import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MetricCell from '../MetricCell.vue'

describe('MetricCell', () => {
  it('renders the label, value and every part of a multi-part detail', () => {
    const wrapper = mount(MetricCell, {
      props: { label: '首 Token P50', value: '400ms', detail: 'AVG 475ms · P90 800ms', state: 'healthy' },
    })

    expect(wrapper.text()).toContain('首 Token P50')
    expect(wrapper.text()).toContain('400ms')
    expect(wrapper.text()).toContain('AVG 475ms')
    expect(wrapper.text()).toContain('P90 800ms')
    expect(wrapper.text()).not.toContain('…')
  })

  // A missing reading is shown as a dash and must not be painted as critical.
  it.each([
    ['healthy', '1,234', 'ritel-leaf-deep'],
    ['warning', '10%', 'ritel-gold-deep'],
    ['critical', '50%', 'ritel-danger'],
    ['critical', '-', 'ink-muted'],
  ] as const)('colours a %s value of %s with %s', (state, value, color) => {
    const wrapper = mount(MetricCell, { props: { label: '错误', value, detail: '-', state } })
    const classes = wrapper.find('strong').classes().join(' ')
    expect(classes).toContain(color)
    expect(classes.includes('ritel-danger')).toBe(color === 'ritel-danger')
  })
})
