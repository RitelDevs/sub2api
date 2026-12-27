<template>
  <BaseDialog :show="show" :title="t('teams.keys.secretTitle')" :description="t('teams.keys.secretHint')" @close="$emit('close')">
    <textarea readonly rows="3" class="input w-full font-mono" :aria-label="t('teams.keys.secretTitle')" :value="secret" />
    <template #footer>
      <button type="button" class="btn btn-ghost mr-auto" @click="$emit('close')">{{ t('teams.keys.detachedReceiptDone') }}</button>
      <button type="button" class="btn btn-secondary" @click="$emit('use')">{{ t('teams.keys.useAction') }}</button>
      <button type="button" class="btn btn-primary" @click="copyToClipboard(secret)">{{ t('common.copy') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import type { ApiKey } from '@/types'

defineProps<{ show: boolean; secret: string; apiKey?: ApiKey | null; hideCcsImport?: boolean; canSeal?: boolean }>()
defineEmits<{ close: []; use: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
</script>
