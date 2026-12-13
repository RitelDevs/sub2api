<script setup lang="ts">
import { computed } from 'vue'
import '../upstream/home-material.css'

const props = withDefaults(
  defineProps<{
    modelValue: number
    options: readonly { value: number; label: string }[]
    label: string
    motion?: boolean
  }>(),
  { motion: true },
)
const emit = defineEmits<{ 'update:modelValue': [value: number] }>()
const active = computed(() => props.options.findIndex((option) => option.value === props.modelValue))
</script>

<template>
  <div class="spectrum-switch" :data-motion="motion" role="group" :aria-label="label">
    <span
      v-if="active >= 0"
      class="switch-lens"
      aria-hidden="true"
      :style="{
        width: `calc((100% - 6px) / ${options.length})`,
        transform: `translateX(${active * 100}%)`,
      }"
    />
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :data-range="option.value"
      :aria-pressed="option.value === modelValue"
      @click="emit('update:modelValue', option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.spectrum-switch {
  position: relative;
  isolation: isolate;
  display: inline-grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  padding: 3px;
  border-radius: 99px;
  border: 1px solid var(--console-line);
  background: color-mix(in srgb, var(--prism-side) 52%, transparent);
  box-shadow: inset 0 1px 4px #0000000a;
}
.switch-lens {
  pointer-events: none;
  z-index: -1;
  position: absolute;
  inset: 3px auto 3px 3px;
  border-radius: inherit;
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--console-text) 14%, transparent),
    color-mix(in srgb, var(--console-text) 5%, transparent)
  );
  box-shadow:
    inset 0 0 0 1px var(--console-line),
    inset 0 1px 0 #ffffff16,
    0 2px 5px #0001;
}
.spectrum-switch button {
  background: transparent;
  border: 0;
  padding: 5px 13px;
  color: var(--console-muted);
  font: 500 12px/1.5 var(--ag-v2-font-sans, system-ui);
  border-radius: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.spectrum-switch button[aria-pressed='true'] {
  color: var(--console-text);
}
.spectrum-switch button:focus-visible {
  outline-offset: 0;
}
@media (hover: hover) and (pointer: fine) {
  .spectrum-switch button:hover {
    color: var(--console-text);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .spectrum-switch[data-motion='true']:not(:has(:focus-visible)) .switch-lens {
    transition: transform var(--prism-spring-duration) var(--prism-spring-ease);
  }
}
@media (max-width: 620px) {
  .spectrum-switch button {
    padding-inline: 10px;
    font-size: 11px;
    min-height: 36px;
  }
}
</style>
