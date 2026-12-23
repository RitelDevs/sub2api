<template>
  <div role="alert" class="card-tone-orange flex flex-wrap items-center gap-3 rounded-[24px] px-5 py-4">
    <span class="min-w-0 flex-1 font-semibold">{{ t('auth.settingsLoadFailed') }}</span>
    <button type="button" class="btn btn-secondary" @click="emit('retry')">{{ t('common.retry') }}</button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const emit = defineEmits<{ retry: [] }>()
</script>
