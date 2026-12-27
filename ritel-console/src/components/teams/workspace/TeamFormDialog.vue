<template>
  <BaseDialog :show="true" :title="title" :description="description" :width="width" :placement="placement"
    :show-close-button="!busy" :close-on-escape="!busy" @close="close">
    <form :id="formId" :data-testid="formId" class="space-y-5" @submit.prevent="submit">
      <slot />
    </form>
    <template #footer>
      <UButton :label="t('common.cancel')" :disabled="busy" @click="close" />
      <UButton type="submit" :form="formId" :color="color ?? 'primary'" :label="submitLabel"
        :loading="busy" :disabled="disabled" :data-testid="submitTest" />
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import UButton from '../Button.vue'

const props = defineProps<{
  formId: string
  title: string
  description?: string
  width?: 'normal' | 'narrow'
  placement?: 'center' | 'right'
  busy: boolean
  disabled?: boolean
  color?: string
  submitLabel: string
  submitTest?: string
}>()
const emit = defineEmits<{ submit: []; close: [] }>()
const { t } = useI18n()
function close() { if (!props.busy) emit('close') }
function submit() { if (!props.busy && !props.disabled) emit('submit') }
</script>
