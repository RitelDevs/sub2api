<script lang="ts">
interface Media {
  url: string
  mimeType?: string
}

export interface ConnectionOutput {
  status: 'idle' | 'connecting' | 'success' | 'error'
  lines: Array<{ text: string; class: string }>
  content: string
  error: string
  image: Media[]
  audio: Media[]
  video: Media[]
}
</script>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@/components/icons'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useClipboard } from '@/composables/useClipboard'

const props = defineProps<{ output: ConnectionOutput }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const terminal = ref<HTMLElement>()
const preview = ref('')
watch(() => props.output, () => { preview.value = '' })
watch([() => props.output.lines.length, () => props.output.content, () => props.output.status], () => {
  if (terminal.value) terminal.value.scrollTop = terminal.value.scrollHeight
}, { flush: 'post' })

function copyOutput() {
  copyToClipboard(props.output.lines.map(line => line.text).join('\n'), t('admin.accounts.outputCopied'))
}
</script>

<template>
  <div class="relative">
    <div ref="terminal" class="max-h-[240px] min-h-[120px] overflow-y-auto rounded-[18px] bg-surface-2 p-4 font-mono text-sm"
      :class="{ 'pr-14': output.lines.length }" tabindex="0">
      <div v-if="output.status === 'idle'" class="flex items-center gap-2 text-ink-muted">
        <Icon name="play" size="sm" />
        {{ t('admin.accounts.readyToTest') }}
      </div>
      <div v-else-if="output.status === 'connecting'" role="status" class="flex items-center gap-2 text-[var(--ritel-gold-deep)]">
        <Icon name="refresh" size="sm" class="animate-spin" />
        {{ t('admin.accounts.connectingToApi') }}
      </div>
      <div v-for="(line, index) in output.lines" :key="index" :class="line.class" class="whitespace-pre-wrap">{{ line.text }}</div>
      <div v-if="output.content" class="whitespace-pre-wrap text-[var(--ritel-leaf-deep)]">
        {{ output.content }}<span v-if="output.status === 'connecting'" class="animate-pulse">_</span>
      </div>
      <div v-if="output.status === 'success'" role="status" class="mt-3 flex items-center gap-2 text-[var(--ritel-leaf-deep)]">
        <Icon name="check" size="sm" />
        {{ t('admin.accounts.testCompleted') }}
      </div>
      <div v-else-if="output.status === 'error'" role="alert" class="mt-3 flex items-center gap-2 text-[var(--ritel-danger)]">
        <Icon name="x" size="sm" />
        {{ output.error }}
      </div>
    </div>
    <button v-if="output.lines.length" type="button" class="btn btn-secondary btn-icon btn-sm absolute right-2 top-2"
      :title="t('admin.accounts.copyOutput')" :aria-label="t('admin.accounts.copyOutput')" @click="copyOutput">
      <Icon name="link" size="sm" />
    </button>
  </div>

  <div v-if="output.image.length" class="space-y-2">
    <div class="text-sm font-medium text-ink-muted">{{ t('admin.accounts.imagePreview') }}</div>
    <div class="flex flex-wrap justify-center gap-3">
      <button v-for="(image, index) in output.image" :key="index" type="button"
        class="min-w-0 rounded-[14px] bg-surface-2" @click="preview = image.url">
        <img :src="image.url" :alt="t('admin.accounts.imagePreviewAlt', { index: index + 1 })"
          class="max-h-[360px] w-full rounded-[14px] object-contain" />
        <span class="flex items-center justify-center gap-2 px-3 py-1.5 text-sm text-ink-muted">
          <Icon name="eye" size="sm" /> {{ image.mimeType || 'image/*' }}
        </span>
      </button>
    </div>
  </div>
  <div v-if="output.audio.length" class="space-y-2">
    <div class="text-sm font-medium text-ink-muted">{{ t('admin.accounts.audioPreview') }}</div>
    <div v-for="(audio, index) in output.audio" :key="index" class="rounded-[18px] bg-surface-2 p-3">
      <audio :src="audio.url" controls class="w-full" :type="audio.mimeType" />
      <div class="mt-1 text-sm text-ink-muted">{{ audio.mimeType || 'audio/*' }}</div>
    </div>
  </div>
  <div v-if="output.video.length" class="space-y-2">
    <div class="text-sm font-medium text-ink-muted">{{ t('admin.accounts.videoPreview') }}</div>
    <div v-for="(video, index) in output.video" :key="index" class="rounded-[14px] bg-surface-2">
      <video :src="video.url" controls class="max-h-[360px] w-full rounded-[14px]" :type="video.mimeType" />
      <div class="px-3 py-1.5 text-sm text-ink-muted">{{ video.mimeType || 'video/*' }}</div>
    </div>
  </div>
  <BaseDialog v-if="preview" show :title="t('admin.accounts.imageLightboxAlt')" width="full" close-on-click-outside @close="preview = ''">
    <img :src="preview" :alt="t('admin.accounts.imageLightboxAlt')" class="mx-auto max-h-[75vh] max-w-full object-contain" />
  </BaseDialog>
</template>
