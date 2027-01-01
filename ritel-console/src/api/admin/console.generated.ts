// Generated from contracts/console.openapi.json by contracts/gen_console_types.py. Do not edit.

export type RealtimeMetricStatus = "available" | "no_data" | "unavailable"

export interface BalanceRetailSettings {
  balance_retail_pricing_enabled?: boolean
  balance_retail_cost_rate?: number
  balance_retail_fixed_cost_gbp?: number
  balance_retail_quote_ttl_seconds?: number
  balance_retail_fx_source?: string
  balance_retail_fx_usd_per_gbp?: number
  balance_retail_fx_cny_per_gbp?: number
  balance_retail_fx_asof?: string
  balance_retail_fx_max_age_hours?: number
}

export interface RealtimeAvailability {
  active_requests?: RealtimeMetricStatus
  requests_per_minute?: RealtimeMetricStatus
  average_response_time?: RealtimeMetricStatus
  error_rate?: RealtimeMetricStatus
}

export interface DashboardRealtimeMetrics {
  active_requests: number
  requests_per_minute: number
  average_response_time: number
  error_rate: number
  window_start?: string
  window_end?: string
  enabled?: boolean
  available?: boolean
  partial?: boolean
  availability?: RealtimeAvailability
}

export interface CancellationResult {
  message: "cancelled" | "already_paid"
}

export interface OrderReviewFlags {
  payment_review_required?: boolean
  subscription_restart_review?: boolean
  refund_reconciliation_pending?: boolean
}

export interface RefundApproval {
  amount: number
  reason?: string
  deduct_balance?: boolean
  force?: boolean
}

export interface RefundResult {
  success: boolean
  warning?: string
  require_force?: boolean
  balance_deducted?: number
  subscription_days_deducted?: number
}

export interface PriorityScopeFields {
  performance_scope?: "account" | "model"
}

export interface ProviderMember {
  id: number
  name: string
  platform: string
  status: string
  schedulable: boolean
  concurrency: number
  in_use: number
  remote_group?: string
  key_id?: string
}

export interface ProviderAccountResult {
  index: number
  status: "created" | "linked" | "member" | "failed"
  account_id?: number
  reason?: string
}

export interface SupplierInvite {
  token: string
  register_path: string
}

export interface SupplierImportResult {
  id: number
  review_status: "pending" | "approved"
  schedulable: boolean
}

export interface DfyCheckoutRequest {
  payment_type: "dfy_checkout"
  amount: number
  order_type: "balance"
  is_mobile: false
  payment_source: "hosted_redirect"
  quote_token?: string
}

export interface DfyCheckoutLaunch {
  order_id: number
  payment_type: "dfy_checkout"
  status: "PENDING"
  payment_mode: "redirect"
  currency: "CNY"
  pay_amount: number
  expires_at: string
  out_trade_no: string
  pay_url: string
}

export interface DfyProviderConfig {
  currency: "CNY"
  partnerSecret?: string
  paymentMode?: "redirect"
}

export interface RequestFailoverSettings {
  enabled: boolean
  first_output_seconds: number
  high_effort_first_output_seconds: number
  max_timeout_switches: number
}

export type RequestFailoverPatch = Partial<RequestFailoverSettings>
