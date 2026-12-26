<template>
  <div class="min-w-0 tabular-nums">
    <div class="metrics grid grid-cols-3 gap-1">
      <button
        v-for="key in keys" :key="key" type="button" :aria-pressed="metric === key" :disabled="data.summary[key] == null" :data-metric="key" class="metric"
        @click="metric = key"
      >
        <span>{{ t('modelPlaza.performance.' + key) }}</span>
        <strong class="ritel-number-display">{{ format(key, data.summary[key]) }}</strong>
      </button>
    </div>
    <p class="mt-5 flex flex-wrap items-baseline justify-between gap-x-4">
      <strong class="font-semibold">{{ times[active].label }} · {{ format(metric, data.buckets[active][metric]) }}</strong>
      <span class="inline-flex items-center gap-2 text-ink-muted"><i class="heat-dot" :data-heat="heat(data.buckets[active].success_rate)" />{{ t('modelPlaza.performance.success_rate') }} {{ format('success_rate', data.buckets[active].success_rate) }}</span>
    </p>
    <div class="relative mb-1 ml-16 mt-4 h-28">
      <div v-for="y in [0, 50, 100]" :key="y" class="gridline" :style="{ top: y + '%' }"><span>{{ format(metric, ceiling * (100 - y) / 100) }}</span></div>
      <svg aria-hidden="true" class="line" viewBox="0 0 240 100" preserveAspectRatio="none">
        <path :d="line" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
      </svg>
      <!-- Each target spans the plot and heat strip. Keep all 24 hours aligned even
           inside a mobile dialog, whose regular buttons have a 44px minimum. -->
      <div class="absolute inset-x-0 top-0 flex h-[calc(100%+2rem)] touch-pan-y" @touchmove.passive="scrub">
        <button
          v-for="(bucket, i) in data.buckets" :key="i" type="button" class="hour" :data-active="i === active || undefined"
          :aria-label="hourLabel(i)" :tabindex="active === i ? 0 : -1" :data-hour="i"
          @mouseenter="active = i" @focus="active = i" @click="active = i"
          @keydown.left.prevent="move($event, -1)" @keydown.right.prevent="move($event, 1)"
        >
          <span class="plot"><b v-if="points[i] != null" :style="{ top: points[i] + '%' }" /></span>
          <i class="heat" :data-heat="heat(bucket.success_rate)" />
        </button>
      </div>
    </div>
    <div class="ticks ml-16 mt-10 flex justify-between text-sm text-ink-muted">
      <span v-for="i in [0, 6, 12, 18, 23]" :key="i">{{ times[i].clock }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlazaPerformance, PlazaPerformanceMetrics } from '@/api/modelPlaza'

const props = defineProps<{ data: PlazaPerformance }>()
const { t, locale } = useI18n()
const keys = ['success_rate', 'avg_ttft_ms', 'avg_latency_ms'] as const
type Metric = keyof PlazaPerformanceMetrics
const metric = ref<Metric>(props.data.summary.avg_ttft_ms == null ? 'success_rate' : 'avg_ttft_ms')
const active = ref(props.data.buckets.length - 1)
const times = computed(() => {
  const clock = new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const day = new Intl.DateTimeFormat(locale.value, { month: 'numeric', day: 'numeric' })
  const start = Date.parse(props.data.start)
  return props.data.buckets.map((_, i) => {
    const date = new Date(start + i * props.data.bucket_seconds * 1000)
    return { clock: clock.format(date), label: `${day.format(date)} ${clock.format(date)}` }
  })
})

function format(key: Metric, value: number | null) {
  if (value == null) return t('modelPlaza.performance.missing')
  if (key === 'success_rate') return `${Number(value.toFixed(2))}%`
  return value >= 1000 ? `${Number((value / 1000).toFixed(2))} s` : `${Math.round(value)} ms`
}

function heat(rate: number | null) {
  if (rate == null) return 'none'
  return rate >= 99 ? 'good' : rate >= 95 ? 'fair' : rate >= 80 ? 'poor' : 'bad'
}

function hourLabel(i: number) {
  return [times.value[i].label, ...keys.map(key =>
    t('modelPlaza.performance.' + key) + ' ' + format(key, props.data.buckets[i][key])
  )].join(', ')
}

function scrub(event: TouchEvent) {
  const touch = event.touches[0]
  if (!touch || event.touches.length !== 1) return
  const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (!width) return
  const count = props.data.buckets.length
  active.value = Math.max(0, Math.min(count - 1, Math.floor((touch.clientX - left) * count / width)))
}

function move(event: KeyboardEvent, step: number) {
  const button = event.currentTarget as HTMLButtonElement
  const next = step > 0 ? button.nextElementSibling : button.previousElementSibling
  if (next instanceof HTMLButtonElement) next.focus()
}

const ceiling = computed(() => {
  if (metric.value === 'success_rate') return 100
  const max = Math.max(1, ...props.data.buckets.map(row => row[metric.value] ?? 0))
  const unit = Math.max(2, 10 ** Math.floor(Math.log10(max)))
  return Math.ceil(max / unit) * unit
})
const points = computed(() => props.data.buckets.map(row => {
  const value = row[metric.value]
  return value == null ? null : 100 - 100 * value / ceiling.value
}))
// Move to the next measured hour after a gap. Never connect missing samples.
const line = computed(() => points.value.map((y, i, all) => {
  if (y == null) return ''
  return `${all[i - 1] == null ? 'M' : 'L'}${10 * i + 5},${y}`
}).join(' '))
</script>

<style scoped>
.metric { display: grid; min-width: 0; padding: 14px 16px; border-radius: 10px; background: var(--ritel-surface-3); text-align: left; transition: background-color var(--ritel-duration-fx), border-radius var(--ritel-move-def); }
.metric:first-child { border-radius: 24px 10px 10px 24px; }
.metric:last-child { border-radius: 10px 24px 24px 10px; }
.metric span { font-size: .875rem; }
.metric strong { font-size: clamp(1.125rem, 2.4vw, 1.625rem); }
.metric[aria-pressed='true'] { border-radius: 24px; background: var(--ritel-primary); color: var(--ritel-on-primary); }
.metric:disabled { opacity: .5; }
.gridline { position: absolute; inset-inline: 0; height: 1px; background: var(--ritel-line); opacity: .7; }
.gridline span { position: absolute; right: 100%; margin-right: 10px; transform: translateY(-50%); color: var(--ritel-muted); font-size: .8125rem; white-space: nowrap; }
.line { position: absolute; width: 100%; height: 100%; color: var(--ritel-primary); }
.hour { position: relative; min-width: 0; min-height: 0; flex: 1; border-radius: 6px; }
.plot { position: absolute; inset: 0 0 2rem; }
.hour b { position: absolute; left: 50%; width: 7px; height: 7px; background: var(--ritel-primary); clip-path: var(--ritel-shape-circle); transform: translate(-50%, -50%); }
.hour[data-active] b { width: 20px; height: 20px; background: var(--ritel-dot); clip-path: var(--ritel-shape-cookie4); }
.heat { position: absolute; inset: auto 1px 0; height: 14px; border-radius: 5px; }
.hour[data-active] .heat { height: 20px; }
.heat-dot { width: 12px; height: 12px; border-radius: 4px; }
[data-heat='none'] { background: var(--ritel-surface-4); }
[data-heat='good'] { background: var(--ritel-leaf); }
[data-heat='fair'] { background: var(--ritel-leaf-mid); }
[data-heat='poor'] { background: var(--ritel-gold); }
[data-heat='bad'] { background: var(--ritel-danger); }
@media (max-width: 480px) {
  .metrics { grid-template-columns: minmax(0, 1fr); }
  .metric { grid-template-columns: minmax(0, 1fr) auto; gap: 4px; align-items: center; min-height: 44px; padding: 8px 12px; }
  .metric:first-child { border-radius: 20px 20px 10px 10px; }
  .metric:last-child { border-radius: 10px 10px 20px 20px; }
  .ticks > :nth-child(even) { display: none; }
}
</style>
