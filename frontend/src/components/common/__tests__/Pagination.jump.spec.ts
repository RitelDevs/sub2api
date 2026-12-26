import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import Pagination from '../Pagination.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

function mountPagination() {
  return mount(Pagination, {
    props: { total: 200, page: 1, pageSize: 20, showJump: true, showPageSizeSelector: false },
    global: { stubs: { Icon: true } }
  })
}

const jumpButton = (wrapper: ReturnType<typeof mountPagination>) => wrapper.findAll('button').find(button => button.text() === 'pagination.jumpAction')!

describe('pagination jump input', () => {
  it('keeps the current page valid and both next buttons disabled for an empty list', async () => {
    const wrapper = mountPagination()
    await wrapper.setProps({ total: 0 })
    expect(wrapper.get('input').attributes('max')).toBe('1')
    expect(wrapper.get('[aria-current="page"]').text()).toBe('1')
    expect(wrapper.get('.pagination-mobile button:last-child').attributes('disabled')).toBeDefined()
    expect(wrapper.get('nav button:last-child').attributes('disabled')).toBeDefined()
  })

  it.each(['click', 'enter'])('jumps to the entered numeric page using %s', async (action) => {
    const wrapper = mountPagination()
    const input = wrapper.get('input[type="number"]')
    await input.setValue('3')
    if (action === 'click') await jumpButton(wrapper).trigger('click')
    else await input.trigger('keyup', { key: 'Enter' })
    expect(wrapper.emitted('update:page')).toEqual([[3]])
    expect((input.element as HTMLInputElement).value).toBe('')
  })

  it('clamps an entered page to the last page', async () => {
    const wrapper = mountPagination()
    await wrapper.get('input').setValue('99')
    await jumpButton(wrapper).trigger('click')
    expect(wrapper.emitted('update:page')).toEqual([[10]])
  })

  it('ignores an empty jump input', async () => {
    const wrapper = mountPagination()
    await jumpButton(wrapper).trigger('click')
    expect(wrapper.emitted('update:page')).toBeUndefined()
  })
})
