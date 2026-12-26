export const DEFAULT_POOL_RETRIES = 3
export const MAX_POOL_RETRIES = 10
export const DEFAULT_RETRY_CODES = '401, 403, 429'

export function isHttpStatus(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599
}

export function statusCodes(values: unknown[]): number[] {
  const codes = values.map(value => typeof value === 'string' ? Number(value.trim()) : value)
  return [...new Set(codes.filter(isHttpStatus))].sort((a, b) => a - b)
}

function retryCount(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(MAX_POOL_RETRIES, Math.trunc(value))) : DEFAULT_POOL_RETRIES
}

export function readPoolMode(credentials: Record<string, unknown> = {}, bedrock = false) {
  const count = credentials.pool_mode_retry_count
  const codes = credentials.pool_mode_retry_status_codes
  return {
    enabled: credentials.pool_mode === true,
    // Legacy Bedrock credentials only accept numeric counts. API keys can contain strings.
    retries: bedrock && !(typeof count === 'number' && count >= 0)
      ? DEFAULT_POOL_RETRIES : retryCount(Number(count ?? DEFAULT_POOL_RETRIES)),
    codes: Array.isArray(codes) ? statusCodes(codes).join(', ') : ''
  }
}
export type PoolModeDraft = ReturnType<typeof readPoolMode>

export function applyPoolMode(credentials: Record<string, unknown>, draft: PoolModeDraft) {
  delete credentials.pool_mode_retry_status_codes
  if (!draft.enabled) {
    delete credentials.pool_mode
    delete credentials.pool_mode_retry_count
    return
  }
  credentials.pool_mode = true
  credentials.pool_mode_retry_count = retryCount(draft.retries)
  const codes = statusCodes(draft.codes.split(/[,\s]+/))
  if (codes.length) credentials.pool_mode_retry_status_codes = codes
}

export function applyCustomErrorCodes(credentials: Record<string, unknown>, enabled: boolean, codes: number[]) {
  if (enabled) {
    credentials.custom_error_codes_enabled = true
    credentials.custom_error_codes = statusCodes(codes)
  } else {
    delete credentials.custom_error_codes_enabled
    delete credentials.custom_error_codes
  }
}
