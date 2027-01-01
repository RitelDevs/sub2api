/**
 * User Payment API endpoints
 * Handles payment operations for regular users
 */

import { isDfyPreview } from '@/utils/dfyPreview'
import type { CancellationResult } from './admin/console.generated'
import { apiClient } from './client'
import type { BalanceSubscriptionRequest, BalanceSubscriptionResult } from '@/types/payment'
import type {
  PaymentConfig,
  SubscriptionPlan,
  MethodLimitsResponse,
  CheckoutInfoResponse,
  CreateOrderRequest,
  PaymentQuoteRequest,
  PaymentQuoteResponse,
  CreateOrderResult,
  PaymentOrder,
  RetailQuote,
  SquarespaceClaimChallenge
} from '@/types/payment'
import type { BasePaginationResponse } from '@/types'

export interface PublicOrderVerifyResult {
  out_trade_no: string
  status: string
  paid: boolean
  paid_at?: string
  completed_at?: string
  created_at: string
  expires_at: string
  payment_type?: string
  retail_quote?: RetailQuote
  retail_pricing?: boolean
}

export interface CryptoCheckout {
  network_status?: 'healthy' | 'delayed' | 'checking'
  order_id: number
  out_trade_no: string
  status: string
  network: string
  crypto: string
  address: string
  crypto_amount: string
  fiat_amount: string
  currency: string
  expires_at: string
  confirming: boolean
  transaction_hash?: string
}

// Version negotiation only. The backend still checks the user, device and enabled instance.
const dfyCapability = { dfy_checkout: 'v1' } as const

export const paymentAPI = {
  claimBinanceOrder(id: number, binanceOrderId: string) {
    return apiClient.post<PaymentOrder>(`/payment/orders/${id}/binance-claim`, { binance_order_id: binanceOrderId })
  },
  getCryptoCheckout(outTradeNo: string) {
    return apiClient.get<CryptoCheckout>(`/payment/crypto/${encodeURIComponent(outTradeNo)}`)
  },
  /** Get payment configuration (enabled types, limits, etc.) */
  getConfig() {
    return apiClient.get<PaymentConfig>('/payment/config')
  },

  /** Get available subscription plans */
  getPlans() {
    return apiClient.get<SubscriptionPlan[]>('/payment/plans')
  },

  buySubscriptionWithBalance(data: BalanceSubscriptionRequest) {
    return apiClient.post<BalanceSubscriptionResult>('/payment/subscription/balance', data)
  },

  /** Get all checkout page data in a single call */
  getCheckoutInfo() {
    if (!isDfyPreview()) return apiClient.get<CheckoutInfoResponse>('/payment/checkout-info')
    return apiClient.get<CheckoutInfoResponse>('/payment/checkout-info', { params: dfyCapability })
  },

  /** Get payment method limits and fee rates */
  getLimits() {
    return apiClient.get<MethodLimitsResponse>('/payment/limits')
  },

  /** Obtain a server-priced balance quote before confirming checkout. */
  quote(data: PaymentQuoteRequest) {
    if (data.payment_type === 'dfy_checkout') {
      if (!isDfyPreview()) return Promise.reject(new Error('Hosted checkout disabled'))
      return apiClient.post<PaymentQuoteResponse>('/payment/quote', data, { params: dfyCapability })
    }
    return apiClient.post<PaymentQuoteResponse>('/payment/quote', data)
  },

  /** Create a new payment order */
  createOrder(data: CreateOrderRequest) {
    if (data.payment_type === 'dfy_checkout') {
      if (!isDfyPreview()) return Promise.reject(new Error('Hosted checkout disabled'))
      const options = { params: dfyCapability, skipAuthReplay: true, headers: { 'Cache-Control': 'no-store' } }
      return apiClient.post<CreateOrderResult>('/payment/orders', data, options)
    }
    return apiClient.post<CreateOrderResult>('/payment/orders', data)
  },

  /** Request a code for an official receipt, bound to the current user and local order. */
  requestSquarespaceClaimCode(localOrderId: number, receiptOrderNumber: string, payerEmail: string) {
    return apiClient.post<SquarespaceClaimChallenge>('/payment/squarespace/claim-challenge', {
      local_order_id: localOrderId,
      receipt_order_number: receiptOrderNumber,
      payer_email: payerEmail,
    })
  },

  /** Verify the one-time challenge and read back the owned order status. */
  claimSquarespacePayment(challengeToken: string, code: string) {
    return apiClient.post<PaymentOrder>('/payment/squarespace/claim', {
      challenge_token: challengeToken,
      code,
    })
  },

  /** Get current user's orders */
  getMyOrders(params?: { page?: number; page_size?: number; status?: string }) {
    return apiClient.get<BasePaginationResponse<PaymentOrder>>('/payment/orders/my', { params })
  },

  /** Get a specific order by ID */
  getOrder(id: number) {
    return apiClient.get<PaymentOrder>(`/payment/orders/${id}`)
  },

  /** Cancel a pending order */
  cancelOrder(id: number) {
    return apiClient.post<CancellationResult>(`/payment/orders/${id}/cancel`)
  },

  /** Verify order payment status with upstream provider */
  verifyOrder(outTradeNo: string) {
    return apiClient.post<PaymentOrder>('/payment/orders/verify', { out_trade_no: outTradeNo })
  },

  /** Legacy-compatible public order lookup by out_trade_no */
  verifyOrderPublic(outTradeNo: string) {
    return apiClient.post<PublicOrderVerifyResult>('/payment/public/orders/verify', { out_trade_no: outTradeNo })
  },

  /** Resolve an order from a signed resume token without auth */
  resolveOrderPublicByResumeToken(resumeToken: string) {
    return apiClient.post<PublicOrderVerifyResult>('/payment/public/orders/resolve', { resume_token: resumeToken })
  },

  /** Request a refund for a completed order */
  requestRefund(id: number, data: { reason: string }) {
    return apiClient.post(`/payment/orders/${id}/refund-request`, data)
  },

  /** Get provider instance IDs that allow user refund */
  getRefundEligibleProviders() {
    return apiClient.get<{ provider_instance_ids: string[] }>('/payment/orders/refund-eligible-providers')
  }
}
