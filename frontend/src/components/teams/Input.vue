<template><input class="input w-full" :type="type" :value="modelValue ?? ''" :disabled="disabled" @input="update" /></template>

<script setup lang="ts">
const props = withDefaults(defineProps<{ modelValue?: string | number | null; type?: string; disabled?: boolean; size?: string; icon?: string }>(), { type: 'text' })
const emit = defineEmits<{ 'update:modelValue': [value: string | number] }>()
function update(event: Event) {
  const value = (event.target as HTMLInputElement).value
  emit('update:modelValue', props.type === 'number' && value !== '' ? Number(value) : value)
}
</script>
