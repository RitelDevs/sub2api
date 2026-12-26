<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BaseDialog from './BaseDialog.vue'

defineEmits<{ close: []; retry: [] }>()
const { t } = useI18n()
</script>

<template>
  <BaseDialog show width="narrow" :title="t('common.error')" @close="$emit('close')">
    <p role="alert">{{ t('errors.networkError') }}</p>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-primary" @click="$emit('retry')">{{ t('common.retry') }}</button>
    </template>
  </BaseDialog>
</template>
