<template>
  <BaseDialog :show="show" :title="title" width="wide" @close="emit('close', connectionPanel?.editedSelection)">
    <div ref="body" tabindex="-1" class="outline-none" :aria-busy="checkingAccess" :inert="checkingAccess">
      <div v-if="show && templateOnly" class="grid justify-items-start gap-4">
        <p>{{ t('teams.keys.configTemplateHint') }}</p>
        <template v-if="platform">
          <pre class="code-block w-full whitespace-pre-wrap break-all"><code>{{ teamTemplate }}</code></pre>
          <button type="button" class="btn btn-secondary" @click="copyToClipboard(teamTemplate)">{{ t('common.copy') }}</button>
        </template>
        <p v-else>{{ t('keys.useKeyModal.noGroupDescription') }}</p>
      </div>
      <template v-else-if="show">
        <div v-if="oneTime" class="card-tone-orange mb-5 grid gap-3 rounded-[26px] px-6 py-5">
          <p role="status">{{ t('teams.keys.oneTimeConfig') }}</p>
          <div class="flex flex-wrap items-center gap-3">
            <code class="min-w-0 flex-1 basis-60 break-all">{{ apiKey }}</code>
            <button type="button" class="btn btn-secondary btn-sm" @click="copyToClipboard(apiKey)">{{ t('common.copy') }}</button>
          </div>
        </div>
        <Panel v-if="Panel" ref="connectionPanel" v-bind="panelProps" :key="keyRecord?.id" />
        <div v-else-if="failed" role="alert" class="flex flex-wrap items-center gap-3">
          {{ kc.setupError }}
          <button type="button" class="btn btn-secondary" @click="retry">{{ t('common.retry') }}</button>
        </div>
        <div v-else role="status" class="grid place-items-center py-16"><LoadingSpinner /><span class="sr-only">{{ t('common.loading') }}</span></div>
      </template>
    </div>
    <template v-if="$slots['footer-actions'] || templateOnly || oneTime" #footer>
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
import { useKeyConnectionCopy } from '@/components/keys/keyConnectionCopy'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { useClipboard } from '@/composables/useClipboard'
import type { SetupSelection } from '@/features/user-keys/setupNavigation'
import { loadKeyConnectionPanel, type KeyConnectionProps } from './keyConnection'

const props = defineProps<KeyConnectionProps & { templateOnly?: boolean; oneTime?: boolean; checkingAccess?: boolean }>()
const emit = defineEmits<{ close: [selection?: SetupSelection] }>()
const panelProps = computed(() => {
  const { checkingAccess: _checkingAccess, ...rest } = props
  return rest
})
const { t } = useI18n()
const kc = useKeyConnectionCopy()
const { copyToClipboard } = useClipboard()
const title = computed(() => props.templateOnly ? t('teams.keys.configTemplate') : props.keyRecord?.name || t('keys.useKeyModal.title'))
const body = ref<HTMLElement>()
const Panel = shallowRef<typeof import('./KeyConnectionPanel.vue').default>()
const connectionPanel = shallowRef<InstanceType<NonNullable<typeof Panel.value>>>()
defineExpose({ setupSelection: computed(() => connectionPanel.value?.setupSelection) })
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
