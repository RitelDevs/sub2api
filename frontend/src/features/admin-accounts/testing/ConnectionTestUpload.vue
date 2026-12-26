<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ kind: 'image' | 'video' | 'audio'; disabled: boolean }>()
const dataUrl = defineModel<string>({ required: true })
const reading = defineModel<boolean>('reading', { required: true })
const emit = defineEmits<{ error: [message: string] }>()
const { t } = useI18n()
const id = useId()
const input = ref<HTMLInputElement>()
const name = ref('')
const audio = computed(() => props.kind === 'audio')
const field = computed(() => props.kind === 'video' ? 'videoFirstFrame' : `${props.kind}Upload`)
let reader: FileReader | undefined

function cancelRead() {
  const previous = reader
  reader = undefined
  previous?.abort()
}
onBeforeUnmount(cancelRead)

function selectFile(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  cancelRead()
  name.value = ''
  dataUrl.value = ''
  reading.value = false
  if (!file) return
  if (file.size > 6 * 1024 * 1024) {
    picker.value = ''
    emit('error', t('admin.accounts.grok.mediaTooLarge'))
    return
  }
  const current = new FileReader()
  reader = current
  reading.value = true
  current.onload = () => {
    if (reader !== current) return
    reader = undefined
    reading.value = false
    dataUrl.value = String(current.result || '')
    name.value = file.name
  }
  current.onerror = () => {
    if (reader !== current) return
    reader = undefined
    reading.value = false
    picker.value = ''
    emit('error', t('admin.accounts.grok.fileReadFailed'))
  }
  current.readAsDataURL(file)
}
</script>

<template>
  <div class="space-y-1.5">
    <label :for="id" class="input-label">{{ t(`admin.accounts.grok.${field}Label`) }}</label>
    <div class="flex flex-wrap items-center gap-3">
      <button type="button" class="btn btn-secondary btn-sm" :disabled="disabled" @click="input?.click()">
        {{ t(audio ? 'admin.accounts.grok.chooseAudioFile' : 'admin.accounts.grok.chooseImageFile') }}
      </button>
      <span class="min-w-0 text-sm text-ink-muted" aria-live="polite">
        {{ reading ? t('common.loading') : name ? t('common.selectedFile', { name }) : t('common.noFileSelected') }}
      </span>
      <input
        :id="id" ref="input" type="file" class="hidden" :disabled="disabled"
        :accept="audio ? 'audio/*,.wav,.mp3,.m4a,.ogg,.webm' : 'image/png,image/jpeg,image/webp,image/gif'"
        @change="selectFile"
      />
    </div>
    <p class="input-hint">{{ t(`admin.accounts.grok.${field}Hint`) }}</p>
    <img v-if="!audio && dataUrl" :src="dataUrl" :alt="t('admin.accounts.grok.uploadPreviewAlt')"
      class="max-h-40 w-full rounded-[14px] bg-surface-2 object-contain" />
  </div>
</template>
