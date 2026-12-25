import type { AdminUsageLog, CustomerCacheCostKind, UsageLog } from '@/types'
import { BILLING_MODE_TOKEN, imageUnitPrice, isImageUsage } from '@/utils/billingMode'
import { customerCachePrices, customerCostSnapshot, customerCostsUnknown, modelSaleLines, type CostComponent } from '@/utils/customerCostDetails'
import { formatMultiplier } from '@/utils/formatters'
import {
  formatImageBillingSize, formatImageInputSize, formatImageOutputSize, formatImageSizeBreakdown,
  formatImageSizeSource, textInputTokens, textOutputTokens,
} from '@/utils/imageUsage'
import { formatTokenPricePerMillion } from '@/utils/usagePricing'
import { accountBilled, cacheRateDisplay, serviceTierLabel, type Translate } from './usageTableFormat'

interface DetailLine {
  label: string
  value: string
  badge?: string
  title?: string
  testId?: string
}

interface Breakdown {
  lines: DetailLine[]
  summary: (DetailLine & { separated?: boolean })[]
}

// Image tokens are included in the recorded totals. The same split drives counts and prices.
function tokenParts(row: UsageLog) {
  return [
    {
      tokens: textInputTokens(row), cost: 'input_cost', countLabel: 'admin.usage.inputTokens',
      costLabel: 'admin.usage.inputCost', priceLabel: 'usage.inputTokenPrice',
    },
    {
      tokens: row.image_input_tokens ?? 0, cost: 'image_input_cost', countLabel: 'usage.imageInputTokens',
      costLabel: 'usage.imageInputCost', priceLabel: 'usage.imageInputTokenPrice',
    },
    {
      tokens: textOutputTokens(row), cost: 'output_cost', countLabel: 'admin.usage.outputTokens',
      costLabel: 'admin.usage.outputCost', priceLabel: 'usage.outputTokenPrice',
    },
    {
      tokens: row.image_output_tokens ?? 0, cost: 'image_output_cost', countLabel: 'usage.imageOutputTokens',
      costLabel: 'usage.imageOutputCost', priceLabel: 'usage.imageOutputTokenPrice',
    },
  ] as const
}

function cacheWrites(row: UsageLog, t: Translate): DetailLine[] {
  if ((row.cache_creation_tokens ?? 0) <= 0) return []
  const buckets = [
    { badge: '5m', tokens: row.cache_creation_5m_tokens, label: 'admin.usage.cacheCreation5mTokens' },
    { badge: '1h', tokens: row.cache_creation_1h_tokens, label: 'admin.usage.cacheCreation1hTokens' },
    { badge: '30m', tokens: row.cache_creation_30m_tokens ?? 0, label: 'admin.usage.cacheCreationTokens' },
    { badge: '12h', tokens: row.cache_creation_12h_tokens ?? 0, label: 'admin.usage.cacheCreationTokens' },
  ].filter(bucket => bucket.tokens > 0)
  if (!buckets.length) {
    return [{ label: t('admin.usage.cacheCreationTokens'), value: row.cache_creation_tokens.toLocaleString() }]
  }
  return buckets.map(({ badge, tokens, label }) => ({ badge, label: t(label), value: tokens.toLocaleString() }))
}

export function tokenBreakdown(row: UsageLog, showCacheRate: boolean, t: Translate): Breakdown {
  const lines: DetailLine[] = tokenParts(row)
    .filter(part => part.tokens > 0)
    .map(part => ({ label: t(part.countLabel), value: part.tokens.toLocaleString() }))
  lines.push(...cacheWrites(row, t))
  if (row.cache_ttl_overridden) {
    const billedAsHour = row.cache_creation_1h_tokens > 0
    lines.push({
      label: t('usage.cacheTtlOverriddenLabel'), badge: billedAsHour ? 'R-5m' : 'R-1H',
      value: t(billedAsHour ? 'usage.cacheTtlOverridden1h' : 'usage.cacheTtlOverridden5m'),
    })
  }
  if (row.cache_read_tokens > 0) {
    lines.push({ label: t('admin.usage.cacheReadTokens'), value: row.cache_read_tokens.toLocaleString() })
  }
  const cache = showCacheRate && cacheRateDisplay(row, t)
  if (cache) lines.push({ label: t('usage.latencyCacheRate'), ...cache })
  const total = (row.input_tokens || 0) + (row.output_tokens || 0) + (row.cache_creation_tokens || 0) + (row.cache_read_tokens || 0)
  return { lines, summary: [{ label: t('usage.totalTokens'), value: total.toLocaleString(), separated: true }] }
}

const amount = (value: number | null | undefined) => `$${(value ?? 0).toFixed(8)}`

function imagePrices(row: UsageLog, t: Translate): DetailLine[] {
  const lines = [
    { label: t('usage.imageCount'), value: `${row.image_count}${t('usage.imageUnit')}` },
    { label: t('usage.imageBillingSize'), value: formatImageBillingSize(row, t) },
    { label: t('usage.imageSizeSource'), value: formatImageSizeSource(row, t) },
    { label: t('usage.imageInputSize'), value: formatImageInputSize(row, t) },
    { label: t('usage.imageOutputSize'), value: formatImageOutputSize(row, t) },
  ]
  const sizes = formatImageSizeBreakdown(row)
  if (sizes) lines.push({ label: t('usage.imageSizeBreakdown'), value: sizes })
  lines.push(
    { label: t('usage.imageUnitPrice'), value: amount(imageUnitPrice(row)) },
    { label: t('usage.imageTotalPrice'), value: amount(row.total_cost) },
  )
  return lines
}

function cachePriceLabel(kind: CustomerCacheCostKind, t: Translate): string {
  if (kind === 'read') return t('usage.cacheReadTokenPrice')
  if (kind === 'read_image') return t('usage.imageCacheReadTokenPrice')
  if (kind === 'write') return t('usage.cacheWriteTokenPrice')
  return t('usage.cacheWriteTTLTokenPrice', { ttl: kind.slice(6) })
}

export function costBreakdown(row: AdminUsageLog, showAccountBilling: boolean, t: Translate): Breakdown {
  const lines: DetailLine[] = []
  const snapshot = customerCostSnapshot(row)
  const unavailable = !snapshot && customerCostsUnknown(row)
  const customer = snapshot ?? row
  const perMillion = (cost: number | null, tokens: number) => {
    const price = cost === null ? '—' : formatTokenPricePerMillion(cost, tokens)
    return `${price} ${t('usage.perMillionTokens')}`
  }
  // Keep the recorded charge lines and use the customer quote for their amounts.
  function addCharge(component: CostComponent, label: string) {
    if (row[component] > 0) lines.push({ label: t(label), value: unavailable ? '—' : amount(customer[component]) })
  }

  const penalty = row.customer_cost_details?.probe_penalty
  if (penalty) {
    lines.push({ label: t('consoleFields.probePenaltyAdjustment'), value: amount(penalty.adjustment), testId: 'probe-penalty-adjustment' })
  }
  const parts = tokenParts(row)
  for (const part of parts) addCharge(part.cost, part.costLabel)
  if (isImageUsage(row)) {
    lines.push(...imagePrices(row, t))
  } else if (!row.billing_mode || row.billing_mode === BILLING_MODE_TOKEN) {
    for (const part of parts) {
      // Only the text output price requires a positive recorded charge.
      if (part.tokens <= 0 || (part.cost === 'output_cost' && (row.output_cost ?? 0) <= 0)) continue
      const cost = unavailable ? null : customer[part.cost] ?? 0
      lines.push({ label: t(part.priceLabel), value: perMillion(cost, part.tokens) })
    }
  } else {
    lines.push({ label: t('usage.unitPrice'), value: amount(row.total_cost) })
  }
  for (const price of customerCachePrices(row)) {
    lines.push({ label: cachePriceLabel(price.kind, t), value: perMillion(price.unit_price, 1), testId: `cache-unit-${price.kind}` })
  }
  addCharge('cache_creation_cost', 'admin.usage.cacheCreationCost')
  addCharge('cache_read_cost', 'admin.usage.cacheReadCost')

  // A discounted model shows its recorded quote instead of the plain rate and original price.
  const sale = modelSaleLines(snapshot, t, amount)
  const summary: Breakdown['summary'] = [
    { label: t('usage.serviceTier'), value: serviceTierLabel(row, t) },
    ...(sale.length ? sale : [
      { label: t('usage.rate'), value: `${formatMultiplier(snapshot?.multiplier ?? row.rate_multiplier ?? 1)}x` },
      { label: t('usage.original'), value: unavailable ? '—' : amount(customer.total_cost) },
    ]),
    { label: t('usage.userBilled'), value: amount(row.actual_cost) },
  ]
  if (showAccountBilling) {
    summary.push(
      { label: t('usage.accountMultiplier'), value: `${formatMultiplier(row.account_rate_multiplier ?? 1)}x`, separated: true },
      { label: t('usage.accountBilled'), value: amount(accountBilled(row)) },
    )
  }
  return { lines, summary }
}
