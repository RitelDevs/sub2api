<template>
  <label class="block">
    <span class="input-label">{{ label }}<span v-if="required" aria-hidden="true"> *</span></span>
    <slot />
    <span v-if="hint || description" class="input-hint block">{{ hint || description }}</span>
    <span v-if="error" role="alert" class="input-error-text block">{{ error }}</span>
  </label>
</template>

<script setup lang="ts">
defineProps<{ label?: string; description?: string; hint?: string; error?: string | boolean; required?: boolean; name?: string }>()
</script>
