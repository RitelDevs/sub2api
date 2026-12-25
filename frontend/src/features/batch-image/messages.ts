import { useI18n } from 'vue-i18n'
import type batch from '@/i18n/locales/en/batchImage'

type MessageKey = keyof typeof batch.batchImage.messages
const userErrors = new Map<string, MessageKey>([
  ['API_KEY_REQUIRED', 'authRequired'], ['401', 'authRequired'],
  ['GROUP_DISABLED', 'groupDisabled'], ['INSUFFICIENT_BALANCE', 'insufficientBalance'],
  ['INVALID_MODEL', 'invalidModel'], ['INVALID_ITEMS', 'invalidItems'],
  ['DUPLICATE_CUSTOM_ID', 'duplicateCustomId'], ['PROMPT_TOO_LONG', 'promptTooLong'],
  ['INVALID_REFERENCE_IMAGE', 'invalidReferenceImage'], ['TOO_MANY_REFERENCE_IMAGES', 'tooManyReferenceImages'],
  ['REFERENCE_IMAGES_TOO_LARGE', 'referenceImagesTooLarge'], ['TOO_MANY_OUTPUT_IMAGES', 'tooManyOutputImages'],
  ['IDEMPOTENCY_CONFLICT', 'idempotencyConflict'], ['NOT_READY', 'notReady'], ['OUTPUT_DELETED', 'outputDeleted'],
  ['ITEM_FAILED', 'itemFailed'], ['ITEM_IMAGE_INDEX_OUT_OF_RANGE', 'itemImageIndexOutOfRange'],
  ['DOWNLOAD_LIMITED', 'downloadLimited'], ['DOWNLOAD_TOO_LARGE', 'downloadTooLarge'],
  ['RECORD_DELETE_NOT_READY', 'deleteNotReady'],
])
const adminErrors = new Map<string, MessageKey>([
  ['NO_ACCOUNT_AVAILABLE', 'noCompatibleAccount'], ['UNSUPPORTED_PROVIDER', 'unsupportedProvider'],
  ['VERTEX_GCS_BUCKET_MISSING', 'vertexGcsBucketMissing'], ['VERTEX_MANAGED_GCS_BUCKET_MISSING', 'vertexGcsBucketMissing'],
  ['PROVIDER_SUBMIT_FAILED', 'providerSubmitFailed'], ['PROVIDER_MISSING_API_KEY', 'providerSubmitFailed'],
  ['PROVIDER_MISSING_SERVICE_ACCOUNT', 'providerSubmitFailed'], ['PROVIDER_UNSUPPORTED_ACCOUNT', 'providerSubmitFailed'],
  ['QUEUE_FAILED', 'queueFailed'], ['QUEUE_NOT_CONFIGURED', 'queueFailed'], ['BILLING_HOLD_FAILED', 'billingHoldFailed'],
  ['SETTLEMENT_PRICING_MISSING', 'pricingMissing'], ['RESULT_MISSING', 'resultMissing'], ['DISABLED', 'disabled'],
])

export function useBatchMessages() {
  const { t, locale } = useI18n()
  const message = (key: MessageKey) => t(`batchImage.messages.${key}`)

  function errorMessage(error: unknown, fallback: MessageKey) {
    const fields = (error ?? {}) as Record<string, unknown>
    const code = String(fields.code ?? '').trim()
    const key = code.replace(/^BATCH_IMAGE_/, '')
    const text = String(fields.message ?? '').trim()
    const user = userErrors.get(key)
    if (user) return message(user)
    let admin = adminErrors.get(key)
    if (/no compatible batch image account/i.test(text)) admin = 'noCompatibleAccount'
    if (/unsupported batch image provider/i.test(text)) admin = 'unsupportedProvider'
    if (code === '500' || code === 'INTERNAL_ERROR') admin ??= fallback

    const zh = locale.value.startsWith('zh')
    const refs = []
    if (code) refs.push(t('batchImage.messages.errorCodeRef', { code }))
    else if (fields.status) refs.push(t('batchImage.messages.httpStatusRef', { status: fields.status }))
    if (fields.requestId) refs.push(t('batchImage.messages.requestIdRef', { id: fields.requestId }))
    const reference = !refs.length ? '' : zh ? `（${refs.join('，')}）` : ` (${refs.join(', ')})`
    if (admin) return `${message(admin)}${reference} ${message('adminReference')}`
    if (!zh) return text || message(fallback)
    const detail = text ? `${message('errorReference')}：${text}` : message('adminReference')
    return `${message(fallback)}。${detail}${reference}`
  }
  return { message, errorMessage }
}
