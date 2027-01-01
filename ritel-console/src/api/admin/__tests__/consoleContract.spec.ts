import { afterEach, expect, it, vi } from 'vitest'
import contract from '../../../../../contracts/console.openapi.json'
import { cancellationOutcome } from '@/components/payment/orderPaymentState'
import { paymentAPI } from '../../payment'
import { adminPaymentAPI } from '../payment'
import { apiClient } from '../../client'
import { getSettings, updateSettings, getRequestFailoverSettings, updateRequestFailoverSettings } from '../settings'
import { getProviderUsage, addProviderAccounts, removeProviderAccount } from '../matureProviders'
import { getPriorityConfig, getPrioritySnapshot, savePriorityConfig } from '../priorityScheduling'
import { importSupplierAccounts, type SupplierImportItem } from '../../supplier'
import { getSupplierSettings, saveSupplierSettings } from '../suppliers'
import { getRealtimeMetrics, readRealtimeMetric } from '../dashboard'

vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))
const originalAdapter = apiClient.defaults.adapter
afterEach(() => { apiClient.defaults.adapter = originalAdapter; vi.unstubAllEnvs() })

// Keep the real base URL, JSON serialization and response interceptor.
function reply(operation: string, data: unknown, expectedBody?: unknown, rawStatus?: number) {
  apiClient.defaults.adapter = async config => {
    const url = new URL(apiClient.getUri(config), location.origin)
    const path = url.pathname.replace('/orders/42', '/orders/{id}').replace('/providers/42', '/providers/{id}').replace('/accounts/73', '/accounts/{account_id}')
    expect(contract.paths).toHaveProperty([path, config.method!, 'operationId'], operation)
    if (['getCheckoutInfo', 'createPaymentOrder', 'quotePayment'].includes(operation)) {
      const dfy = operation === 'getCheckoutInfo' || JSON.parse(config.data).payment_type === 'dfy_checkout'
      expect(url.searchParams.getAll('dfy_checkout')).toEqual(dfy ? ['v1'] : [])
    }
    if (operation === 'getProviderUsage') expect(url.searchParams.get('ids')).toBe('42,43')
    if (operation === 'addProviderAccounts') expect(config.headers.get('Idempotency-Key')).toBeTruthy()
    if (rawStatus) expect(contract.paths).toHaveProperty([path, config.method!, 'responses', String(rawStatus)])
    if (expectedBody !== undefined) expect(JSON.parse(config.data)).toEqual(expectedBody)
    return { config, status: rawStatus ?? 200, statusText: 'OK', headers: {}, data: rawStatus ? data : { code: 0, message: 'success', data } }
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

it('does not advertise or submit hosted checkout outside the preview build', async () => {
  const adapter = vi.fn(async (config: import('axios').InternalAxiosRequestConfig) => {
    expect(apiClient.getUri(config)).not.toContain('dfy_checkout')
    return { config, status: 200, statusText: 'OK', headers: {}, data: { code: 0, data: {} } }
  })
  apiClient.defaults.adapter = adapter
  await paymentAPI.getCheckoutInfo()
  const request = { payment_type: 'dfy_checkout', amount: 10, order_type: 'balance' as const }
  await expect(paymentAPI.quote(request)).rejects.toThrow('Hosted checkout disabled')
  await expect(paymentAPI.createOrder(request)).rejects.toThrow('Hosted checkout disabled')
  expect(adapter).toHaveBeenCalledTimes(1)
})

it('DFY checkout keeps the hosted method separate on reads, order creation and provider writes', async () => {
  vi.stubEnv('MODE', 'dfy-preview')
  const type = 'dfy_checkout'
  const methods = { wxpay: { available: true, currency: 'CNY' }, [type]: { payment_type: type, currency: 'CNY' } }
  reply('getCheckoutInfo', { methods, balance_disabled: false, payment_enabled: true })
  expect((await paymentAPI.getCheckoutInfo()).data.methods).toEqual(methods)
  const request = { order_type: 'balance', payment_type: type, is_mobile: false, amount: 10, payment_source: 'hosted_redirect' }
  reply('createPaymentOrder', { order_id: 42, payment_type: type }, request)
  expect((await paymentAPI.createOrder(request)).data.payment_type).toBe(type)
  for (const method of [type, 'wxpay', 'gelv']) {
    const quote = { payment_type: method, order_type: 'balance' as const, amount: 10 }
    reply('quotePayment', {}, quote)
    await paymentAPI.quote(quote)
    if (method === type) continue
    reply('createPaymentOrder', {}, quote)
    await paymentAPI.createOrder(quote)
  }
  const provider = {
    provider_key: type, enabled: false, name: 'Offline', supported_types: [type], payment_mode: 'redirect',
    config: { currency: 'CNY', partnerSecret: 'synthetic'.repeat(6) }, refund_enabled: false, allow_user_refund: false,
  }
  reply('createPaymentProvider', { ...provider, id: 42, config: { currency: 'CNY' } }, provider)
  expect((await adminPaymentAPI.createProvider(provider)).data.config).toEqual({ currency: 'CNY' })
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

it('reads request failover from its own endpoint and transmits only explicit false and zero', async () => {
  const initial = { enabled: true, first_output_seconds: 45, high_effort_first_output_seconds: 180, max_timeout_switches: 3 }
  reply('getRequestFailoverSettings', initial)
  expect(await getRequestFailoverSettings()).toEqual(initial)
  const [patch] = contract.components.schemas.RequestFailoverPatch.examples
  reply('updateRequestFailoverSettings', { ...initial, ...patch }, patch)
  expect(await updateRequestFailoverSettings(patch)).toEqual({ ...initial, ...patch })
})

it('keeps the performance scope of a historical snapshot separate from the saved config', async () => {
  reply('getPriorityConfig', { enabled: true, performance_scope: 'account' })
  const config = await getPriorityConfig()
  const next = { ...config, performance_scope: 'model' as const }
  reply('savePriorityConfig', next, { enabled: true, performance_scope: 'model' })
  expect(await savePriorityConfig(next)).toEqual(next)
  reply('getPrioritySnapshot', { snapshot: config })
  expect((await getPrioritySnapshot())?.performance_scope).toBe('account')
})

it('reads shared usage by provider IDs and detaches only the returned account', async () => {
  const usage = { provider_id: 42, in_use: null, accounts: [] }
  reply('getProviderUsage', { items: [usage, { ...usage, provider_id: 43, in_use: 0 }] })
  expect((await getProviderUsage([42, 43])).map(row => row.in_use)).toEqual([null, 0])
  const row = { name: 'Example', api_key: 'fixture', concurrency: 0 }
  const result = { index: 0, status: 'linked', account_id: 73 }
  reply('addProviderAccounts', { items: [result] }, { platform: 'openai', group_ids: [], items: [row] })
  const [account] = await addProviderAccounts(42, { platform: 'openai', group_ids: [], items: [row] })
  reply('removeProviderAccount', { removed: 73 })
  expect(await removeProviderAccount(42, account.account_id!)).toBe(73)
})

it('accepts raw supplier replies, preserving empty overrides, zero rates and ordered batch receipts', async () => {
  const settings = { rules: [], overrides: { '9': [] } }
  reply('saveSupplierSettings', '', settings, 204)
  await saveSupplierSettings(settings)
  reply('getSupplierSettings', settings, undefined, 200)
  expect(await getSupplierSettings()).toEqual(settings)
  const items: SupplierImportItem[] = ['First', 'Second'].map(name => ({
    name, platform: 'openai', type: 'apikey', credentials: { api_key: `fixture-${name}`, base_url: '' }, declared_rate: 0,
    supply_allow_distillation_group: false, supply_forbid_distillation: true, supply_forbid_coding_annotation: false,
  }))
  const receipt = { id: 81, review_status: 'pending', schedulable: false }
  reply('importSupplierAccounts', receipt, items[0], 201)
  expect(await importSupplierAccounts([items[0]], () => true)).toEqual({ kind: 'created', rows: [{ ...receipt, name: 'First' }] })
  const batch = [82, 83].map(id => ({ id, review_status: 'approved', schedulable: true }))
  reply('importSupplierAccounts', { items: batch }, { items }, 201)
  expect(await importSupplierAccounts(items, () => true)).toEqual({ kind: 'created', rows: batch.map((row, i) => ({ ...row, name: items[i].name })) })
})
