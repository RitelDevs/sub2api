import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useTaskDialogs } from '../useTaskDialogs'

const dialog = { default: defineComponent({ template: '<p>Loaded</p>' }) }
function host(load: () => Promise<typeof dialog>) {
  return mount(defineComponent({
    setup() {
      const { lazy, retry } = useTaskDialogs()
      const Task = lazy(load)
      return () => h('div', [h(Task), retry.value && h('button', { onClick: retry.value }, 'Retry')])
    },
  }))
}

describe('lazy dialogs', () => {
  it('retries the requested module after failure without opening a second dialog', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(dialog)
    const wrapper = host(load)
    await flushPromises()
    expect(wrapper.text()).toBe('Retry')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toBe('Loaded')
    expect(wrapper.findAll('p')).toHaveLength(1)
    expect(load).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('cannot transfer retry state from a closed task', async () => {
    let fail!: (error: Error) => void
    const first = host(() => new Promise((_, reject) => { fail = reject }))
    first.unmount()
    const second = host(async () => dialog)
    fail(new Error('old failure'))
    await flushPromises()
    expect(second.text()).toBe('Loaded')
    second.unmount()
  })
})
