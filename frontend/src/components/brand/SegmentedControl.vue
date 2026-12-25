<template>
  <div ref="root" class="button-group is-scrollable" role="radiogroup" :aria-label="label">
    <button
      v-for="(option, index) in options"
      :key="String(option.value)"
      type="button"
      role="radio"
      :data-testid="testIdPrefix ? `${testIdPrefix}-${option.value}` : undefined"
      :aria-checked="option.value === modelValue"
      :tabindex="index === focusIndex ? 0 : -1"
      :disabled="disabled || option.disabled"
      @click="choose(option.value)"
      @keydown="move($event, index)"
    ><slot :option="option">{{ option.label }}</slot></button>
  </div>
</template>

<script setup lang="ts" generic="T extends string | number | boolean">
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps<{ modelValue: T; options: readonly { value: T; label: string; disabled?: boolean }[]; label: string; disabled?: boolean; testIdPrefix?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()
const root = ref<HTMLElement | null>(null)
const focusIndex = computed(() => {
  const selected = props.options.findIndex(option => !option.disabled && option.value === props.modelValue)
  return selected < 0 ? props.options.findIndex(option => !option.disabled) : selected
})
watch([root, focusIndex], () => {
  const list = root.value
  const active = list?.querySelector<HTMLElement>('[aria-checked="true"]')
  if (!list || !active || list.scrollWidth <= list.clientWidth) return
  const viewport = list.getBoundingClientRect()
  const button = active.getBoundingClientRect()
  if (button.left < viewport.left || button.right > viewport.right) {
    list.scrollLeft += button.left - viewport.left - (list.clientWidth - button.width) / 2
  }
}, { flush: 'post' })

function choose(value: T) { if (value !== props.modelValue) emit('update:modelValue', value) }
async function move(event: KeyboardEvent, index: number) {
  const count = props.options.length
  const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0
  let next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : step ? (index + step + count) % count : -1
  if (next < 0) return
  event.preventDefault()
  for (let tried = 0; tried < count && props.options[next]?.disabled; tried++) next = (next + (step || (event.key === 'End' ? -1 : 1)) + count) % count
  const target = props.options[next]
  if (!target || target.disabled) return
  choose(target.value)
  await nextTick()
  root.value?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
}
</script>
