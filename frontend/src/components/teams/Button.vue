<template>
  <component
    :is="to && !disabled && !loading ? RouterLink : 'button'"
    :to="to && !disabled && !loading ? to : undefined"
    :aria-busy="loading ? 'true' : undefined"
    :type="to && !disabled && !loading ? undefined : type"
    class="btn"
    :class="[tone, size === 'xs' || size === 'sm' ? 'btn-sm' : '', square || (icon && !label && !$slots.default) ? 'btn-icon' : '']"
    :disabled="disabled || loading"
  >
    <Icon v-if="icon && !loading" :name="icon" />
    <span v-if="loading" aria-hidden="true" class="spinner !h-4 !w-4"></span>
    <slot>{{ label }}</slot>
  </component>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import Icon from './Icon.vue'
const props = withDefaults(defineProps<{
  to?: RouteLocationRaw
  type?: 'button' | 'submit' | 'reset'
  label?: string
  color?: string
  variant?: string
  icon?: string
  size?: string
  square?: boolean
  loading?: boolean
  disabled?: boolean
}>(), { type: 'button' })
const tone = computed(() => {
  if (props.variant === 'ghost') return props.color === 'error' ? 'btn-ghost team-danger-text' : 'btn-ghost'
  if (props.variant === 'outline') return 'btn-secondary'
  if (props.color === 'error') return 'btn-danger'
  if (props.color === 'warning') return 'btn-warning'
  if (props.color === 'primary') return 'btn-primary'
  return 'btn-secondary'
})
</script>

<style scoped>
.team-danger-text { color: var(--ritel-danger); }
</style>
