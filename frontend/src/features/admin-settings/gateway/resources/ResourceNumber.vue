<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const value = defineModel<number | string>({ required: true })
defineProps<{
  id: string
  label: string
  hint?: string
  min?: number
  max: number
  testId?: string
}>()
const { t } = useI18n()
</script>

<template>
  <div>
    <label :for="id" class="input-label">{{ t(label) }}</label>
    <input
      :id="id"
      v-model.number="value"
      type="number"
      class="input w-32 max-w-full"
      :min="min ?? 1"
      :max="max"
      :aria-describedby="`${id}-hint`"
      :data-testid="testId"
    />
    <p :id="`${id}-hint`" class="input-hint">{{ t(hint ?? `${label}Hint`) }}</p>
  </div>
</template>
