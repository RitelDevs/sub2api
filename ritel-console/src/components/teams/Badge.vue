<template>
  <span class="badge" :class="tones[color || 'neutral'] || tones.neutral" :data-color="color"><slot>{{ label }}</slot></span>
</template>

<script setup lang="ts">
defineProps<{ label?: string; color?: string; variant?: string; size?: string }>()
const tones: Record<string, string> = {
  neutral: 'badge-gray', success: 'badge-success', primary: 'badge-primary', info: 'badge-info', warning: 'badge-warning', error: 'badge-danger',
}
</script>
