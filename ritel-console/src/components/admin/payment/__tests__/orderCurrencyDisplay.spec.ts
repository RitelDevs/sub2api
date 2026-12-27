import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import type { PaymentOrder, RetailQuote } from '@/types/payment'
import AdminRetailOrderAmounts from '../AdminRetailOrderAmounts.vue'
import AdminRefundDialog from '../AdminRefundDialog.vue'
import OrderTable from '@/components/payment/OrderTable.vue'

enableAutoUnmount(afterEach)

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

const BaseDialogStub = {
  props: ['show'],
  template: '<div v-if="show"><slot /><slot name="footer" /></div>',
}

const DataTableStub = {
  props: ['data'],
  template: `
    <div>
      <div v-for="row in data" :key="row.id">
        <slot name="cell-pay_amount" :value="row.pay_amount" :row="row" />
      </div>
    </div>
  `,
}

function orderFactory(overrides: Partial<PaymentOrder> = {}): PaymentOrder {
  return {
    id: 1,
    user_id: 10,
    amount: 100,
    pay_amount: 108,
    currency: 'USD',
    fee_rate: 8,
    payment_type: 'stripe',
    out_trade_no: 'sub2_202606250001',
    status: 'COMPLETED',
    order_type: 'subscription',
    created_at: '2026-06-25T10:00:00Z',
    expires_at: '2026-06-25T10:30:00Z',
    refund_amount: 25,
    ...overrides,
  }
}

describe('admin order currency display', () => {
  it.each([['USD', '$108.00'], ['CNY', '¥108.00']])('uses %s for pay_amount and USD for refundable balance amounts', (currency, paid) => {
    const wrapper = mount(AdminRefundDialog, {
      props: {
        show: true,
        order: orderFactory({
          currency,
          order_type: 'balance',
          status: 'PARTIALLY_REFUNDED',
          refund_amount: 20,
        }),
        userBalance: 200,
      },
      global: {
        stubs: {
          BaseDialog: BaseDialogStub,
        },
      },
    })

    const text = wrapper.text()
    expect(text).toContain(paid)
    expect(text).toContain('$100.00')
    expect(text).toContain('$20.00')
    expect(text).toContain('$80.00')
    expect(text).toContain('$200.00')
  })

  it('renders payment currency consistently in the shared order table', () => {
    const wrapper = mount(OrderTable, {
      props: {
        orders: [
          orderFactory({ id: 1, currency: 'USD', amount: 100, pay_amount: 108 }),
          orderFactory({ id: 2, currency: 'CNY', amount: 100, pay_amount: 108 }),
        ],
        loading: false,
        showUser: true,
      },
      global: {
        stubs: {
          DataTable: DataTableStub,
          OrderStatusBadge: true,
        },
      },
    })

    const text = wrapper.text()
    expect(text).toContain('$108.00')
    expect(text).toContain('¥108.00')
    expect(text).not.toContain('$100.00')
    expect(text).toContain('payment.orders.actualCredited: —')
  })

})

const retailQuote: RetailQuote = {
  credited_amount_usd: 10,
  base_amount_gbp: 7.47,
  included_cost_gbp: 0.41,
  total_amount_gbp: 7.88,
  pay_amount: 75.65,
  currency: 'CNY',
  fx: { GBP: 1, USD: 1.34, CNY: 9.6 },
  fx_source: 'manual',
  fx_asof: '2026-09-30T00:00:00Z',
  issued_at: '2026-09-30T00:00:00Z',
  expires_at: '2026-09-30T00:15:00Z',
  checkout_reference: 'RXT-TEST',
}

describe('admin immutable retail order amounts', () => {
  const order = orderFactory({
    amount: 10,
    pay_amount: 75.65,
    currency: 'CNY',
    fee_rate: 88,
    order_type: 'balance',
    refund_amount: 0,
    retail_quote: retailQuote,
  })

  it('shows the stored USD credit, GBP total, included cost, and gateway amount without legacy fee inference', () => {
    const wrapper = mount(AdminRetailOrderAmounts, { props: { quote: order.retail_quote!, order } })
    const text = wrapper.text()
    expect(text).toContain('$10.00')
    expect(text).toContain('£7.88')
    expect(text).toContain('£0.41')
    expect(text).toContain('¥75.65')
    expect(text).not.toContain('payment.orders.baseAmount')
    expect(text).not.toContain('88%')
    expect(text).not.toContain('payment.orders.fee')
  })

  it('labels new CNY-based site credit separately from cash principal and gateway currency', () => {
    const quote = { ...retailQuote, pricing_basis_currency: 'CNY' as const, base_amount_cny: 10, base_amount_gbp: 1.05, total_amount_gbp: 1.36, included_cost_gbp: 0.31, pay_amount: 13.06 }
    const wrapper = mount(AdminRetailOrderAmounts, { props: { quote, order: { ...order, pay_amount: 13.06, retail_quote: quote } } })
    const text = wrapper.text()
    expect(text).toContain('squarespaceProvider.order.creditedSite')
    expect(text).toContain('squarespaceProvider.order.principalCNY')
    expect(text).toContain('$10.00')
    expect(text).not.toContain('$10.00 USD')
    expect(text).toContain('¥10.00')
    expect(text).toContain('£1.36')
    expect(text).toContain('¥13.06')
  })

  it('shows only actual credit and payment in the shared user order table', () => {
    const wrapper = mount(OrderTable, {
      props: { orders: [{ ...order, currency: 'GBP', pay_amount: 1.36, retail_quote: { ...retailQuote, pricing_basis_currency: 'CNY', base_amount_cny: 10, base_amount_gbp: 1.05, total_amount_gbp: 1.36, included_cost_gbp: 0.31, pay_amount: 1.36, currency: 'GBP' } }], loading: false },
      global: { stubs: { DataTable: DataTableStub, OrderStatusBadge: true } },
    })
    const text = wrapper.text()
    expect(text).toContain('payment.orders.actualCredited')
    expect(text).not.toContain('paymentRetail.principalCNY')
    expect(text).toContain('$10.00')
    expect(text).not.toContain('$10.00 USD')
    expect(text).not.toContain('¥10.00')
    expect(text).toContain('£1.36')
  })

})

vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
