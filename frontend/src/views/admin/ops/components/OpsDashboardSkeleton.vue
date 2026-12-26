<script setup lang="ts">
import LoadingRegion from '@/components/common/LoadingRegion.vue'
defineProps<{ fullscreen?: boolean }>()
</script>

<template>
  <LoadingRegion class="open-page">
    <div v-if="!fullscreen" class="skeleton h-14 w-full max-w-2xl" />
    <div class="grid gap-4 md:grid-cols-3">
      <div class="skeleton h-56" />
      <div class="skeleton h-56 md:col-span-2" />
    </div>
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div v-for="index in 4" :key="index" class="skeleton h-48" />
    </div>
  </LoadingRegion>
</template>
