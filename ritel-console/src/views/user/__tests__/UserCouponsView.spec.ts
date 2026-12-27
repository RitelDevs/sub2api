import { describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import UserCouponsView from '../UserCouponsView.vue'
const { mine, usage } = vi.hoisted(() => ({ mine: vi.fn(), usage: vi.fn() }))
vi.mock('@/api/coupons', () => ({ couponAPI: { mine, usage } }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string) => key }) }))
const base = {
  snapshot: { name: '满100减10', kind: 'fixed', min_amount: 100, value: 10, currency: 'CNY', max_discount: 0, stackable: false },
  source: 'qq_growth', expires_at: '2099-12-31', order_id: null, used_at: null,
}
async function wallet(items: unknown[]) {
  mine.mockResolvedValue({ data: { total: items.length, items } })
  usage.mockReset().mockResolvedValue({ data: { items: [], total: 21 } })
  const wrapper = shallowMount(UserCouponsView, { global: { stubs: {
    CouponUsageHistory: false, TablePageLayout: false, FilterBar: false, Pagination: false,
    RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
    AppLayout: { template: '<div><slot /></div>' },
  } } })
  await flushPromises()
  return wrapper
}

async function openHistory() {
  const w = await wallet([])
  const history = w.get('details.history')
  await history.trigger('toggle')
  await flushPromises()
  return { w, history, input: history.get('[aria-label="coupon.usageSearchMine"]') }
}

describe('user coupon wallet', () => {
  it('shows immutable rules and permits using only available coupons', async () => {
    const w = await wallet([{ ...base, id: 1, status: 'available' }, { ...base, id: 2, status: 'used', order_id: 9, order_status: 'COMPLETED' }])
    expect(w.findAll('[data-testid=coupon-card]')).toHaveLength(2)
    expect(w.findAllComponents({ name: 'RouterLink' })).toHaveLength(1)
    expect(w.getComponent({ name: 'RouterLink' }).props('to')).toEqual({ path: '/purchase', query: { coupon: 1 } })
    expect(w.get('.coupon').text()).toContain('coupon.stackNo')
    expect(w.text()).toContain('#9')
    await w.findAll('button').find(button => button.text() === 'coupon.used')!.trigger('click')
    await flushPromises()
    expect(mine).toHaveBeenLastCalledWith({ page: 1, page_size: 20, status: 'used' })
    w.unmount()
  })

  it('takes a reserved coupon back to its own order and loads history on demand', async () => {
    const w = await wallet([{ ...base, id: 2, status: 'reserved', order_id: 42, order_status: 'PENDING' }])
    expect(w.getComponent({ name: 'RouterLink' }).props('to')).toEqual({ path: '/payment/result', query: { order_id: '42' } })
    expect(w.get('.coupon').text()).not.toContain('coupon.use')
    expect(usage).not.toHaveBeenCalled()
    await w.get('details.history').trigger('toggle')
    expect(usage).toHaveBeenCalledOnce()
    w.unmount()
  })

  it('keeps the submitted coupon history search when paging with an edited order number', async () => {
    const { w, history, input } = await openHistory()
    await input.setValue('42')
    await history.get('form').trigger('submit')
    await flushPromises()
    await input.setValue('73')
    await history.get('[aria-label="pagination.next"]').trigger('click')
    expect(usage.mock.lastCall?.[0]).toMatchObject({ page: 2, search: '42' })
    await history.get('form').trigger('submit')
    expect(usage.mock.lastCall?.[0]).toMatchObject({ page: 1, search: '73' })
    w.unmount()
  })

  it('lets the user submit a cleared history search after an empty result', async () => {
    const { w, history, input } = await openHistory()
    await input.setValue('999')
    usage.mockResolvedValueOnce({ data: { items: [], total: 0 } })
    await history.get('form').trigger('submit')
    await flushPromises()
    await input.setValue('')
    await history.get('form').trigger('submit')
    expect(usage.mock.lastCall?.[0]).toMatchObject({ page: 1, search: '' })
    w.unmount()
  })
})
