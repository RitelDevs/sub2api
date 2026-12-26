<template>
  <button
    type="button"
    class="theme-action-button inline-flex min-h-11 items-center gap-1 rounded-full px-1.5 py-0.5 text-xs disabled:cursor-not-allowed disabled:opacity-50 md:min-h-6"
    :disabled="busy"
  >
    <Icon name="refresh" size="xs" aria-hidden="true" :class="{ 'motion-safe:animate-spin': busy }" />
    {{ t('admin.accounts.usageWindow.activeQuery') }}
  </button>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ busy: boolean }>()
const { t } = useI18n()
</script>
