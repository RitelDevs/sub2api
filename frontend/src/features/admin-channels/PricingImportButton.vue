<template>
  <label :title="label" class="btn btn-secondary min-h-11 max-w-full cursor-pointer whitespace-normal focus-within:outline focus-within:outline-2 focus-within:outline-offset-2" :aria-disabled="disabled">
    <Icon name="upload" size="sm" />
    <span :class="{ 'hidden sm:inline': compact }">{{ label }}</span>
    <input
      :data-testid="testId" class="sr-only" type="file" accept=".json,application/json"
      :aria-label="label" :disabled="disabled" @change="pick"
    />
  </label>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'

defineProps<{ label: string; disabled: boolean; testId?: string; compact?: boolean }>()
const emit = defineEmits<{ pick: [file: File] }>()

function pick(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) emit('pick', file)
}
</script>
