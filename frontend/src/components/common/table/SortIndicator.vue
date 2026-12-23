<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import type { SortOrder } from './types'

defineProps<{ order?: SortOrder }>()
</script>

<template>
  <span aria-hidden="true" class="inline-flex shrink-0 flex-col items-center justify-center">
    <Icon name="chevronUp" size="xs" :stroke-width="2.75" :class="order === 'asc' ? 'text-primary-600' : 'text-gray-300'" />
    <Icon name="chevronDown" size="xs" :stroke-width="2.75" class="-mt-1" :class="order === 'desc' ? 'text-primary-600' : 'text-gray-300'" />
  </span>
</template>
