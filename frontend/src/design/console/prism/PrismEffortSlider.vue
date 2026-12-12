<template>
  <label class="prism-effort" :data-auto="!selected">
    <span class="effort-heading"><span>{{ label }}</span><output>{{ valueText }}</output></span>
    <span class="effort-well">
      <span class="effort-spectrum" aria-hidden="true" />
      <span class="effort-detents" aria-hidden="true"><i v-for="n in options.length + 1" :key="n" /></span>
      <input type="range" min="0" :max="options.length" step="1" :value="index" :aria-label="label" :aria-valuetext="valueText" @input="choose" />
    </span>
  </label>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
const props = defineProps<{ modelValue?: string; options: readonly string[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { locale } = useI18n()
const index = computed(() => props.options.indexOf(props.modelValue || '') + 1)
const selected = computed(() => props.options[index.value - 1])
const valueText = computed(() => selected.value || (locale.value.startsWith('zh') ? (/Hant|HK/.test(locale.value) ? '自動' : '自动') : 'Auto'))
function choose(event: Event) { emit('update:modelValue', props.options[Number((event.target as HTMLInputElement).value) - 1] || '') }
</script>
<style scoped>
.prism-effort { display:grid; gap:1px; margin:10px 0; padding:9px 12px 2px; border-radius:7px; border:1px solid var(--console-line); background:var(--console-panel-solid); box-shadow:var(--prism-bevel); }
.effort-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; color:var(--console-text); font:550 13px/1.3 var(--console-font); }
.effort-heading output { color:var(--console-accent-ink); font:500 12px/1.3 var(--ritel-mono,monospace); }
.effort-well { position:relative; isolation:isolate; display:block; height:38px; }
.effort-spectrum, .effort-detents { position:absolute; inset:9px 0; border-radius:20px; pointer-events:none; }
.effort-spectrum { background:radial-gradient(1.15px 1.15px at 11px 4px,#fff 80%,transparent),radial-gradient(1px 1px at 29px 11px,#fff8 65%,transparent),radial-gradient(1px 1px at 46px 7px,#d5d4ff 80%,transparent),linear-gradient(92deg,#38275f,#674aa1 45%,#a477d1 83%,#c38cce); background-size:57px 19px,77px 17px,61px 15px,100% 100%; box-shadow:inset 0 1px 2px #2a244e7a,0 0 8px #9a73d02e; }
.prism-effort[data-auto=true] .effort-spectrum { background:repeating-conic-gradient(from 165deg at 78% 28%,#b2afbb27 0 34deg,#fff7 34deg 87deg,transparent 87deg 147deg) 0 0/58px 100%,linear-gradient(170deg,#5f6b79,#cdd7e3 28%,#f6f4ea 45%,#a4a2ad 59%,#747b86 83%,#a8b8bb); }
.effort-detents { display:flex; justify-content:space-between; align-items:center; inset-inline:9px; }
.effort-detents i { width:2px; height:3px; border-radius:50%; background:#fff9; }
.prism-effort .effort-well input { position:relative; appearance:none; display:block; width:100%; height:100%; padding:0; border:0; margin:0; background:transparent; box-shadow:none; cursor:pointer; }
.effort-well input::-webkit-slider-thumb { appearance:none; width:18px; height:18px; border:1px solid #8e88a2; border-radius:50%; background:white; box-shadow:0 1px 4px #1f1a425c; }
.effort-well input::-moz-range-thumb { width:17px; height:17px; border:1px solid #8e88a2; border-radius:50%; background:white; box-shadow:0 1px 4px #1f1a425c; }
.effort-well input:focus-visible { outline:2px solid var(--console-accent-ink); outline-offset:2px; border-radius:5px; }
@media (forced-colors:active) { .prism-effort .effort-well input { appearance:auto; } }
</style>
