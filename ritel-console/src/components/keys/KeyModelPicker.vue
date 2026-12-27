<template>
  <fieldset class="model-picker" data-testid="application-model-picker">
    <legend class="input-label">{{ label }}</legend>
    <input v-if="options.length > 8" v-model="query" type="search" class="input workspace-search-input" :aria-label="copy.find" :placeholder="copy.find" />
    <div v-if="visible.length" class="model-options">
      <label v-for="model in visible" :key="model" class="model-option">
        <input type="radio" class="peer sr-only" :name="group" :value="model" :checked="model === modelValue" @change="emit('update:modelValue', model)" />
        <span class="chip" :data-on="model === modelValue">{{ model }}</span>
      </label>
    </div>
    <p v-else class="text-ink-muted">{{ copy.empty }}</p>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useKeyConnectionCopy } from './keyConnectionCopy'

const props = defineProps<{ modelValue: string; options: readonly string[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [model: string] }>()
const kc = useKeyConnectionCopy()
const copy = computed(() => ({ find: kc.value.findModel, empty: kc.value.noModels }))
const group = `key-model-${useId()}`
const query = ref('')
const visible = computed(() => props.options.filter(model => model.toLowerCase().includes(query.value.trim().toLowerCase())))
watch(() => props.options, () => { query.value = '' })
</script>

<style scoped>
.model-picker { display: grid; min-width: 0; gap: 10px; }
.model-options { display: flex; flex-wrap: wrap; gap: 6px; max-height: 214px; overflow-y: auto; overscroll-behavior: contain; padding: 4px; margin: -4px; }
.model-option { position: relative; max-width: 100%; cursor: pointer; }
.chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; background: var(--ritel-surface-3); }
.chip[data-on='true'] { background: var(--ritel-primary); color: var(--ritel-on-primary); }
</style>
