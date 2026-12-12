<template>
  <section
    ref="instrument"
    class="prism-optics"
    :aria-labelledby="titleId"
    :data-quota-state="state"
    :data-awake="awake && motion"
    :data-vial="vial"
    :data-halo="halo"
    @pointermove.passive="trackHighlight"
    @pointerleave="resetHighlight"
    @keydown.esc="closeDetails"
  >
    <button
      :id="triggerId"
      ref="trigger"
      type="button"
      class="optics-face"
      :aria-expanded="expanded"
      :aria-controls="panelId"
      :aria-label="`${label} · ${displayValue} · ${copy.details}`"
      @click="expanded = !expanded"
    >
      <span v-if="horizon" class="optics-facets" aria-hidden="true" />
      <span v-if="vial" class="optics-gauge" aria-hidden="true">
        <span class="optics-glass">
          <span class="optics-chamber">
            <span v-if="level > 0" class="optics-liquid" :style="{ height: `${level}%` }">
              <span class="optics-minerals" />
              <span class="optics-meniscus" />
            </span>
            <span v-if="state !== 'finite'" class="optics-tube-symbol">{{ state === 'unlimited' ? '∞' : '—' }}</span>
          </span>
          <span class="optics-rim" />
        </span>
        <span v-if="state === 'finite'" class="optics-scale">
          <span v-for="tick in ticks" :key="tick" :class="{ 'optics-minor-tick': tick === 25 || tick === 75 }" :style="{ top: `${100 - tick}%` }"><i /><b v-if="tick !== 25 && tick !== 75">{{ tick }}</b></span>
        </span>
      </span>
      <span class="optics-summary">
        <span :id="titleId" class="optics-label">{{ label }}</span>
        <span class="optics-reading" :class="{ 'optics-reading-empty': state !== 'finite' }">
          <span v-if="state === 'finite'" class="optics-digits">{{ percentageNumber }}<small>{{ percentSign }}</small></span>
          <span v-else-if="state === 'unlimited'" class="optics-unlimited">{{ copy.unlimited }}</span>
          <span v-else class="optics-unlimited">{{ copy.unavailable }}</span>
        </span>
        <span class="optics-caption">{{ caption }}</span>
        <span class="optics-link">{{ copy.details }}<Icon name="chevronDown" size="xs" aria-hidden="true" /></span>
      </span>
    </button>
    <div v-show="expanded" :id="panelId" class="optics-details" role="region" :aria-labelledby="titleId">
      <dl>
        <template v-if="subject"><dt>{{ copy.subject }}</dt><dd class="optics-subject">{{ subject }}</dd></template>
        <dt>{{ copy.used }}</dt><dd>{{ usedAmount }}</dd>
        <dt>{{ copy.limit }}</dt><dd>{{ validLimit === 0 ? copy.unlimited : limitAmount }}</dd>
        <template v-if="state === 'finite'"><dt>{{ copy.remaining }}</dt><dd>{{ remainingAmount }}</dd></template>
      </dl>
      <slot name="details" />
      <div v-if="$slots.actions" class="optics-actions"><slot name="actions" /></div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import Icon from '@/components/icons/Icon.vue'

const props = withDefaults(defineProps<{
  used?: number | null
  limit?: number | null
  unit?: 'USD' | 'tokens'
  title?: string
  subject?: string
  locale?: string
  motion?: boolean
  halo?: boolean
  horizon?: boolean
  vial?: boolean
}>(), { unit: 'USD', locale: 'en', motion: true, halo: true, horizon: true, vial: true })

const words = {
  en: { quota: 'Quota usage', context: 'Context usage', used: 'Used', limit: 'Limit', remaining: 'Remaining', subject: 'Object', details: 'Usage details', unlimited: 'Unlimited', unavailable: 'Unavailable', unknown: 'Not reported' },
  zh: { quota: '额度使用率', context: '上下文使用率', used: '已用', limit: '总额度', remaining: '剩余', subject: '所属对象', details: '用量明细', unlimited: '无限额', unavailable: '数据待定', unknown: '暂无数据' },
  'zh-Hant-HK': { quota: '額度使用率', context: '內容用量', used: '已用', limit: '總額度', remaining: '剩餘', subject: '所屬對象', details: '用量明細', unlimited: '無限額', unavailable: '資料待定', unknown: '暫無資料' },
} as const

const language = computed(() => /^zh-(Hant|HK|TW)/i.test(props.locale) ? 'zh-Hant-HK' : /^zh/i.test(props.locale) ? 'zh' : 'en')
const copy = computed(() => words[language.value])
const label = computed(() => props.title || (props.unit === 'tokens' ? copy.value.context : copy.value.quota))
const ticks = [0, 25, 50, 75, 100]
const finiteAmount = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const validUsed = computed(() => finiteAmount(props.used))
const validLimit = computed(() => finiteAmount(props.limit))
const state = computed(() => {
  if (validLimit.value === 0) return 'unlimited'
  if (validLimit.value === null || validUsed.value === null) return 'unknown'
  return 'finite'
})
const ratio = computed(() => state.value === 'finite' ? validUsed.value! / validLimit.value! : 0)
const level = computed(() => Math.min(1, ratio.value) * 100)
const formatPercentage = computed(() => new Intl.NumberFormat(language.value, { style: 'percent', maximumFractionDigits: 1 }))
const percentageParts = computed(() => formatPercentage.value.formatToParts(ratio.value))
const percentageNumber = computed(() => percentageParts.value.filter(part => part.type !== 'percentSign' && part.type !== 'literal').map(part => part.value).join(''))
const percentSign = computed(() => percentageParts.value.find(part => part.type === 'percentSign')?.value || '%')
const displayValue = computed(() => state.value === 'finite' ? formatPercentage.value.format(ratio.value) : state.value === 'unlimited' ? copy.value.unlimited : copy.value.unknown)
const formatter = computed(() => new Intl.NumberFormat(language.value, props.unit === 'USD'
  ? { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 6 }
  : { maximumFractionDigits: 0 }))

function formatAmount(value: number | null) {
  if (value === null) return copy.value.unknown
  const amount = formatter.value.format(value)
  return props.unit === 'tokens' ? `${amount} tokens` : amount
}

const usedAmount = computed(() => formatAmount(validUsed.value))
const limitAmount = computed(() => formatAmount(validLimit.value))
const remainingAmount = computed(() => formatAmount(Math.max(0, (validLimit.value ?? 0) - (validUsed.value ?? 0))))
const caption = computed(() => {
  if (state.value === 'finite') return `${usedAmount.value} / ${limitAmount.value}`
  if (validUsed.value !== null) return `${copy.value.used} ${usedAmount.value}`
  if (validLimit.value !== null && validLimit.value > 0) return `${copy.value.limit} ${limitAmount.value}`
  return copy.value.unknown
})

const uid = useId()
const titleId = `prism-optics-${uid}-title`
const triggerId = `prism-optics-${uid}-toggle`
const panelId = `prism-optics-${uid}-details`
const instrument = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const expanded = ref(false)
const awake = ref(false)
let inViewport = false
let preference: MediaQueryList | undefined
let observer: IntersectionObserver | undefined

function closeDetails(event: KeyboardEvent) {
  if (!expanded.value) return
  event.stopPropagation()
  expanded.value = false
  trigger.value?.focus()
}
function updateAwake() {
  awake.value = props.motion && !document.hidden && !preference?.matches && inViewport
  if (!awake.value) resetHighlight()
}
function trackHighlight(event: PointerEvent) {
  const root = instrument.value
  if (!root || !awake.value || !props.halo || event.pointerType !== 'mouse') return
  const rect = root.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const x = Math.max(0, Math.min(100, (event.clientX - rect.left) * 100 / rect.width))
  const y = Math.max(0, Math.min(100, (event.clientY - rect.top) * 100 / rect.height))
  root.style.setProperty('--vial-light-x', `${x.toFixed(1)}%`)
  root.style.setProperty('--vial-light-y', `${y.toFixed(1)}%`)
}
function resetHighlight() {
  instrument.value?.style.removeProperty('--vial-light-x')
  instrument.value?.style.removeProperty('--vial-light-y')
}

watch(() => props.motion, updateAwake)
watch(() => props.halo, enabled => { if (!enabled) resetHighlight() })
onMounted(() => {
  preference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  preference?.addEventListener?.('change', updateAwake)
  document.addEventListener('visibilitychange', updateAwake)
  if (typeof IntersectionObserver !== 'undefined' && instrument.value) {
    observer = new IntersectionObserver(entries => {
      inViewport = !!entries[0]?.isIntersecting
      updateAwake()
    })
    observer.observe(instrument.value)
  } else { inViewport = true; updateAwake() }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  preference?.removeEventListener?.('change', updateAwake)
  document.removeEventListener('visibilitychange', updateAwake)
})
</script>

<style scoped src="./prism-optics.css"></style>
