<template>
  <div class="-ml-2 min-w-0 max-w-full">
    <button ref="triggerEl" type="button" class="model-chip" :aria-label="text('details', { model: model.name })"
      :aria-describedby="show ? tooltipId : undefined" @mouseenter="onHover" @mouseleave="onLeave"
      @focusin="onFocus" @focusout="onLeave" @click.stop="onClick"
    >
      <PlatformIcon v-if="effectivePlatform && (showPlatform || effectivePlatform !== platformHint)" :platform="effectivePlatform as GroupPlatform" size="sm" />
      <span v-if="showPlatform && model.platform" class="text-ink-muted">{{ platformLabel(model.platform) }}</span>
      <span class="min-w-0 [overflow-wrap:anywhere]">{{ model.name }}</span>
      <Icon name="infoCircle" size="sm" aria-hidden="true" class="shrink-0 text-ink-muted" />
    </button>

    <!-- 挂到 body，避免被卡片裁掉；坐标跟随触发元素。 -->
    <Teleport to="body">
      <div v-if="show" ref="popoverEl" :id="tooltipId" role="tooltip" class="model-popover" :style="popoverStyle" @mouseenter="onEnter" @mouseleave="onLeave">
        <p class="font-semibold">{{ model.name }}</p>
        <p v-if="!model.pricing" class="text-ink-muted">{{ noPricingLabel }}</p>
        <div v-else class="mt-2 grid gap-1.5">
          <div class="flex justify-between gap-3"><span class="text-ink-muted">{{ t(prefixKey('billingMode')) }}</span><span>{{ billingModeLabel }}</span></div>
          <template v-if="model.pricing.billing_mode === BILLING_MODE_TOKEN">
            <PricingRow v-for="field in tokenFields" :key="field.label" :label="t(prefixKey(field.label))"
              :value="field.value" :unit="t(prefixKey('unitPerMillion'))" :scale="perMillionScale" />
            <p v-if="(model.pricing.image_minimum_charge ?? 0) > 0">
              {{ t('modelPlaza.currency.minimumCharge', { amount: formatScaled(model.pricing.image_minimum_charge!, 1) }) }}
            </p>
            <p v-for="(multiplier, effort) in model.pricing.reasoning_effort_multipliers" :key="effort">
              {{ t('modelPlaza.table.reasoningMultiplierBadge', { effort, multiplier }) }}
            </p>
          </template>
          <PricingRow v-else-if="fixedPrice" v-bind="fixedPrice" :scale="1" />
          <PricingRow v-if="model.pricing.billing_mode === BILLING_MODE_IMAGE && model.pricing.image_output_price != null && model.pricing.image_output_price !== fixedPrice?.value"
            :label="t(prefixKey('imageOutputPrice'))" :value="model.pricing.image_output_price" :unit="t('modelPlaza.table.perUnitImage')" :scale="1" />
          <div v-if="model.pricing.intervals?.length" class="mt-2 grid gap-1.5">
            <p class="font-semibold">{{ t(prefixKey('intervals')) }}</p>
            <div v-for="(iv, idx) in model.pricing.intervals" :key="idx" class="flex justify-between gap-3">
              <span class="text-ink-muted">{{ iv.tier_label || formatRange(iv.min_tokens, iv.max_tokens) }}</span><span class="tabular-nums">{{ formatInterval(iv, model.pricing) }}</span>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import { popoverLayout } from '@/utils/floatingPanel'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useModelText } from '@/components/modelPlaza/useModelText'
import PricingRow from './PricingRow.vue'
import { formatScaled, resolveIntervalPrices } from '@/utils/pricing'
import {
  BILLING_MODE_TOKEN,
  BILLING_MODE_PER_REQUEST,
  BILLING_MODE_IMAGE,
  BILLING_MODE_VIDEO
} from '@/constants/channel'
// 复用 api/channels.ts 的用户侧最小形态 DTO。
// admin 侧 ChannelModelPricing 字段更多，但结构上是用户 DTO 的超集，admin 视图传入可直接通过结构化子类型检查。
import type { UserPricingInterval, UserSupportedModel, UserSupportedModelPricing } from '@/api/channels'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import type { GroupPlatform } from '@/types'
import { platformLabel } from '@/utils/platformColors'

const props = withDefaults(
  defineProps<{
    model: UserSupportedModel
    /** i18n 前缀：管理端传 `admin.availableChannels.pricing`，用户端传 `availableChannels.pricing`。 */
    pricingKeyPrefix?: string
    noPricingLabel?: string
    showPlatform?: boolean
    /**
     * 当 model.platform 缺失（如 admin 聚合场景）时，用父行的平台作为兜底着色。
     * 仅用于视觉，不影响业务逻辑。
     */
    platformHint?: string
  }>(),
  {
    pricingKeyPrefix: 'availableChannels.pricing',
    noPricingLabel: '',
    showPlatform: true,
    platformHint: ''
  }
)

const effectivePlatform = computed<string>(() => props.model.platform || props.platformHint || '')

const { t } = useI18n()
const text = useModelText()

/** 按 token 定价展示时的换算单位：每百万 token。 */
const perMillionScale = 1_000_000

function prefixKey(k: string): string {
  return `${props.pricingKeyPrefix}.${k}`
}

const tokenFields = computed(() => {
  const p = props.model.pricing
  if (!p) return []
  return [
    { label: 'inputPrice', value: p.input_price },
    { label: 'outputPrice', value: p.output_price },
    { label: 'cacheWrite5mPrice', value: p.cache_write_price },
    { label: 'cacheWrite1hPrice', value: p.cache_write_1h_price ?? null, optional: true },
    { label: 'cacheWrite12hPrice', value: p.cache_write_12h_price ?? null, optional: true },
    { label: 'cacheReadPrice', value: p.cache_read_price },
    { label: 'imageInputPrice', value: p.image_input_price, optional: true },
    { label: 'imageOutputPrice', value: p.image_output_price, optional: true }
  ].filter(field => !field.optional || field.value != null)
})

const fixedPrice = computed(() => {
  const p = props.model.pricing
  if (!p) return null
  const image = p.billing_mode === BILLING_MODE_IMAGE
  const video = p.billing_mode === BILLING_MODE_VIDEO
  const value = p.per_request_price ?? (image ? p.image_output_price : null)
  if (value == null) return null
  return {
    label: image && p.per_request_price != null ? t('modelPlaza.table.perImage') : t(prefixKey(image ? 'imageOutputPrice' : video ? 'videoPrice' : 'perRequestPrice')),
    unit: image ? t('modelPlaza.table.perUnitImage') : t(prefixKey(video ? 'unitPerSecond' : 'unitPerRequest')),
    value
  }
})

const billingModeLabel = computed(() => {
  const mode = props.model.pricing?.billing_mode
  switch (mode) {
    case BILLING_MODE_TOKEN:
      return t(prefixKey('billingModeToken'))
    case BILLING_MODE_PER_REQUEST:
      return t(prefixKey('billingModePerRequest'))
    case BILLING_MODE_IMAGE:
      return t(prefixKey('billingModeImage'))
    case BILLING_MODE_VIDEO:
      return t(prefixKey('billingModeVideo'))
    default:
      return '-'
  }
})

function formatRange(min: number, max: number | null): string {
  const maxLabel = max == null ? '∞' : String(max)
  return `(${min}, ${maxLabel}]`
}

function formatInterval(iv: UserPricingInterval, pricing: UserSupportedModelPricing): string {
  if (pricing.billing_mode === BILLING_MODE_VIDEO) {
    return `${formatScaled(iv.per_request_price, 1)} ${t(prefixKey('unitPerSecond'))}`
  }
  if (pricing.billing_mode === BILLING_MODE_PER_REQUEST || pricing.billing_mode === BILLING_MODE_IMAGE) {
    const unit = pricing.billing_mode === BILLING_MODE_IMAGE ? t('modelPlaza.table.perUnitImage') : t(prefixKey('unitPerRequest'))
    return `${formatScaled(iv.per_request_price, 1)} ${unit}`
  }
  const resolved = resolveIntervalPrices(iv, pricing)
  const input = formatScaled(resolved.input_price, perMillionScale)
  const output = formatScaled(resolved.output_price, perMillionScale)
  return `${input} / ${output}`
}

// ── Popover positioning ─────────────────────────────────────────────
// Teleport-to-body + fixed positioning avoids being clipped by
// overflow-hidden ancestors (the parent table card). We re-measure on
// hover enter, scroll, and resize. Pinning to the trigger's top-center
// with a flip when the viewport edge is near keeps it aligned without a
// full-blown positioning lib.
const tooltipId = useId()
const show = ref(false)
const triggerEl = ref<HTMLElement | null>(null)
const popoverEl = ref<HTMLElement | null>(null)
const popoverStyle = ref<ReturnType<typeof popoverLayout>>()

function updatePosition() {
  const trigger = triggerEl.value
  if (!trigger) return
  popoverStyle.value = popoverLayout(trigger.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, 320, popoverEl.value?.scrollHeight || 240)
}

let closeTimer: ReturnType<typeof setTimeout> | undefined
useOwnedPopover(show, { root: () => popoverEl.value, trigger: () => triggerEl.value, close: closePopover })
// Touch browsers synthesize mouseenter when a filtered row moves under a finger.
// Only an explicit tap should open its price sheet in that case.
const canHover = () => window.matchMedia('(hover: hover)').matches
function onHover() {
  if (canHover()) onEnter()
}
function onFocus() {
  if (triggerEl.value?.matches(':focus-visible')) onEnter()
}
function onClick() {
  if (!canHover() && show.value) closePopover()
  else onEnter()
}
function dismissOutside(event: PointerEvent) {
  if (event.target instanceof Node && !triggerEl.value?.contains(event.target) && !popoverEl.value?.contains(event.target)) closePopover()
}
function onEnter() {
  clearTimeout(closeTimer)
  show.value = true
  nextTick(() => {
    if (!show.value || !triggerEl.value) return
    updatePosition()
    document.addEventListener('pointerdown', dismissOutside, true)
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
  })
}

function onLeave() {
  clearTimeout(closeTimer)
  closeTimer = setTimeout(closePopover, 120)
}

function closePopover() {
  clearTimeout(closeTimer)
  show.value = false
  document.removeEventListener('pointerdown', dismissOutside, true)
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
}

onBeforeUnmount(closePopover)
</script>

<style scoped>
.model-chip { display: inline-flex; max-width: 100%; min-height: 44px; align-items: center; gap: 6px; padding: 4px 8px; text-align: left; border-radius: 22px; font-size: 1rem; font-weight: 600; cursor: help; transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.model-chip:hover, .model-chip:focus { background: var(--ritel-surface-3); }
.model-popover { position: fixed; z-index: 50; overflow-y: auto; padding: 18px 20px; border-radius: 24px; background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); font-size: .9375rem; overflow-wrap: anywhere; }
.model-chip:active { border-radius: 12px; }
@media (prefers-reduced-motion: reduce) { .model-chip { transition: none; } }
</style>
