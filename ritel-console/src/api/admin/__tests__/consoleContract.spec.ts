import { afterEach, expect, it, vi } from 'vitest'
import contract from '../../../../../contracts/console.openapi.json'
import { cancellationOutcome } from '@/components/payment/orderPaymentState'
import { paymentAPI } from '../../payment'
import { adminPaymentAPI } from '../payment'
import { apiClient } from '../../client'
import { getSettings, updateSettings } from '../settings'
import { getRealtimeMetrics, readRealtimeMetric } from '../dashboard'

vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))
const originalAdapter = apiClient.defaults.adapter
afterEach(() => { apiClient.defaults.adapter = originalAdapter })

// Keep the real base URL, JSON serialization and response interceptor.
function reply(operation: string, data: unknown, expectedBody?: unknown) {
  apiClient.defaults.adapter = async config => {
    const path = new URL(apiClient.getUri(config), location.origin).pathname
    expect(contract.paths).toHaveProperty([path.replace('/orders/42', '/orders/{id}'), config.method!, 'operationId'], operation)
    if (expectedBody !== undefined) expect(JSON.parse(config.data)).toEqual(expectedBody)
    return { config, status: 200, statusText: 'OK', headers: {}, data: { code: 0, message: 'success', data } }
  }
}

it('preserves omitted retail settings and sends explicit false and zero in a partial PUT', async () => {
  reply('getSettings', { site_name: 'Example' })
  expect(await getSettings()).toStrictEqual({ site_name: 'Example' })

  const patch = { balance_retail_pricing_enabled: false, balance_retail_fixed_cost_gbp: 0 }
  const saved = { ...patch, balance_retail_cost_rate: 3.25 }
  reply('updateSettings', saved, patch)
  expect(await updateSettings({ ...patch, balance_retail_cost_rate: undefined })).toStrictEqual(saved)
})

it('treats an omitted switch as unknown even when the sample contains a reading', async () => {
  reply('getRealtimeMetrics', {
    active_requests: 4, requests_per_minute: 12, average_response_time: 100, error_rate: 0,
    available: true, availability: { active_requests: 'available' }
  })
  const sample = await getRealtimeMetrics()
  expect(sample).not.toHaveProperty('enabled')
  expect(readRealtimeMetric(sample, 'active_requests')).toEqual({ status: 'unavailable', value: null })
})

it('distinguishes a receipt from cancellation on both order APIs', async () => {
  reply('cancelPaymentOrder', { message: 'already_paid' })
  expect((await cancellationOutcome(paymentAPI.cancelOrder(42))).message).toBe('already_paid')
  reply('cancelAdminPaymentOrder', { message: 'cancelled' })
  expect((await cancellationOutcome(adminPaymentAPI.cancelOrder(42))).message).toBe('cancelled')
})

it('reads an unfulfilled restart and submits the original order amount without taking days', async () => {
  const hold = { id: 42, status: 'FAILED', amount: 10, paid_at: '2026-12-27T09:00:00Z', subscription_restart_review: true }
  reply('getAdminPaymentOrder', { order: hold, auditLogs: [] })
  const { data } = await adminPaymentAPI.getOrder(42)
  const order = 'order' in data ? data.order : data
  expect(order.subscription_restart_review).toBe(true)
  const approval = { amount: order.amount, reason: 'late payment', deduct_balance: false, force: false }
  reply('refundAdminPaymentOrder', { success: true }, { amount: 10, reason: 'late payment', deduct_balance: false, force: false })
  expect((await adminPaymentAPI.refundOrder(order.id, approval)).data.success).toBe(true)
})
