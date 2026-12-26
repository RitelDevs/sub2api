import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SegmentedControl from './SegmentedControl.vue'

describe('segmented choices', () => {
  it('keeps a reachable choice when the current one is disabled and skips unavailable endpoints', async () => {
    const options = [1, 2, 3, 4, 5].map(value => ({ value, label: `${value}`, disabled: value % 2 !== 0 }))
    const wrapper = mount(SegmentedControl, { props: { options, modelValue: 1, label: 'Range' } })
    const buttons = wrapper.findAll('button')
    expect(buttons.map(button => button.attributes('tabindex'))).toEqual(['-1', '0', '-1', '-1', '-1'])
    await buttons[1].trigger('keydown', { key: 'End' })
    await wrapper.setProps({ modelValue: 4 })
    await buttons[3].trigger('keydown', { key: 'Home' })
    expect(wrapper.emitted('update:modelValue')).toEqual([[4], [2]])
    wrapper.unmount()
  })
})
