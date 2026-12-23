<template>
  <span class="badge align-middle" :class="toneClasses[tone ?? statusTone(status)]" :data-status="status">
    {{ label }}
  </span>
</template>

<script setup lang="ts">
const toneClasses = {
  neutral: 'badge-gray',
  primary: 'badge-primary',
  info: 'badge-info',
  success: 'badge-success',
  warning: 'badge-warning',
  danger: 'badge-danger',
  orange: 'badge-orange',
  violet: 'badge-purple',
} as const

export type BadgeTone = keyof typeof toneClasses

defineProps<{
  status: string
  label: string
  tone?: BadgeTone
}>()

function statusTone(status: string): BadgeTone {
  switch (status) {
    case 'active':
    case 'success':
      return 'success'
    case 'disabled':
    case 'inactive':
    case 'warning':
      return 'warning'
    case 'error':
    case 'danger':
      return 'danger'
    default:
      return 'neutral'
  }
}
</script>
