<template>
  <fieldset class="appearance-picker">
    <legend class="picker-legend">{{ text.label }}</legend>
    <div class="picker-options" :style="{ '--picked': consoleDirections.indexOf(modelValue), '--choices': consoleDirections.length }">
      <span class="picker-indicator" aria-hidden="true" />
      <label v-for="direction in consoleDirections" :key="direction" class="picker-choice">
        <input
          type="radio" :name="groupName" :value="direction" :checked="modelValue === direction"
          @change="emit('update:modelValue', direction)"
        />
        <span>{{ text[direction] }}</span>
      </label>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { consoleAppearanceText, consoleDirections, type ConsoleDirection } from './appearance'

const props = defineProps<{ modelValue: ConsoleDirection; locale?: string }>()
const emit = defineEmits<{ 'update:modelValue': [direction: ConsoleDirection] }>()
const groupName = `console-appearance-${useId()}`
const text = computed(() => consoleAppearanceText(props.locale))
</script>

<style scoped>
.appearance-picker {
  flex: 0 1 auto;
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
  color: var(--console-text, #203048);
  font-family: var(--ritel-ui, system-ui, sans-serif);
}
.picker-legend {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.picker-options {
  --edge: 3px;
  display: grid;
  grid-template-columns: repeat(var(--choices), minmax(0, 1fr));
  isolation: isolate;
  position: relative;
  padding: var(--edge);
  border: 1px solid var(--console-line, #a3aebf);
  border-radius: 999px;
  background: var(--console-panel-solid, #edf0f6);
}
.picker-indicator {
  position: absolute;
  z-index: -1;
  inset: var(--edge) auto var(--edge) var(--edge);
  width: calc((100% - var(--edge) * 2) / var(--choices));
  border-radius: inherit;
  background: var(--console-accent, #4157bc);
  transform: translateX(calc(var(--picked) * 100%));
  transition: transform var(--console-settle, 240ms) var(--console-ease, ease-out);
}
.picker-choice { position: relative; display: grid; place-items: center; cursor: pointer; border-radius: inherit; }
.picker-choice input {
  position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%;
  margin: 0; opacity: 0; cursor: pointer;
}
.picker-choice span {
  display: grid;
  place-items: center;
  min-height: 34px;
  min-width: 36px;
  padding-inline: clamp(6px, .8vw, 12px);
  border-radius: inherit;
  font-size: .78rem;
  font-weight: 650;
  line-height: 1.2;
  white-space: nowrap;
}
.picker-choice input:checked + span { color: var(--console-on-accent, #fff); }
.picker-choice input:focus-visible + span { outline: 2px solid var(--console-text, #203048); outline-offset: 2px; }
@media (pointer: coarse) { .picker-choice span { min-height: 40px; } }
@media (prefers-reduced-motion: reduce) { .picker-indicator { transition: none; } }
@media (forced-colors: active) { .picker-choice input:checked + span { outline: 2px solid Highlight; } }
</style>
