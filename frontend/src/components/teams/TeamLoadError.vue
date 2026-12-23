<template>
  <div role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-surface-2 px-5 py-4">
    <span class="min-w-0 break-words">{{ message }}</span>
    <button type="button" class="btn btn-secondary btn-sm" @click="emit('retry')">{{ t('common.retry') }}</button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
defineProps<{ message: string }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
</script>
