<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GroupPlatform, SubscriptionType } from '@/types'
import { useAppStore } from '@/stores/app'
import { formatPeakRateWindow, sourcePeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { hasRateDiscount } from '@/utils/groupRate'
import PlatformIcon from './PlatformIcon.vue'

const props = withDefaults(defineProps<{
  name: string
  platform?: GroupPlatform
  subscriptionType?: SubscriptionType
  rateMultiplier?: number
  userRateMultiplier?: number | null
  peakRateEnabled?: boolean
  peakStart?: string
  peakEnd?: string
  peakRateMultiplier?: number
  showRate?: boolean
  truncate?: boolean
  daysRemaining?: number | null
  /** Show the effective price in place of subscription status. */
  alwaysShowRate?: boolean
  option?: boolean
}>(), { showRate: true, truncate: true })

const { t } = useI18n()
const app = useAppStore()
const rate = computed(() => props.userRateMultiplier ?? props.rateMultiplier)
const discount = computed(() => hasRateDiscount(props.rateMultiplier, props.userRateMultiplier))
const subscription = computed(() => props.subscriptionType === 'subscription' && !props.alwaysShowRate)
const subscriptionLabel = computed(() => props.daysRemaining == null ? t('groups.subscription')
  : props.daysRemaining <= 0 ? t('admin.users.expired') : t('admin.users.daysRemaining', { days: props.daysRemaining }))
const tone = computed(() => {
  if (subscription.value && props.daysRemaining != null) {
    if (props.daysRemaining <= 3) return 'badge-danger'
    if (props.daysRemaining <= 7) return 'badge-warning'
  }
  switch (props.platform) {
    case 'anthropic': case 'mistral': return 'badge-orange'
    case 'openai': case 'deepseek': return 'badge-success'
    case 'gemini': case 'zhipu': case 'composite': return 'badge-info'
    case 'antigravity': return 'badge-purple'
    case 'kimi': case 'minimax': return 'badge-primary'
    default: return 'badge-gray'
  }
})
const peak = computed(() => {
  if (!props.showRate || !props.peakRateEnabled || !props.peakStart || !props.peakEnd) return
  const fields = { peak_rate_enabled: true, peak_start: props.peakStart, peak_end: props.peakEnd, peak_rate_multiplier: props.peakRateMultiplier }
  const settings = app.cachedPublicSettings
  const zone = settings?.server_timezone || serverTimezoneLabel(settings?.server_utc_offset)
  const window = formatPeakRateWindow(fields, zone)
  return { window, title: `${t('common.peakRateTooltip', { window })} · ${sourcePeakRateWindow(fields, zone)}` }
})
</script>

<template>
  <span class="inline-flex min-w-0 max-w-full gap-1.5 text-sm" :class="option ? 'flex-1 items-start justify-between' : 'flex-wrap items-center'">
    <span class="min-w-0 max-w-full" :class="{ 'flex-1': option }">
      <span class="badge max-w-full" :class="tone">
        <PlatformIcon v-if="platform" :platform="platform" size="sm" />
        <span :class="truncate ? 'truncate' : 'min-w-0 whitespace-normal [overflow-wrap:anywhere]'">{{ name }}</span>
      </span>
      <slot />
    </span>
    <span v-if="showRate && (subscription || rate != null || peak)" class="inline-flex min-w-0 flex-wrap items-center gap-1 tabular-nums"
      :class="option ? 'max-w-[60%] justify-end text-right' : 'max-w-full'">
      <span v-if="subscription" class="badge" :class="tone">{{ subscriptionLabel }}</span>
      <span v-else-if="rate != null" class="flex min-w-0 flex-wrap items-center gap-1 [overflow-wrap:anywhere]">
        <span v-if="discount" class="text-ink-muted line-through">{{ rateMultiplier }}x</span>
        <span class="font-semibold">{{ rate }}x</span>
        <span v-if="option && !discount" class="text-ink-muted">{{ t('admin.groups.rateLabel') }}</span>
      </span>
      <span v-if="peak" class="min-w-0 whitespace-normal text-[var(--ritel-gold-deep)] [overflow-wrap:anywhere]" :title="peak.title">{{ peak.window }}</span>
    </span>
  </span>
</template>
