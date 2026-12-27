<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'

const { t } = useI18n()
const { lazy, ready, retry } = useTaskDialogs()
const props = defineProps<{ enabled: boolean }>()
defineEmits<{ close: []; success: [] }>()
const Task = props.enabled ? lazy(() => import('./TotpDisableDialog.vue')) : lazy(() => import('./TotpSetupModal.vue'))
</script>

<template>
  <DialogLoadError v-if="retry" @retry="retry" @close="$emit('close')" />
  <BaseDialog v-else-if="!ready" show width="narrow" :title="t('profile.totp.title')" @close="$emit('close')">
    <LoadingSpinner />
  </BaseDialog>
  <Task @vue:mounted="ready = true" @close="$emit('close')" @success="$emit('success')" />
</template>
