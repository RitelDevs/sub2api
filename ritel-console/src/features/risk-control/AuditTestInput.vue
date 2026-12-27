<template>
  <details class="rounded-[18px] bg-surface-2 px-4" @paste="paste" @dragover.prevent @drop.prevent="add($event.dataTransfer?.files)">
    <summary class="gap-2 font-medium">
      {{ t('admin.riskControl.auditTestInput') }}
      <span v-if="prompt || image" class="text-sm text-ink-muted">· {{ image ? t('admin.riskControl.auditTestImages') : t('admin.riskControl.inputDetailContent') }}</span>
    </summary>
    <div class="space-y-3 pb-4">
      <p class="input-hint">{{ t('admin.riskControl.auditTestInputHint') }}</p>
      <label class="block">
        <span class="sr-only">{{ t('admin.riskControl.auditTestPromptPlaceholder') }}</span>
        <textarea v-model="prompt" class="input resize-y" :placeholder="t('admin.riskControl.auditTestPromptPlaceholder')" />
      </label>
      <p class="input-hint">{{ t('admin.riskControl.auditTestImagesHint') }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <template v-if="image">
          <img :src="image" :alt="t('admin.riskControl.auditTestImages')" class="h-20 w-20 rounded-[18px] object-contain" />
          <button type="button" class="btn btn-secondary" @click="image = ''">{{ t('common.remove') }}</button>
        </template>
        <label v-else class="btn btn-secondary cursor-pointer focus-within:outline">
          {{ t('admin.riskControl.addAuditTestImage') }}
          <input type="file" accept="image/*" multiple class="sr-only" @change="upload" />
        </label>
        <button v-if="prompt || image || hasResult" type="button" class="btn btn-ghost" @click="$emit('clear')">
          {{ t('admin.riskControl.clearAuditTest') }}
        </button>
      </div>
    </div>
  </details>
</template>

<script setup lang="ts">
import { onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'

const props = defineProps<{ hasResult: boolean; disabled: boolean }>()
const emit = defineEmits<{ clear: []; reading: [value: boolean] }>()
const prompt = defineModel<string>('prompt', { required: true })
const image = defineModel<string>('image', { required: true })
const { t } = useI18n()
const app = useAppStore()
let reader: FileReader | undefined
onScopeDispose(() => reader?.abort())

function upload(event: Event) {
  const input = event.target as HTMLInputElement
  add(input.files)
  input.value = ''
}
function paste(event: ClipboardEvent) {
  const files = event.clipboardData?.files
  if (!files || !Array.from(files).some(file => file.type.startsWith('image/'))) return
  event.preventDefault()
  add(files)
}
function add(files?: FileList | null) {
  if (!files || props.disabled) return
  for (const file of Array.from(files)) {
    if (!file.type.startsWith('image/')) continue
    if (reader || image.value) {
      app.showError(t('admin.riskControl.auditTestImageLimit', { count: 1 }))
      break
    }
    if (file.size > 8 * 1024 * 1024) {
      app.showError(t('admin.riskControl.auditTestImageTooLarge'))
      continue
    }
    reader = new FileReader()
    emit('reading', true)
    reader.onload = () => { image.value = String(reader?.result ?? '') }
    reader.onerror = () => app.showError(t('admin.riskControl.auditTestImageReadFailed'))
    reader.onloadend = () => {
      reader = undefined
      emit('reading', false)
    }
    reader.readAsDataURL(file)
  }
}
</script>
