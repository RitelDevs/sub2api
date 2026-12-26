<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useAppStore } from '@/stores/app'
import { agentInstruction } from '../agentInstruction'

defineEmits<{ close: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const app = useAppStore()
const instruction = computed(() => agentInstruction((app.apiBaseUrl?.trim() || window.location.origin).replace(/\/v1\/*$/i, '')))
const steps = [
  { icon: 'key', shape: 'cookie9', tone: 'blue', label: 'columns.apiKey' },
  { icon: 'image', shape: 'clover8', tone: 'violet', label: 'actions.createJob' },
  { icon: 'eye', shape: 'gem', tone: 'primary', label: 'detail.preview' },
  { icon: 'download', shape: 'sunny', tone: 'leaf', label: 'actions.downloadZip' },
] as const
</script>

<template>
  <BaseDialog show :title="t('batchImage.guide.title')" width="wide" @close="$emit('close')">
    <ol class="segmented" :aria-label="t('batchImage.guide.uiTitle')">
      <li v-for="(step, i) in steps" :key="step.label" class="flex items-start gap-3 p-4 sm:gap-5 sm:p-5">
        <BrandShape :tone="step.tone" :shape="step.shape" :size="44" aria-hidden="true"><Icon :name="step.icon" size="md" /></BrandShape>
        <div class="min-w-0">
          <AppHeading variant="minor" as="h3">{{ t(`batchImage.${step.label}`) }}</AppHeading>
          <p class="mt-1 text-pretty leading-6 text-ink-muted">{{ t(`batchImage.guide.step${i + 1}`) }}</p>
        </div>
      </li>
    </ol>
    <details class="group card-tone-blue mt-4 rounded-[26px] p-3 sm:px-5">
      <summary tabindex="0" class="font-medium">{{ t('batchImage.guide.skillTitle') }}</summary>
      <div class="hidden group-open:block">
        <p class="mb-3">{{ t('batchImage.guide.skillDesc') }}</p>
        <textarea class="input h-[clamp(12rem,40dvh,26rem)] resize-y font-mono text-sm" :aria-label="t('consoleFields.agentInstructions')" :value="instruction" readonly />
        <button type="button" class="btn btn-secondary mt-2" @click="copyToClipboard(instruction, t('batchImage.messages.copiedInstruction'))">
          <Icon name="copy" size="sm" />{{ t('batchImage.actions.copyInstruction') }}
        </button>
      </div>
    </details>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>
