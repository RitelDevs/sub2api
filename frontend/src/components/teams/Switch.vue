<template>
  <label class="flex min-h-11 cursor-pointer items-center justify-between gap-4">
    <span v-if="label || $slots.default" class="min-w-0"><slot>{{ label }}</slot></span>
    <Toggle :model-value="!!modelValue" :disabled="disabled" @update:model-value="emit('update:modelValue', $event)" />
  </label>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
defineProps<{ modelValue?: boolean; disabled?: boolean; label?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>
