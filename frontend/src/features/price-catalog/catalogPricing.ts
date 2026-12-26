import type { CatalogChange, PriceCard, PriceProfile, PriceRow } from '@/api/admin/priceCatalog'

export const fields = {
  input: 'input_cost_per_token',
  output: 'output_cost_per_token',
  read: 'cache_read_input_token_cost',
  write: 'cache_creation_input_token_cost',
} as const
export const rates = Object.keys(fields) as (keyof typeof fields)[]
export const profileLabels = {
  active: 'profileActive', preview: 'profilePreview', hidden: 'profileHidden',
} as const satisfies Record<NonNullable<PriceProfile['status']>, string>

export const currency = (row: PriceCard | null) => row?.domestic ? 'CNY' : 'USD'
export const formatPrice = (value: number | undefined, locale: string) =>
  value == null ? '—' : value.toLocaleString(locale, { maximumSignificantDigits: 12 })

// Only the four base prices come from the catalog in per-token units.
export function perMillion(row: PriceCard, key: keyof typeof fields) {
  return Number(((row[fields[key]] ?? 0) * 1e6).toPrecision(15))
}

export function matchesSearch(row: PriceRow, query: string) {
  if (!query) return true
  const { profile } = row
  return [row.model, row.litellm_provider, profile?.provider, profile?.display_name,
    ...(profile?.tags ?? []), ...(profile?.endpoints ?? [])]
    .join(' ').toLowerCase().includes(query)
}

// Profiles and tariffs are flat JSON objects, with ordered arrays for tags and endpoints.
function fieldValue(value: PriceCard[string]) {
  return typeof value === 'object' && value !== null ? JSON.stringify(value, Object.keys(value).sort()) : value
}

export function sourceFields({ before, after, evidence }: CatalogChange) {
  const changed = (card: PriceCard | null, key: string) => fieldValue(card?.[key]) !== fieldValue(after?.[key])
  const keys = [...Object.keys(before ?? {}), ...Object.keys(after ?? {})]
  const differences = new Set(keys.filter(key => changed(before, key)))
  for (const { price } of evidence ?? []) {
    for (const key of Object.keys(price ?? {})) if (changed(price, key)) differences.add(key)
  }
  return [...differences].sort()
}
