<template>
  <div ref="root" class="console-island" :data-kind="kind" :data-emphasized="emphasized || undefined" :data-open="expanded" :data-above="opensAbove" @keydown.esc="escape">
    <component
      :is="canExpand ? 'button' : 'div'"
      :id="labelId"
      ref="trigger"
      class="console-island-trigger"
      :type="canExpand ? 'button' : undefined"
      :aria-expanded="canExpand ? expanded : undefined"
      :aria-controls="canExpand ? panelId : undefined"
      :title="label"
      @click="toggle"
    >
      <span class="console-island-signal" aria-hidden="true">
        <span v-if="kind === 'working'" class="console-island-wave"><i /><i /><i /></span>
        <Icon v-else-if="kind === 'success'" name="check" size="xs" />
        <Icon v-else-if="kind === 'warning'" name="exclamationTriangle" size="xs" />
        <span v-else class="console-island-dot" />
      </span>
      <span class="console-island-label" aria-live="polite" aria-atomic="true">{{ label }}</span>
      <Icon v-if="canExpand" class="console-island-chevron" name="chevronDown" size="xs" aria-hidden="true" />
    </component>
    <div v-if="canExpand" :id="panelId" :inert="!expanded" :aria-hidden="!expanded" :aria-labelledby="labelId" :style="panelStyle" class="console-island-panel" role="region">
      <strong class="console-island-full-label">{{ label }}</strong>
      <p v-if="detail">{{ detail }}</p>
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, useSlots, watch, type CSSProperties } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { getFloatingPanelPosition } from '@/utils/floatingPanel'

const props = withDefaults(defineProps<{
  label: string
  detail?: string
  kind?: 'idle' | 'working' | 'success' | 'warning'
  expandable?: boolean
  emphasized?: boolean
}>(), { kind: 'idle', expandable: undefined })

const slots = useSlots()
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLElement | null>(null)
const expanded = ref(false)
const opensAbove = ref(false)
const panelStyle = ref<CSSProperties>()
const canExpand = computed(() => props.expandable !== false && Boolean(props.detail || slots.default))
const id = useId()
const labelId = `console-activity-${id}`
const panelId = `${labelId}-detail`

function toggle() { if (canExpand.value) expanded.value = !expanded.value }
function escape(event: KeyboardEvent) {
  if (!expanded.value) return
  event.stopPropagation()
  expanded.value = false
  trigger.value?.focus()
}
function dismissOutside(event: Event) {
  if (expanded.value && event.target instanceof Node && !root.value?.contains(event.target)) expanded.value = false
}

function placePanel() {
  const island = root.value
  if (!expanded.value || !island) return
  const rect = island.getBoundingClientRect()
  const viewport = document.documentElement.clientWidth
  const padding = 10
  const width = Math.min(300, viewport - 2 * padding)
  const alignment = getComputedStyle(island).getPropertyValue('--console-island-align').trim()
  let left = rect.right - width
  if (alignment === 'start') left = rect.left
  if (alignment === 'center') left = rect.left + (rect.width - width) / 2
  const fit = getFloatingPanelPosition({ top: rect.top, bottom: rect.bottom, left, right: left + width }, viewport, window.innerHeight, {
    alignment: 'start', viewportPadding: padding, gap: 2, maxWidth: width, maxHeightRatio: .58,
  })
  opensAbove.value = fit.bottom !== null
  panelStyle.value = {
    left: `${fit.left - rect.left}px`, right: 'auto', width: `${fit.width}px`, maxHeight: `${fit.maxHeight}px`,
    top: fit.top === null ? 'auto' : `${fit.top - rect.top}px`,
    bottom: fit.bottom === null ? 'auto' : `${fit.bottom - (window.innerHeight - rect.bottom)}px`,
  }
}

watch(canExpand, value => { if (!value) expanded.value = false })
watch(expanded, open => {
  if (open) {
    placePanel()
    window.addEventListener('resize', placePanel)
    window.addEventListener('scroll', placePanel, true)
  } else {
    window.removeEventListener('resize', placePanel)
    window.removeEventListener('scroll', placePanel, true)
  }
}, { flush: 'post' })
onMounted(() => {
  document.addEventListener('pointerdown', dismissOutside, true)
  document.addEventListener('focusin', dismissOutside)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissOutside, true)
  document.removeEventListener('focusin', dismissOutside)
  window.removeEventListener('resize', placePanel)
  window.removeEventListener('scroll', placePanel, true)
})
</script>
