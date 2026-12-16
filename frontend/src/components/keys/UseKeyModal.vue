<template>
  <BaseDialog :show="show" :title="t(templateOnly ? 'teams.keys.configTemplate' : 'keys.useKeyModal.title')" width="wide" @close="emit('close')">
    <div ref="body" tabindex="-1" class="outline-none">
      <div v-if="show && templateOnly" class="space-y-3">
        <p class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">{{ t('teams.keys.configTemplateHint') }}</p>
        <template v-if="platform">
          <pre class="whitespace-pre-wrap break-all"><code>{{ teamTemplate }}</code></pre>
          <button type="button" class="btn btn-secondary" @click="copyToClipboard(teamTemplate)">{{ t('common.copy') }}</button>
        </template>
        <p v-else>{{ t('keys.useKeyModal.noGroupDescription') }}</p>
      </div>
      <template v-else-if="show">
        <div v-if="oneTime" class="mb-4 space-y-2">
          <p role="status" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">{{ t('teams.keys.oneTimeConfig') }}</p>
          <div class="flex flex-wrap items-center gap-3">
            <code class="min-w-0 flex-1 break-all">{{ apiKey }}</code>
            <button type="button" class="btn btn-secondary" @click="copyToClipboard(apiKey)">{{ t('common.copy') }}</button>
          </div>
        </div>
        <Panel v-if="Panel" ref="connectionPanel" v-bind="props" />
        <div v-else-if="failed" role="alert" class="flex flex-wrap items-center gap-3">
          {{ t('consoleUi.dashboard.loadFailed') }}
          <button type="button" class="btn btn-secondary" @click="retry">{{ t('common.retry') }}</button>
        </div>
        <p v-else role="status">{{ t('common.loading') }}</p>
      </template>
    </div>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3">
        <slot v-if="!templateOnly && !oneTime" name="footer-actions" :selection="connectionPanel?.quickConfigSelection" />
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useClipboard } from '@/composables/useClipboard'
import { loadKeyConnectionPanel, type KeyConnectionProps } from './keyConnection'

const props = defineProps<KeyConnectionProps & { templateOnly?: boolean; oneTime?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const body = ref<HTMLElement>()
const Panel = shallowRef<typeof import('./KeyConnectionPanel.vue').default>()
const connectionPanel = shallowRef<InstanceType<NonNullable<typeof Panel.value>>>()
const failed = ref(false)
const attempt = ref(0)

const teamTemplate = computed(() => {
  const root = (props.baseUrl || window.location.origin).replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
  switch (props.platform) {
    case 'openai': return `OPENAI_BASE_URL=${root}/v1\nOPENAI_API_KEY=YOUR_TEAM_API_KEY`
    case 'grok': return `GROK_MODELS_BASE_URL=${root}/v1\nXAI_API_KEY=YOUR_TEAM_API_KEY`
    case 'gemini': return `GOOGLE_GEMINI_BASE_URL=${root}\nGEMINI_API_KEY=YOUR_TEAM_API_KEY`
    case 'typesafe': return `POST ${root}/v1/systemone\nAuthorization: Bearer YOUR_TEAM_API_KEY`
    default: {
      const endpoint = props.platform === 'antigravity' && !root.endsWith('/antigravity') ? `${root}/antigravity` : root
      return `ANTHROPIC_BASE_URL=${endpoint}\nANTHROPIC_AUTH_TOKEN=YOUR_TEAM_API_KEY`
    }
  }
})

watch([() => props.show && !props.templateOnly, attempt], async ([open], _, onCleanup) => {
  if (!open || Panel.value) return
  let current = true
  onCleanup(() => { current = false })
  failed.value = false
  try {
    const panel = await loadKeyConnectionPanel()
    if (current) Panel.value = panel
  } catch {
    if (current) failed.value = true
  }
}, { immediate: true })

function retry() {
  body.value?.focus({ preventScroll: true })
  attempt.value++
}
</script>
