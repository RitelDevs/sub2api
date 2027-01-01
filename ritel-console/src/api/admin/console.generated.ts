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

export interface UserAnnualWrappedSummary {
  total_tokens: number
  input_tokens: number
  cache_read_tokens: number
  cache_creation_tokens: number
  output_tokens: number
  cache_hit_rate: number
  requests: number
  active_days: number
  longest_streak: number
  total_cost: number
  actual_cost: number
  wallet_debit: number
  subscription_cost: number
  image_count: number
  video_count: number
  first_request_at: string | null
  peak_day: string | null
  peak_day_tokens: number
  peak_month: number
}

export interface UserAnnualWrappedMonth {
  month: number
  tokens: number
  requests: number
  total_cost: number
  actual_cost: number
  top_model: string
}

export interface UserAnnualWrappedModel {
  model: string
  tokens: number
  share: number
  requests: number
  total_cost: number
  actual_cost: number
}

export interface UserAnnualWrapped {
  scope: "site_only"
  year: number
  timezone: string
  generated_at: string
  summary: UserAnnualWrappedSummary
  monthly: Array<UserAnnualWrappedMonth>
  top_models: Array<UserAnnualWrappedModel>
}

export interface RequestFailoverSettings {
  enabled: boolean
  first_output_seconds: number
  high_effort_first_output_seconds: number
  max_timeout_switches: number
}

export type RequestFailoverPatch = Partial<RequestFailoverSettings>
