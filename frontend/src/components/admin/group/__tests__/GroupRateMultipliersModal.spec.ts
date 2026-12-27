import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { AdminGroup } from '@/types'
import GroupRateMultipliersModal from '../GroupRateMultipliersModal.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'

const mocks = vi.hoisted(() => ({ list: vi.fn(), getGroupRateMultipliers: vi.fn(), batchSetGroupRateMultipliers: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { users: { list: mocks.list }, groups: mocks } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  mocks.getGroupRateMultipliers.mockResolvedValue([])
  mocks.list.mockResolvedValue({ items: [{ id: 7, email: 'user@example.com', status: 'active' }] })
  mocks.batchSetGroupRateMultipliers.mockResolvedValue(undefined)
})

async function openEditor() {
  const wrapper = mount(GroupRateMultipliersModal, {
    props: { show: false, group: { id: 1, name: 'Group', platform: 'openai', rate_multiplier: 1 } as AdminGroup },
    global: { stubs: {
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /></div>' },
      Icon: true, PlatformIcon: true, Pagination: true
    } }
  })
  await wrapper.setProps({ show: true })
  await flushPromises()
  return wrapper
}

async function selectUser() {
  const wrapper = await openEditor()
  await wrapper.get('input[type="text"]').setValue('user')
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
  await wrapper.findAll('button').find(b => b.text().includes('user@example.com'))!.trigger('click')
  return wrapper
}

describe('GroupRateMultipliersModal new override validation', () => {
  it.each(['', '-0.001', '-1'])('does not add invalid rate %j', async (value) => {
    const wrapper = await selectUser()
    const input = wrapper.get('input[placeholder="1.0"]')
    await input.setValue('100')
    await input.setValue(value)
    const add = wrapper.findAll('button').find(b => b.text() === 'common.add')!
    expect(add.attributes('disabled')).toBeDefined()
    await add.trigger('click')
    expect(wrapper.find('tbody tr').exists()).toBe(false)
    expect(mocks.batchSetGroupRateMultipliers).not.toHaveBeenCalled()
  })

  it.each([0, 0.25, 1])('saves non-negative rate %s', async (value) => {
    const wrapper = await selectUser()
    await wrapper.get('input[placeholder="1.0"]').setValue(String(value))
    await wrapper.findAll('button').find(b => b.text() === 'common.add')!.trigger('click')
    await wrapper.findAll('button').find(b => b.text() === 'common.save')!.trigger('click')
    await flushPromises()
    expect(mocks.batchSetGroupRateMultipliers).toHaveBeenCalledWith(1, [{ user_id: 7, rate_multiplier: value }])
  })
})

describe('group rate multiplier edits', () => {
  beforeEach(() => {
    mocks.getGroupRateMultipliers.mockResolvedValue([
      { user_id: 7, user_email: 'user@example.com', user_name: '', user_status: 'active', rate_multiplier: 2, rpm_override: null }
    ])
  })

  it('reveals further editor rows without discarding an unsaved override', async () => {
    mocks.getGroupRateMultipliers.mockResolvedValue(Array.from({ length: 65 }, (_, index) => ({
      user_id: index + 1, user_email: `user-${index + 1}@example.invalid`,
      user_name: '', user_status: 'active', rate_multiplier: 2, rpm_override: null,
    })))
    const wrapper = await openEditor()
    expect(wrapper.findAll('tbody tr')).toHaveLength(50)
    await wrapper.get('tbody input[type="number"]').setValue('3')
    await wrapper.get('.infinite-list-action').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')).toHaveLength(65)
    expect((wrapper.get('tbody input[type="number"]').element as HTMLInputElement).value).toBe('3')
    expect(mocks.getGroupRateMultipliers).toHaveBeenCalledTimes(1)
    expect(mocks.batchSetGroupRateMultipliers).not.toHaveBeenCalled()
  })
  it.each(['-0.001', '-1'])('does not stage invalid custom rate %s', async (value) => {
    const wrapper = await openEditor()
    await wrapper.get('tbody input[type="number"]').setValue(value)
    expect(wrapper.findAll('button').some(button => button.text() === 'common.save')).toBe(false)
    expect(mocks.batchSetGroupRateMultipliers).not.toHaveBeenCalled()
  })

  it.each([['0', 0], ['0.5', 0.5], ['1e-3', 0.001]])('saves non-negative rate %s', async (value, expected) => {
    const wrapper = await openEditor()
    await wrapper.get('tbody input[type="number"]').setValue(value)
    await wrapper.findAll('button').find(button => button.text() === 'common.save')!.trigger('click')
    expect(mocks.batchSetGroupRateMultipliers).toHaveBeenCalledWith(1, [{ user_id: 7, rate_multiplier: expected }])
  })

  it('still removes an override when its input is cleared', async () => {
    const wrapper = await openEditor()
    await wrapper.get('tbody input[type="number"]').setValue('')
    await wrapper.findAll('button').find(button => button.text() === 'common.save')!.trigger('click')
    expect(mocks.batchSetGroupRateMultipliers).toHaveBeenCalledWith(1, [])
  })
})

it('windows loaded override rows while preserving the entire staged save payload', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  mocks.getGroupRateMultipliers.mockResolvedValue(Array.from({ length: 150 }, (_, index) => ({
    user_id: index + 1, user_email: `user-${index + 1}@example.invalid`, user_name: '', user_status: 'active', rate_multiplier: 2, rpm_override: null
  })))
  const wrapper = await openEditor()
  await wrapper.get('tbody input[type="number"]').setValue('3')
  for (let page = 0; page < 2; page++) { await wrapper.get('.infinite-list-action').trigger('click'); await flushPromises() }
  expect(wrapper.findComponent(DocumentRows).props('items')).toHaveLength(150)
  expect(wrapper.findAll('tbody [data-document-row]').length).toBeGreaterThan(0)
  expect(wrapper.findAll('tbody [data-document-row]').length).toBeLessThan(100)
  expect(wrapper.get('tbody input[type="number"]').element).toHaveProperty('value', '3')
  await wrapper.findAll('button').find(button => button.text() === 'common.save')!.trigger('click')
  await flushPromises()
  const saved = mocks.batchSetGroupRateMultipliers.mock.calls[0][1]
  expect(saved).toHaveLength(150)
  expect(saved[0]).toEqual({ user_id: 1, rate_multiplier: 3 })
  expect(saved[149]).toEqual({ user_id: 150, rate_multiplier: 2 })
})
