<template>
  <div class="setup" data-testid="connection-steps">
    <div v-for="(file, index) in files" :key="file.path" class="step" :class="{ alternative: isAlternative(index) }">
      <BrandShape v-if="!isAlternative(index)" shape="cookie9" :tone="index === 0 ? 'primary' : 'blue'" :size="36" aria-hidden="true">{{ index + 1 }}</BrandShape>
      <details class="instruction" @toggle="togglePreview($event, index)">
        <summary tabindex="0">
          <span v-if="isAlternative(index)">{{ kc.saveClaude }}</span>
          <span v-else-if="isCommand(file)">{{ kc.runIn(file.path === 'Terminal' ? kc.terminal : file.path) }}</span>
          <span v-else>{{ kc.saveTo }} <code>{{ file.path }}</code></span>
        </summary>
        <div v-if="previews[index]" class="grid min-w-0 gap-2 pb-3">
          <code v-if="isAlternative(index)">{{ file.path }}</code>
          <p v-if="file.hint" class="text-ink-muted">{{ file.hint }}</p>
          <pre class="code-block" tabindex="0"><code v-text="file.content"></code></pre>
        </div>
      </details>
      <button type="button" class="btn btn-sm" :class="index === 0 ? 'btn-primary' : 'btn-secondary'" :data-testid="`copy-step-${index}`"
        :aria-label="`${t('keys.useKeyModal.copy')} ${file.path}`" @click="copyContent(file.content, index)">
        <Icon :name="copiedIndex === index ? 'check' : 'clipboard'" size="sm" aria-hidden="true" />
        {{ copiedIndex === index ? t('keys.useKeyModal.copied') : isCommand(file) ? kc.copyCommand : kc.copyConfig }}
      </button>
    </div>
    <p v-if="launch" class="launch">
      <BrandShape shape="cookie9" tone="blue" :size="36" aria-hidden="true">{{ application === 'claude' ? 2 : files.length + 1 }}</BrandShape>
      <span>{{ kc.launch(launch) }}</span>
    </p>
    <p v-else-if="application === 'grok'" class="text-ink-muted">{{ files[files.length - 1]?.hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useKeyConnectionCopy } from '@/components/keys/keyConnectionCopy'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { CONNECT_GUIDES } from '@/data/connectHubGuides'
import type { ConnectClient } from '@/data/connectHub'
import type { FileConfig } from './keyConnection'

const props = defineProps<{ files: FileConfig[]; application: string }>()
const { t } = useI18n()
const kc = useKeyConnectionCopy()
const { copyToClipboard } = useClipboard()
const launch = computed(() => props.application === 'opencode' ? 'opencode' : CONNECT_GUIDES[props.application as ConnectClient]?.launchCommand)
const isAlternative = (index: number) => props.application === 'claude' && index === 1
const isCommand = (file: FileConfig) => ['Terminal', 'PowerShell', 'Command Prompt'].includes(file.path)
const previews = ref<boolean[]>([])
function togglePreview(event: Event, index: number) {
  previews.value[index] = (event.currentTarget as HTMLDetailsElement).open
}

const copiedIndex = ref<number | null>(null)
let copyRequest = 0
let copyTimer: ReturnType<typeof setTimeout> | undefined
function clearCopyFeedback() {
  copyRequest++
  clearTimeout(copyTimer)
  copiedIndex.value = null
}
watch(() => props.files, clearCopyFeedback)
onBeforeUnmount(clearCopyFeedback)
async function copyContent(content: string, index: number) {
  clearCopyFeedback()
  const request = copyRequest
  const success = await copyToClipboard(content, t('keys.copied'))
  if (success && request === copyRequest) {
    copiedIndex.value = index
    copyTimer = setTimeout(() => { copiedIndex.value = null }, 2000)
  }
}
</script>

<style scoped>
.setup { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.step, .launch { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: 12px; padding: 12px 16px; border-radius: 10px; background: var(--ritel-surface-1); }
.step:first-child { border-start-start-radius: 26px; border-start-end-radius: 26px; }
.step:last-child, .step:has(+ .text-ink-muted), .launch { border-end-start-radius: 26px; border-end-end-radius: 26px; }
.step > .brand-shape { margin-top: 4px; }
.brand-shape { font-family: var(--ritel-heading); font-weight: 700; }
.step .btn { min-height: 44px; }
.instruction { min-width: 0; }
.instruction summary { font-weight: 600; }
.instruction code { font-family: var(--ritel-mono); overflow-wrap: anywhere; }
.instruction pre { max-height: 16rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.launch { grid-template-columns: auto minmax(0, 1fr); align-items: center; }
.alternative { order: 1; grid-template-columns: minmax(0, 1fr) auto; padding-block: 4px; background: transparent; color: var(--ritel-primary); }
@media (max-width: 600px) {
  .step, .launch { gap: 6px 10px; padding: 12px; }
  .step { grid-template-columns: auto minmax(0, 1fr); }
  .step .btn { grid-column: 2; justify-self: start; }
  .alternative { grid-template-columns: minmax(0, 1fr); padding-block: 2px; }
  .alternative .btn { grid-column: 1; }
  .instruction summary { font-size: .9375rem; }
}
</style>
