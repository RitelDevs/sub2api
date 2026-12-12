<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    points: readonly { date: string; cost: number }[]
    locale?: string
    motion?: boolean
    bars?: boolean
  }>(),
  { locale: 'zh', motion: true },
)
const emit = defineEmits<{ inspect: [date: string] }>()
const plot = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const probe = ref<HTMLElement>()
const tooltip = ref<HTMLElement>()
const tail = ref<SVGPathElement>()
const tailGradient = ref<SVGLinearGradientElement>()
const lightId = `probe-light-${useId()}`
const cursor = ref<number | null>(null)
const reduced = ref(false)
const moving = computed(() => props.motion && !reduced.value)
const text = computed(() => {
  if (/^zh-(hant|hk|tw)/i.test(props.locale)) return ['每日實扣，選擇日期查看當天請求', '實扣', '查看請求']
  return props.locale.startsWith('zh')
    ? ['每日实扣，选择日期查看当天请求', '实扣', '查看请求']
    : ['Daily spend. Choose a date to inspect its requests.', 'spent', 'View requests']
})
const readings = computed(() => {
  const costs = props.points.map((point) => (Number.isFinite(point.cost) ? Math.max(0, point.cost) : 0))
  const ceiling = Math.max(...costs, 0) || 1
  return props.points.map((point, index) => ({
    date: point.date,
    label: point.date.slice(5, 10).replace('-', '/'),
    amount: `$${costs[index].toFixed(costs[index] > 0 && costs[index] < 0.000001 ? 10 : 6)}`,
    position: (index + 0.5) / props.points.length,
    height: (costs[index] / ceiling) * 0.78,
  }))
})
const active = computed(() => (cursor.value == null ? null : readings.value[cursor.value]))
const ticks = computed(() => {
  const count = readings.value.length
  const stride = Math.max(1, Math.ceil((count - 1) / 6))
  return readings.value.filter(
    (_, index) => index === count - 1 || (index % stride === 0 && count - index > stride * 0.7),
  )
})

const intervals = 420
const curve = computed(() => {
  const levels = readings.value.map((reading) => reading.height)
  const count = levels.length
  if (!count) return []
  const tangent = levels.map((value, index) => {
    const previous = value - (levels[index - 1] ?? value)
    const next = (levels[index + 1] ?? value) - value
    return previous * next > 0 ? (2 * previous * next) / (previous + next) : 0
  })
  return Array.from({ length: intervals + 1 }, (_, sample) => {
    const column = Math.max(0, Math.min(count - 1, (sample * count) / intervals - 0.5))
    const left = Math.floor(column)
    const right = Math.min(count - 1, left + 1)
    const mix = column - left
    const smooth = mix * mix * (3 - 2 * mix)
    return (
      levels[left] +
      smooth * (levels[right] - levels[left]) +
      mix * (1 - mix) * ((1 - mix) * tangent[left] - mix * tangent[right])
    )
  })
})

const darkStops = ['#5179ff', '#7cbdff', '#66f0dc', '#b69fff', '#ffadd8', '#ffbf79']
const lightStops = ['#3e51b3', '#2973c0', '#087f81', '#7454be', '#b63673', '#ba590b']
let colors = darkStops
let context: CanvasRenderingContext2D | null = null
let spectrum: CanvasGradient
let width = 0
let height = 0
let amplitude = 0
let frame = 0
let visible = true
let start = 0
let entering = false
let strandOffset = 0
let initialOffset = 0
let source: number[] = []
let shown: number[] = []
let targetPosition = 0
let trailingPosition = 0
let probeStart = 0
let probeOrigin = 0
let probePosition = 0
let resizing: ResizeObserver | undefined
let visibility: IntersectionObserver | undefined
let themeObserver: MutationObserver | undefined
let motionPreference: MediaQueryList | undefined

function paint(brush: CanvasRenderingContext2D, sweep: number) {
  brush.clearRect(0, 0, width, height)
  if (!shown.length) return
  const step = width / intervals
  const path = new Path2D()
  const lower = height - 1
  const baseline = shown.map((level) => lower - level * amplitude)
  for (let column = 0; column <= intervals; column++) path.lineTo(column * step, baseline[column])
  const shade = new Path2D(path)
  shade.lineTo(width, height)
  shade.lineTo(0, height)
  brush.fillStyle = spectrum
  brush.globalAlpha = 0.17
  brush.fill(shade)
  brush.strokeStyle = spectrum
  brush.lineWidth = 0.82
  const density = width < 470 ? 20 : 31
  for (let index = 1; index <= density; index++) {
    const depth = (index / density) ** 1.2
    const twist = depth * (1 - depth)
    brush.globalAlpha = 0.68 - 0.59 * depth
    brush.beginPath()
    for (let column = 0; column <= intervals; column += 2) {
      const phase = column / intervals
      const offset = Math.sin(phase * 13 - depth * 4 - strandOffset)
      const spread = depth * 0.91 + twist * offset * 0.67
      brush.lineTo(column * step, baseline[column] + spread * (lower - baseline[column]))
    }
    brush.stroke()
  }
  const fade = brush.createLinearGradient(0, 0, 0, height)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(0.65, '#ffffffcd')
  fade.addColorStop(1, '#ffffff00')
  brush.fillStyle = fade
  brush.globalAlpha = 1
  brush.globalCompositeOperation = 'destination-in'
  brush.fillRect(0, 0, width, height)
  brush.globalCompositeOperation = 'source-over'
  brush.lineJoin = 'round'
  for (const weight of [25, 15, 8, 4, 1.7]) {
    brush.lineWidth = weight
    brush.globalAlpha = weight < 2 ? 1 : 0.7 / weight
    brush.stroke(path)
  }
  if (sweep < 1) {
    const radius = width * 0.2
    const center = sweep * (width + 2 * radius) - radius * 1.44
    const prism = brush.createLinearGradient(center - radius, 0, center + radius, 0)
    prism.addColorStop(0, '#ffffff00')
    prism.addColorStop(0.58, '#ffffff99')
    prism.addColorStop(0.72, '#ffffff')
    prism.addColorStop(1, '#ffffff00')
    brush.strokeStyle = prism
    brush.lineWidth = 2.5
    brush.stroke(path)
    if (entering) {
      const mask = brush.createLinearGradient(center - radius * 0.16, 0, center + radius, 0)
      mask.addColorStop(0, 'white')
      mask.addColorStop(0.6, '#ffffff55')
      mask.addColorStop(1, '#ffffff32')
      brush.fillStyle = mask
      brush.globalCompositeOperation = 'destination-in'
      brush.fillRect(0, 0, width, height)
      brush.globalCompositeOperation = 'source-over'
    }
  }
}

function paintTail() {
  if (!tail.value || !tailGradient.value) return
  if (!probeStart || !active.value || !moving.value) {
    tail.value.removeAttribute('d')
    return
  }
  const extent = Math.max(-0.23, Math.min(0.23, trailingPosition - probePosition))
  const beginning = probePosition + extent
  const length = Math.max(1, Math.ceil(Math.abs(extent) * intervals))
  let stroke = ''
  for (let sample = 0; sample <= length; sample++) {
    const fraction = beginning - extent * (sample / length)
    const horizontal = Math.round(fraction * width * 10) / 10
    const vertical = Math.round(height - 1 - (shown[Math.round(fraction * intervals)] ?? 0) * amplitude)
    stroke += `${sample ? 'L' : 'M'}${horizontal},${vertical}`
  }
  tailGradient.value.setAttribute('x1', String(beginning * width))
  tailGradient.value.setAttribute('x2', String(probePosition * width))
  tail.value.setAttribute('opacity', String(Math.min(1, (Math.abs(extent) * width) / 20)))
  tail.value.setAttribute('d', stroke)
}

function positionProbe(position: number) {
  if (!probe.value || !tooltip.value || !active.value) return
  const horizontal = width * position
  const relative = props.bars ? active.value.height : (shown[Math.round(position * intervals)] ?? 0)
  const vertical = 1 + Math.round((props.bars ? height : amplitude) * relative)
  probe.value.style.transform = `translate3d(${horizontal}px,${-vertical}px,0)`
  probe.value.style.color = colors[Math.round(position * (colors.length - 1))]
  const shift = props.bars && vertical + 44 > height ? 43 : -14
  tooltip.value.style.transform = `translate3d(clamp(2px, ${horizontal}px - 50%, ${width - 2}px - 100%), ${-vertical + shift}px,0)`
}

function update(now: number) {
  frame = 0
  if (!visible || document.hidden) return
  if (start && context) {
    const progress = Math.min(1, Math.max(0, (now - start) / (entering ? 1020 : 400)))
    const weight = 1 - (1 - progress) ** 3
    shown = curve.value.map((level, index) => source[index] + (level - source[index]) * weight)
    strandOffset = initialOffset + (entering ? 3.2 : 1.7) * (1 - (1 - progress) ** 2)
    paint(context, progress)
    if (progress === 1) start = 0
  }
  if (probeStart) {
    const elapsed = Math.max(0, now - probeStart)
    const progress = Math.min(1, elapsed / 120)
    probePosition = targetPosition + (probeOrigin - targetPosition) * (1 - progress) ** 3
    const decay = Math.min(1, elapsed / 240)
    trailingPosition = targetPosition + (probeOrigin - targetPosition) * (1 - decay) ** 1.5
    if (decay === 1 || !active.value) probeStart = 0
  }
  paintTail()
  positionProbe(probePosition)
  if (start || probeStart) wake()
}

function wake() {
  if (!frame && visible && !document.hidden) frame = requestAnimationFrame(update)
}

function settle() {
  cancelAnimationFrame(frame)
  frame = start = probeStart = 0
  shown = curve.value
  probePosition = targetPosition
  paintTail()
  if (!visible || document.hidden) return
  if (context) paint(context, 1)
  positionProbe(probePosition)
}

function transition() {
  cursor.value = null
  if (!context || !curve.value.length || !moving.value || !visible || document.hidden) {
    settle()
    return
  }
  entering = !shown.length
  initialOffset = strandOffset
  source = entering ? curve.value.map((level) => level * 0.7) : shown
  start = performance.now()
  probeStart = 0
  wake()
}

function measure() {
  if (!plot.value) return
  width = plot.value.clientWidth
  height = plot.value.clientHeight
  if (!width || !height) return
  amplitude = Math.max(0, Math.min(height - 1, (height - 46) / 0.78))
  colors =
    plot.value.closest('[data-theme]')?.getAttribute('data-theme') === 'light' ? lightStops : darkStops
  context =
    typeof CanvasRenderingContext2D === 'undefined' ? null : (canvas.value?.getContext('2d') ?? null)
  if (context && canvas.value) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const pixelWidth = Math.round(width * ratio)
    const pixelHeight = Math.round(height * ratio)
    if (canvas.value.width !== pixelWidth) canvas.value.width = pixelWidth
    if (canvas.value.height !== pixelHeight) canvas.value.height = pixelHeight
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    spectrum = context.createLinearGradient(0, 0, width, 0)
    colors.forEach((color, index) => spectrum.addColorStop(index / (colors.length - 1), color))
    if (!shown.length && !start) {
      transition()
      return
    }
    if (!start) paint(context, 1)
  }
  positionProbe(probePosition)
}

function highlight(index: number, immediate = false) {
  const point = readings.value[index]
  if (!point || (cursor.value === index && !immediate)) return
  targetPosition = point.position
  if (immediate || cursor.value === null || !moving.value || props.bars) {
    probePosition = targetPosition
    probeStart = 0
    paintTail()
  } else {
    probeOrigin = probePosition
    probeStart = performance.now()
  }
  cursor.value = index
  positionProbe(probePosition)
  if (probeStart) wake()
}
let touchStart: number | undefined
let scrubbing = false
function pointerDown(event: PointerEvent) {
  scrubbing = false
  touchStart = event.pointerType === 'touch' ? event.clientX : undefined
  preview(event)
}
function preview(event: PointerEvent) {
  if (!plot.value || !width) return
  if (event.pointerType === 'touch' && touchStart !== undefined && Math.abs(event.clientX - touchStart) > 6)
    scrubbing = true
  const fraction = (event.clientX - plot.value.getBoundingClientRect().left) / width
  const count = readings.value.length
  highlight(Math.max(0, Math.min(count - 1, Math.floor(fraction * count))))
}
function select(event: MouseEvent, date: string) {
  if (event.detail && scrubbing) return
  emit('inspect', date)
}
function move(event: KeyboardEvent, index: number) {
  const keys: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    Home: 0,
    End: readings.value.length - 1,
  }
  if (!(event.key in keys)) return
  event.preventDefault()
  const target = Math.max(0, Math.min(keys[event.key], readings.value.length - 1))
  plot.value?.querySelectorAll('button')[target]?.focus({ preventScroll: true })
}
function motionChanged() {
  reduced.value = Boolean(motionPreference?.matches)
}
watch(curve, transition, { flush: 'post' })
watch(moving, settle)
watch(() => props.bars, measure, { flush: 'post' })
onMounted(() => {
  if (!plot.value) return
  motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  motionChanged()
  motionPreference?.addEventListener('change', motionChanged)
  document.addEventListener('visibilitychange', settle)
  if (typeof ResizeObserver !== 'undefined') {
    resizing = new ResizeObserver(measure)
    resizing.observe(plot.value)
  }
  if (typeof IntersectionObserver !== 'undefined') {
    visibility = new IntersectionObserver((entries) => {
      if (visible === entries[0].isIntersecting) return
      visible = entries[0].isIntersecting
      settle()
    })
    visibility.observe(plot.value)
  }
  const theme = plot.value.closest('[data-theme]')
  if (theme) {
    themeObserver = new MutationObserver(measure)
    themeObserver.observe(theme, { attributeFilter: ['data-theme'] })
  }
  measure()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  resizing?.disconnect()
  visibility?.disconnect()
  themeObserver?.disconnect()
  document.removeEventListener('visibilitychange', settle)
  motionPreference?.removeEventListener('change', motionChanged)
})
</script>

<template>
  <div class="spend-chart" :class="{ bars }" :data-motion="moving" :aria-label="text[0]" role="group">
    <div
      ref="plot"
      class="plot"
      style="position: relative"
      @pointermove="preview"
      @pointerdown="pointerDown"
      @pointerleave="
        (event) => {
          if (event.pointerType !== 'touch') cursor = null
        }
      "
      @pointercancel="cursor = null"
    >
      <!-- Keep the bitmap out of the measured layout even while route CSS is loading. -->
      <canvas v-if="!bars" ref="canvas" class="trace" style="position: absolute; inset: 0; width: 100%; height: 100%" aria-hidden="true" />
      <div class="positions">
        <button
          v-for="(point, index) in readings"
          :key="point.date"
          type="button"
          :tabindex="index === (cursor ?? readings.length - 1) ? 0 : -1"
          :aria-label="`${point.date} · ${text[1]} ${point.amount} · ${text[2]}`"
          :style="{ '--amount': `${point.height * 100}%` }"
          @focus="highlight(index, true)"
          @blur="cursor = null"
          @keydown="move($event, index)"
          @click="select($event, point.date)"
        >
          <span v-if="bars" :class="{ hot: index === cursor }" />
        </button>
      </div>
      <div class="probe-layer" :class="{ engaged: active }" aria-hidden="true">
        <svg v-if="!bars" class="tail" aria-hidden="true">
          <defs>
            <linearGradient :id="lightId" ref="tailGradient" gradientUnits="userSpaceOnUse" x1="0" x2="1">
              <stop offset="0" stop-color="#fff" stop-opacity="0" />
              <stop offset=".5" stop-color="#c3efff" stop-opacity=".55" />
              <stop offset="1" stop-color="#fff" />
            </linearGradient>
          </defs>
          <path
            ref="tail"
            fill="none"
            :stroke="`url(#${lightId})`"
            stroke-width="2.5"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
        </svg>
        <div ref="probe" class="crosshair"><span class="lens" /></div>
      </div>
      <output ref="tooltip" :class="{ engaged: active }" aria-live="off"
        ><template v-if="active">{{ active.label }} · {{ active.amount }}</template></output
      >
    </div>
    <div class="labels" aria-hidden="true">
      <span
        v-for="point in ticks"
        :key="point.date"
        :style="{ left: `clamp(19px, ${point.position * 100}%, 100% - 19px)` }"
        >{{ point.label }}</span
      >
    </div>
  </div>
</template>
<style scoped>
.spend-chart {
  position: relative;
  container: plot / inline-size;
  letter-spacing: 0;
  --chart-font: var(--ritel-ui, var(--mono, system-ui));
  --chart-ink: var(--ink, var(--console-text));
  --chart-mute: var(--muted, var(--console-muted));
  --chart-stroke: var(--line, var(--console-line));
}
.plot {
  height: var(--spectrum-height, clamp(158px, 16vw, 221px));
  isolation: isolate;
  touch-action: pan-y pinch-zoom;
}
.positions,
.probe-layer,
.tail {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.positions {
  display: flex;
  align-items: stretch;
}
.positions button {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: flex-end;
  position: relative;
  min-width: 0;
  outline-offset: -3px;
  padding: 0;
  background: transparent;
  border: 0;
  cursor: crosshair;
  border-radius: 0;
}
.positions button:focus-visible {
  outline: 1px solid var(--chart-mute);
}
.positions button:after {
  position: absolute;
  bottom: 0;
  width: 1px;
  height: 4px;
  background: var(--chart-mute);
  content: '';
  opacity: 0.6;
}
.positions button:active {
  transform: none;
}
.positions span {
  background: var(--bar-color, var(--chart-ink));
  height: max(1px, var(--amount));
  width: 65%;
  opacity: 0.6;
  border-radius: 2px 2px 0 0;
  transform-origin: bottom;
}
.positions .hot {
  background: var(--accent-ink, var(--console-accent-ink));
  opacity: 1;
}
.bars .plot {
  height: 110px;
}
.bars .positions button:after {
  display: none;
}
.probe-layer,
output {
  pointer-events: none;
  opacity: 0;
  z-index: 1;
}
.probe-layer {
  overflow: hidden;
}
.crosshair,
output {
  position: absolute;
  left: 0;
  bottom: 0;
}
.crosshair:before {
  content: '';
  position: absolute;
  left: -0.5px;
  top: 0;
  width: 1px;
  height: 240px;
  background: linear-gradient(currentColor, transparent);
  opacity: 0.75;
}
.crosshair:after {
  content: '';
  position: absolute;
  left: -12px;
  top: -12px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid currentColor;
  opacity: 0.44;
}
.lens {
  display: block;
  position: absolute;
  top: -5px;
  left: -5px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid currentColor;
  box-shadow:
    0 0 14px 3px currentColor,
    0 0 34px 6px currentColor;
}
.bars .lens,
.bars .crosshair:after {
  display: none;
}
output {
  padding: 7px 11px;
  background: var(--chart-ink);
  color: var(--bg, var(--console-bg));
  font: 500 11px var(--chart-font);
  font-variant-numeric: lining-nums tabular-nums;
  border-radius: 7px;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
.engaged {
  opacity: 1;
}
.spend-chart[data-motion='true'] :is(.probe-layer, output, .positions span) {
  transition: opacity var(--ag-dur-1, 120ms) var(--ag-ease-out, cubic-bezier(0.16, 1, 0.3, 1));
}
.labels {
  height: 32px;
  position: relative;
  border-top: 1px solid var(--chart-stroke);
}
.labels span {
  position: absolute;
  transform: translateX(-50%);
  top: 10px;
  font: 11px var(--chart-font);
  font-variant-numeric: lining-nums tabular-nums;
  color: var(--chart-mute);
}
@container plot (max-width:435px) {
  .labels span:nth-child(even):not(:last-child),
  .labels span:nth-last-child(2) {
    display: none;
  }
  .plot {
    height: var(--spectrum-height, 142px);
  }
  .bars .plot {
    height: 95px;
  }
}
@media (forced-colors: active) {
  .positions button {
    outline: 1px solid ButtonBorder;
  }
  .positions button:focus-visible {
    outline: 3px solid Highlight;
  }
  .lens {
    box-shadow: none;
  }
  .crosshair:after {
    border-color: CanvasText;
  }
}
</style>
