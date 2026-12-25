<script setup lang="ts">
import type { SettingsTab } from '@/utils/settingsSearch'

defineProps<{ tab: SettingsTab }>()
</script>

<template>
  <div
    :id="`settings-panel-${tab}`"
    role="tabpanel"
    :aria-labelledby="`settings-tab-${tab}`"
    :data-settings-tab="tab"
  >
    <slot />
  </div>
</template>
