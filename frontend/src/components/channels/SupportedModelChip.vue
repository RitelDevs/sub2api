<template>
  <div class="min-w-0 max-w-full">
    <button type="button" ref="triggerEl" class="model-chip" :aria-describedby="show ? tooltipId : undefined" @mouseenter="onEnter" @mouseleave="onLeave" @focusin="onEnter" @focusout="onLeave" @click.stop="onEnter">
      <PlatformIcon v-if="effectivePlatform" :platform="effectivePlatform as GroupPlatform" size="sm" />
      <span v-if="showPlatform && model.platform" class="text-ink-muted">{{ platformLabel(model.platform) }}</span>
      <span class="min-w-0 [overflow-wrap:anywhere]">{{ model.name }}</span>
    </button>

    <!-- 挂到 body，避免被卡片裁掉；坐标跟随触发元素。 -->
    <Teleport to="body">
      <div v-show="show" ref="popoverEl" :id="tooltipId" role="tooltip" class="model-popover" :style="popoverStyle" @mouseenter="onEnter" @mouseleave="onLeave">
        <p class="font-semibold">{{ model.name }}</p>
        <p v-if="!model.pricing" class="text-ink-muted">{{ noPricingLabel }}</p>
        <div v-else class="mt-2 grid gap-1.5">
          <div class="flex justify-between gap-3"><span class="text-ink-muted">{{ t(prefixKey('billingMode')) }}</span><span>{{ billingModeLabel }}</span></div>
<template v-if="model.pricing.billing_mode === BILLING_MODE_TOKEN">
          <PricingRow
            :label="t(prefixKey('inputPrice'))"
            :value="model.pricing.input_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
          <PricingRow
            :label="t(prefixKey('outputPrice'))"
            :value="model.pricing.output_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
          <PricingRow
            :label="t(prefixKey('cacheWrite5mPrice'))"
            :value="model.pricing.cache_write_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
          <PricingRow
            v-if="model.pricing.cache_write_1h_price != null"
            :label="t(prefixKey('cacheWrite1hPrice'))"
            :value="model.pricing.cache_write_1h_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
          <PricingRow
            v-if="model.pricing.cache_write_12h_price != null"
            :label="t(prefixKey('cacheWrite12hPrice'))"
            :value="model.pricing.cache_write_12h_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
          <PricingRow
            :label="t(prefixKey('cacheReadPrice'))"
            :value="model.pricing.cache_read_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
          <PricingRow
            v-if="model.pricing.image_input_price != null && model.pricing.image_input_price > 0"
            :label="t(prefixKey('imageInputPrice'))"
            :value="model.pricing.image_input_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
          <PricingRow
            v-if="model.pricing.image_output_price != null && model.pricing.image_output_price > 0"
            :label="t(prefixKey('imageOutputPrice'))"
            :value="model.pricing.image_output_price"
            :unit="t(prefixKey('unitPerMillion'))"
            :scale="perMillionScale"
          />
        </template>

        <PricingRow
          v-if="
            model.pricing.billing_mode === BILLING_MODE_PER_REQUEST &&
            model.pricing.per_request_price != null
          "
          :label="t(prefixKey('perRequestPrice'))"
          :value="model.pricing.per_request_price"
          :unit="t(prefixKey('unitPerRequest'))"
          :scale="1"
        />

        <PricingRow
          v-if="
            model.pricing.billing_mode === BILLING_MODE_IMAGE &&
            model.pricing.image_output_price != null
          "
          :label="t(prefixKey('imageOutputPrice'))"
          :value="model.pricing.image_output_price"
          :unit="t(prefixKey('unitPerRequest'))"
          :scale="1"
        />

        <PricingRow
          v-if="model.pricing.billing_mode === BILLING_MODE_VIDEO && model.pricing.per_request_price != null"
          :label="t(prefixKey('videoPrice'))"
          :value="model.pricing.per_request_price"
          :unit="t(prefixKey('unitPerSecond'))"
          :scale="1"
        />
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

/** 按 token 定价展示时的换算单位：每百万 token。 */
const perMillionScale = 1_000_000

function prefixKey(k: string): string {
  return `${props.pricingKeyPrefix}.${k}`
}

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
    return formatScaled(iv.per_request_price, 1)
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
function onEnter() {
  clearTimeout(closeTimer)
  show.value = true
  nextTick(() => {
    if (!show.value || !triggerEl.value) return
    updatePosition()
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
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
}

onBeforeUnmount(() => {
  clearTimeout(closeTimer)
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
})
</script>

<style scoped>
.model-chip { display: inline-flex; max-width: 100%; min-height: 44px; align-items: center; gap: 8px; padding: 4px 14px; border-radius: 24px; background: var(--ritel-surface-3); font-size: .9375rem; font-weight: 500; cursor: help; transition: border-radius var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.model-chip:hover, .model-chip:focus { border-radius: 22px; background: var(--ritel-surface-4); }
.model-popover { position: fixed; z-index: 50; overflow-y: auto; padding: 18px 20px; border-radius: 24px; background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); font-size: .9375rem; overflow-wrap: anywhere; }
.model-chip:active { border-radius: 12px; }
@media (prefers-reduced-motion: reduce) { .model-chip { transition: none; } }
</style>
