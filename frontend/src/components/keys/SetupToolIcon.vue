<template>
  <img class="tool-icon" :src="tool === 'magpie' ? magpie : ccSwitch" alt="" aria-hidden="true" />
</template>

<script setup lang="ts">
import magpie from '@/assets/setup-tools/magpie.png'
import ccSwitch from '@/assets/setup-tools/cc-switch.png'
import type { SetupTool } from '@/data/setupTools'

defineProps<{ tool: SetupTool }>()
</script>

<style scoped>
.tool-icon { width: 32px; height: 32px; flex: none; object-fit: contain; }
</style>
