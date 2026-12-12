<template>
  <form
    v-if="navigation && items.length"
    class="prism-command"
    role="search"
    @submit.prevent="submit"
    @focusout="leave"
  >
    <PrismSkyline
      v-if="scene === 'full'"
      class="prism-dock-companions"
      mode="companions"
      :palette="palette"
      :scene="scene"
    />
    <div v-if="resultsOpen" :id="listId" class="prism-command-results" role="listbox" :aria-label="copy.search">
      <div
        v-for="(item, i) in matches"
        :id="`${listId}-${i}`"
        :key="item.id"
        role="option"
        :aria-selected="i === index"
        @pointerdown.prevent
        @click="select(item.id)"
      >
        <Icon v-if="item.icon" :name="item.icon" size="sm" />{{ item.label }}<small>↵</small>
      </div>
      <p v-if="!matches.length" role="status">{{ copy.empty }}</p>
    </div>
    <input
      ref="input"
      v-model="query"
      type="text"
      role="combobox"
      autocomplete="off"
      :placeholder="copy.prompt"
      :aria-label="copy.search"
      aria-autocomplete="list"
      :aria-controls="listId"
      :aria-expanded="resultsOpen"
      :aria-activedescendant="resultsOpen && matches[index] ? `${listId}-${index}` : undefined"
      @focus="hasFocus = true"
      @input="beginSearch"
      @keydown.down.prevent="step(1)"
      @keydown.up.prevent="step(-1)"
      @keydown.esc.stop.prevent="dismiss"
    />
    <div class="prism-command-foot">
      <div class="prism-command-chips">
        <button v-for="item in shortcuts" :key="item.id" type="button" @click="select(item.id)">
          <Icon v-if="item.icon" :name="item.icon" size="xs" />{{ item.label }}
        </button>
      </div>
      <button class="prism-command-send" type="submit" :aria-label="copy.next" :disabled="!matches.length">
        <Icon name="arrowUp" size="sm" />
      </button>
    </div>
  </form>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, inject, nextTick, ref, useId } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { prismNavigationKey, searchPrismPages, usePrismLabels } from './navigation'
import { usePrismPreferences } from '../preferences'
const PrismSkyline = defineAsyncComponent(() => import('./PrismSkyline.vue'))
const { scene, palette } = usePrismPreferences()
const navigation = inject(prismNavigationKey, undefined)
const items = computed(() => navigation?.items.value ?? [])
const copy = usePrismLabels()
const listId = `prism-dock-${useId()}`
const input = ref<HTMLInputElement>()
const query = ref('')
const hasFocus = ref(false)
const index = ref(0)
const matches = computed(() => query.value.trim()
  ? searchPrismPages(navigation?.lookup.value ?? items.value, query.value)
  : items.value)
const shortcuts = computed(() =>
  items.value.filter((item) => ['analytics', 'keys', 'records', 'accounts'].includes(item.id)).slice(0, 3),
)
const resultsOpen = computed(() => hasFocus.value)
function beginSearch() {
  index.value = 0
  hasFocus.value = true
}
function submit() {
  if (!query.value.trim() && !resultsOpen.value) {
    input.value?.focus()
    return
  }
  const item = matches.value[index.value]
  if (item) select(item.id)
}
function select(id: string) {
  dismiss()
  navigation?.navigate(id)
}
function leave(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) hasFocus.value = false
}
function dismiss() {
  query.value = ''
  index.value = 0
  hasFocus.value = false
}
async function step(delta: number) {
  if (!matches.value.length) return
  index.value = (index.value + delta + matches.value.length) % matches.value.length
  await nextTick()
  document.getElementById(`${listId}-${index.value}`)?.scrollIntoView({ block: 'nearest' })
}
</script>
<style scoped>
.prism-command {
  position: relative;
  padding: 12px;
  border: 1px solid var(--border, var(--console-line));
  border-radius: var(--ag-v2-r-lg, 10px);
  background: var(--surface-1, var(--console-panel-solid));
  box-shadow:
    0 6px 24px #0002,
    inset 0 1px var(--specular-color, #fff1);
  color: var(--foreground, var(--console-text));
}
.prism-command > .prism-dock-companions.prism-skyline {
  position: absolute;
  inset: auto 0 100%;
  height: 84px;
  width: 100%;
}
.prism-command {
  margin-top: 65px;
}
.prism-command:focus-within {
  border-color: var(--ag-prism-cobalt, #4c8df6);
}
.prism-command input {
  width: 100%;
  min-height: 33px;
  padding: 0 0 7px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  color: inherit;
  font: 400 14px/1.45 var(--ag-v2-font-sans, system-ui);
}
.prism-command input:focus-visible {
  outline: none;
}
.prism-command-foot,
.prism-command-chips {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: space-between;
}
.prism-command-chips {
  justify-content: flex-start;
  flex-wrap: wrap;
}
.prism-command-chips button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 27px;
  padding: 3px 9px;
  border: 1px solid var(--border-etched, var(--console-line));
  border-radius: 999px;
  background: var(--surface-2, var(--console-selected));
  color: var(--secondary-foreground, var(--console-text));
  font: 500 11px/1.35 var(--ag-v2-font-sans, system-ui);
}
.prism-command-send {
  display: grid;
  place-items: center;
  width: 29px;
  height: 29px;
  padding: 0;
  flex: none;
  border: 0;
  border-radius: 50%;
  background: var(--foreground, var(--console-text));
  color: var(--background, var(--console-bg));
}
.prism-command-send:disabled {
  opacity: 0.45;
}
.prism-command button {
  cursor: pointer;
}
.prism-command-results {
  position: absolute;
  z-index: 9;
  left: 0;
  right: 0;
  bottom: calc(100% + 6px);
  max-height: min(38dvh, 310px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 5px;
  border: 1px solid var(--console-line);
  border-radius: 8px;
  background: var(--console-panel-solid);
  box-shadow: 0 8px 28px #0004;
}
.prism-command-results [role='option'] {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 5px 9px;
  border-radius: 5px;
  font-size: 13px;
  cursor: pointer;
}
.prism-command-results [aria-selected='true'],
.prism-command-results [role='option']:hover {
  background: var(--console-selected);
}
.prism-command-results small {
  margin-left: auto;
  opacity: 0.65;
}
.prism-command-results p {
  padding: 8px;
  margin: 0;
  font-size: 13px;
}
@media (pointer: coarse) {
  .prism-command input {
    font-size: 16px;
  }
  .prism-command button,
  .prism-command-results [role='option'] {
    min-height: 44px;
  }
  .prism-command-send {
    width: 44px;
  }
}
</style>
