<template>
  <fieldset class="prism-models" :data-depth="keycaps">
    <legend>{{ label }}</legend>
    <div class="prism-model-bar">
      <code :title="modelValue">{{ modelValue }}</code>
      <button type="button" class="prism-key-toggle" :aria-pressed="keycaps" @click="keycaps = !keycaps"><Icon name="grid" size="xs" />{{ copy.depth }}</button>
    </div>
    <label v-if="options.length > 8" class="prism-key-search"><Icon name="search" size="sm" /><input v-model="query" type="search" :aria-label="copy.find" :placeholder="copy.find" /></label>
    <div v-if="visible.length" class="prism-key-board">
      <label v-for="model in visible" :key="model.id" class="prism-element" :style="{ '--key-tone': model.ink }" :title="model.id">
        <input type="radio" :name="group" :value="model.id" :aria-label="model.id" :checked="model.id === modelValue" @change="emit('update:modelValue', model.id)" />
        <span class="prism-key-face" aria-hidden="true"><small>{{ model.number }}</small><b>{{ model.symbol }}</b><span>{{ model.id }}</span><i /></span>
      </label>
    </div>
    <p v-else class="prism-key-empty">{{ copy.noMatches }} <button type="button" @click="query = ''">{{ copy.clear }}</button></p>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { prismText, usePrismPreferences } from './preferences'
const props = defineProps<{ modelValue: string; options: readonly string[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()
const { keycaps } = usePrismPreferences()
const { locale } = useI18n()
const copy = computed(() => prismText(locale.value))
const query = ref('')
const group = `prism-model-${useId()}`
const familyStyles = [
  { match: /^(gpt|o\d|openai)/i, symbol: 'Gt', ink: '#79a994' },
  { match: /^(claude|anthropic)/i, symbol: 'Cl', ink: '#c68c73' },
  { match: /^gemini/i, symbol: 'Ge', ink: '#9b8ebb' },
  { match: /^deepseek/i, symbol: 'Ds', ink: '#79a5d2' },
  { match: /^qwen/i, symbol: 'Qw', ink: '#a48bcb' },
]
const models = computed(() => props.options.map((id, index) => {
  const name = id.split('/').filter(Boolean).pop() || id
  const family = familyStyles.find(item => item.match.test(name))
  return { id, number: String(index + 1).padStart(2, '0'), symbol: family?.symbol || Array.from(name).slice(0, 2).join(''), ink: family?.ink || 'var(--prism-beam)' }
}))
const visible = computed(() => models.value.filter(item => item.id.toLowerCase().includes(query.value.trim().toLowerCase())))
watch(() => props.options, () => { query.value = '' })
</script>

<style scoped>
.prism-models { min-width:0; padding:0; margin:0; border:0; color:var(--console-text); }
.prism-models legend { margin:0 0 7px; padding:0; color:var(--console-text); font:600 .88rem/1.4 var(--console-font); }
.prism-model-bar { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
.prism-model-bar code { min-width:0; overflow-wrap:anywhere; font:500 12px/1.4 var(--ritel-mono, monospace); }
.prism-model-bar .prism-key-toggle, .prism-key-empty button { display:inline-flex; align-items:center; gap:5px; min-height:34px; padding:4px 9px; border:1px solid var(--console-line); border-radius:6px; background:var(--console-panel-solid); color:var(--console-muted); font:500 12px/1.4 var(--console-font); cursor:pointer; }
.prism-model-bar .prism-key-toggle[aria-pressed=true] { color:var(--console-text); background:var(--console-selected); }
.prism-key-board { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(8.3rem,100%),1fr)); gap:6px; max-height:min(17rem,46dvh); overflow:auto; overscroll-behavior:contain; padding:4px; border-radius:8px; background:var(--prism-side); border:1px solid var(--console-line); }
.prism-key-board .prism-element { position:relative; display:grid; padding:0; margin:0; min-width:0; cursor:pointer; background:none; }
.prism-element input { position:absolute; inset:0; z-index:1; opacity:0; width:100%; height:100%; margin:0; cursor:pointer; }
.prism-key-face { position:relative; display:grid; padding:6px 9px; border:1px solid color-mix(in srgb,var(--key-tone) 46%,var(--console-line)); border-radius:5px; background:color-mix(in srgb,var(--key-tone) 11%,var(--console-panel-solid)); font:10px/1.35 var(--ritel-mono,monospace); color:var(--console-text); }
.prism-key-face small { color:var(--console-muted); font:inherit; }
.prism-key-face b { font:600 25px/1.2 var(--ritel-display,Georgia,serif); }
.prism-key-face span { overflow-wrap:anywhere; }
.prism-key-face i { position:absolute; top:8px; right:8px; width:6px; height:6px; border-radius:50%; border:1px solid var(--console-line); }
.prism-element input:checked + .prism-key-face { border-color:var(--console-accent-ink); box-shadow:inset 0 0 0 1px var(--console-accent-ink); }
.prism-element input:checked + .prism-key-face i { background:var(--console-accent-ink); border-color:var(--console-accent-ink); }
.prism-element input:focus-visible + .prism-key-face { outline:2px solid var(--console-accent-ink); outline-offset:1px; }
[data-depth=true] .prism-key-board { gap:9px; padding:9px 8px 14px; background:linear-gradient(160deg,var(--prism-side),var(--console-bg)); }
[data-depth=true] .prism-key-face { transform:perspective(510px) rotateX(12deg); transform-origin:50% 100%; background:linear-gradient(170deg,color-mix(in srgb,var(--key-tone) 18%,var(--console-panel-solid)),var(--console-panel-solid) 61%); box-shadow:inset 0 1px 0 var(--console-edge),0 1px 0 var(--console-line),0 4px 0 color-mix(in srgb,var(--key-tone) 22%,var(--console-line)),0 6px 4px #14121438; transition:transform var(--console-fast) var(--console-ease); }
[data-depth=true] .prism-element input:checked + .prism-key-face { box-shadow:inset 0 0 0 1px var(--console-accent-ink),0 3px 0 color-mix(in srgb,var(--key-tone) 40%,var(--console-line)); }
[data-depth=true] .prism-element input:active + .prism-key-face { transform:translateY(3px); }
.prism-key-search { display:flex; align-items:center; gap:6px; margin-block:0 7px; color:var(--console-muted); }
.prism-key-search input { min-width:0; width:100%; border:1px solid var(--console-line); border-radius:5px; padding:7px; background:var(--console-panel-solid); color:var(--console-text); }
@media (max-width:500px) { .prism-key-board { grid-template-columns:repeat(auto-fill,minmax(min(6.6rem,100%),1fr)); } }
@media (pointer:coarse) { .prism-model-bar .prism-key-toggle { min-height:44px; } }
@media (prefers-reduced-motion:reduce) { [data-depth=true] .prism-key-face { transition:none; } }
</style>
