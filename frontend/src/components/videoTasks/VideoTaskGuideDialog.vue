<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useAppStore } from '@/stores/app'
import { normalizeV1BaseUrl, sanitizeUrl } from '@/utils/url'

defineEmits<{ close: [] }>()
const { t } = useI18n()
const app = useAppStore()
const { copyToClipboard } = useClipboard()
const prompt = ref(t('videoTasks.examplePrompt'))
const quote = (text: string) => `'${text.replace(/'/g, "'\\''")}'`
// The panel has read access only. Build the documented MiniMax-H3 example locally.
const command = computed(() => {
  const base = normalizeV1BaseUrl(sanitizeUrl(app.apiBaseUrl) || window.location.origin)
  const payload = { model: 'MiniMax-H3', prompt: prompt.value.trim(), seconds: '5', size: '1344x768', metadata: { ratio: '16:9' } }
  return [
    `curl --fail-with-body -sS ${quote(`${base}/videos`)}`,
    '  -H "Authorization: Bearer $SUB2API_KEY"',
    "  -H 'Content-Type: application/json'",
    `  --data ${quote(JSON.stringify(payload, null, 2))}`,
  ].join(' \\\n')
})
</script>

<template>
  <BaseDialog show :title="t('videoTasks.create')" width="wide" @close="$emit('close')">
    <div class="grid min-w-0 grid-cols-1 gap-4">
      <label>
        <span class="input-label">{{ t('videoTasks.prompt') }}</span>
        <textarea v-model="prompt" rows="3" class="input resize-y" />
      </label>
      <p>{{ t('videoTasks.exampleHint') }}</p>
      <details class="group rounded-[22px] bg-surface-2 px-4">
        <summary tabindex="0" class="py-3 font-medium">{{ t('videoTasks.exampleRequest') }} · MiniMax-H3 · 5 s</summary>
        <pre tabindex="0" class="hidden overflow-auto whitespace-pre-wrap pb-4 leading-relaxed group-open:block [overflow-wrap:anywhere]"><code>{{ command }}</code></pre>
      </details>
      <p class="text-ink-muted">{{ t('videoTasks.chargeHint') }}</p>
    </div>
    <template #footer>
      <RouterLink to="/keys" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t('nav.apiKeys') }}<Icon name="externalLink" size="sm" /></RouterLink>
      <button type="button" class="btn btn-primary" :disabled="!prompt.trim()" @click="copyToClipboard(command)">
        <Icon name="copy" size="sm" />{{ t('videoTasks.copyRequest') }}
      </button>
    </template>
  </BaseDialog>
</template>
