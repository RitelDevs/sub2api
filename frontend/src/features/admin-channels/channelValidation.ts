import {
  findModelConflict, isValidPositiveMultiplier, validateIntervals, validateReasoningEffortMultipliers,
  validateTimePricing, type PricingFormEntry,
} from '@/components/admin/channel/types'
import { saleDiscountPreview } from '@/components/admin/channel/channelPricingForm'
import type { ChannelForm, PlatformSection } from './channelForm'

type Translate = (key: string, params?: Record<string, unknown>) => string

function pricingError(entry: PricingFormEntry, t: Translate) {
  if ((entry.billing_mode === 'per_request' || entry.billing_mode === 'image') &&
      (entry.per_request_price == null || entry.per_request_price === '') && !entry.intervals.length) {
    return t('admin.channels.form.perRequestPriceRequired')
  }
  if (![entry.fast_multiplier, entry.flex_multiplier, entry.ultrafast_multiplier].every(isValidPositiveMultiplier)) {
    return t('admin.channels.form.multiplierPositive')
  }
  return validateIntervals(entry.intervals, entry.billing_mode, t) || validateTimePricing(entry.time_pricing, t)
}

function validatePlatform(section: PlatformSection, platform: string, t: Translate) {
  if (!section.group_ids.length) return { field: 'groups', message: t('admin.channels.noGroupsSelected', { platform }) }
  if (section.pricing.some(entry => !entry.models.length)) {
    return { field: 'pricing', message: t('admin.channels.emptyModelsInPricing', { platform }) }
  }
  const models = findModelConflict(section.pricing.flatMap(entry => entry.models))
  if (models) return { field: 'pricing', message: t('admin.channels.modelConflict', { model1: models[0], model2: models[1] }) }
  const mappings = findModelConflict(section.mappings.map(row => row.source.trim()))
  if (mappings) return { field: 'mapping', message: t('admin.channels.mappingConflict', { model1: mappings[0], model2: mappings[1] }) }

  function describe(entry: PricingFormEntry, message: string) {
    return `${platform} · ${entry.models.join(', ') || t('admin.channels.form.unnamed')} · ${message}`
  }
  for (const entry of section.pricing) {
    const sale = saleDiscountPreview(entry, section.platform).error
    const error = (sale && t(sale)) || validateReasoningEffortMultipliers(entry.reasoning_effort_multipliers, t) || pricingError(entry, t)
    if (error) return { field: 'pricing', message: describe(entry, error) }
  }
  for (const rule of section.rules) {
    for (const entry of rule.pricing) {
      const error = validateReasoningEffortMultipliers(entry.reasoning_effort_multipliers, t)
      if (error) return { field: 'rules', message: describe(entry, error) }
    }
  }
}

export function validateChannel(form: ChannelForm, t: Translate, platformName: (id: string) => string) {
  if (!form.name.trim()) return { tab: 'basic', field: 'name', message: t('admin.channels.nameRequired') }
  for (const section of form.platforms) {
    if (!section.enabled) continue
    const problem = validatePlatform(section, platformName(section.platform), t)
    if (problem) return { tab: section.platform, ...problem }
  }
}
