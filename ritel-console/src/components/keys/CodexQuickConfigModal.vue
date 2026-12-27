<template>
  <BaseDialog
    :show="show"
    :title="t('keys.quickConfigureModal.title')"
    width="wide"
    @close="emit('close')"
  >
    <p v-if="state === 'loading'" role="status">{{ kc.modelsLoading }}</p>
    <div v-else-if="!modelVerified" class="flex flex-wrap items-center gap-3">
      <p role="alert" class="input-error-text">{{ modelError }}</p>
      <button v-if="needsCatalog" type="button" class="btn btn-secondary btn-sm" data-testid="quick-config-retry" @click="reload">
        {{ kc.modelsRetry }}
      </button>
    </div>
    <div v-else class="grid gap-5" :aria-busy="checkingAccess" :inert="checkingAccess">
      <div>
        <p>{{ t(isOpenAI ? 'keys.quickConfigureModal.openaiDescription' : 'keys.quickConfigureModal.description') }}</p>
        <p class="font-semibold">{{ t('keys.quickConfigureModal.warning') }}</p>
      </div>
      <p class="flex flex-wrap gap-1.5" data-testid="quick-config-selection">
        <span class="badge badge-primary">{{ model }}</span><span v-if="selection?.reasoningEffort" class="badge badge-gray">{{ selection.reasoningEffort }}</span>
      </p>

      <div class="button-group justify-self-start" role="tablist">
        <button type="button" role="tab" :aria-selected="activePlatform === 'unix'" data-testid="quick-config-unix-tab" @click="activePlatform = 'unix'">{{ t('keys.quickConfigureModal.macLinux') }}</button>
        <button type="button" role="tab" :aria-selected="activePlatform === 'windows'" data-testid="quick-config-windows-tab" @click="activePlatform = 'windows'">{{ t('keys.quickConfigureModal.windows') }}</button>
      </div>

      <div>
        <label v-if="isOpenAI" class="block">
          <span class="input-label">{{ t('keys.useKeyModal.codexModelCatalog.mode') }}</span>
          <select v-model="catalogMode" data-testid="quick-config-catalog-mode" class="input">
            <option value="remote" :disabled="catalogOversized">{{ t('keys.useKeyModal.codexModelCatalog.remote') }}</option>
            <option value="file">{{ t('keys.useKeyModal.codexModelCatalog.local') }}</option>
            <option value="none" :disabled="selection?.reasoningEffort === 'persistent'">{{ t('keys.quickConfigureModal.noCatalog') }}</option>
          </select>
        </label>
        <p v-if="isOpenAI && catalogMode === 'remote'" class="input-hint break-all font-mono">{{ modelCatalogUrl }}</p>
        <p v-if="selection?.reasoningEffort === 'persistent' && catalogMode === 'remote'" class="input-hint">{{ kc.persistentDiscovery }}</p>
        <label v-if="!isOpenAI" class="flex cursor-pointer items-center gap-3">
          <input v-model="includeModelCatalog" type="checkbox" data-testid="quick-config-import-catalog" />
          <span class="min-w-0"><span class="block font-semibold">{{ t('keys.quickConfigureModal.importCatalog') }}</span><span class="text-ink-muted">{{ t('keys.quickConfigureModal.importCatalogHint') }}</span></span>
        </label>
        <p v-if="includeModelCatalog && catalog" data-testid="quick-config-catalog-ready" class="input-hint">{{ t('keys.quickConfigureModal.importCatalogReady', { count: catalog.modelCount }) }}</p>
      </div>

      <div class="grid min-w-0 gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <strong class="min-w-0 flex-1 basis-64 break-all font-mono text-[.9375rem]">{{ fileName }}</strong>
          <button type="button" :disabled="!scriptReady" class="btn btn-secondary btn-sm" data-testid="quick-config-copy" @click="copyScript">
            <Icon :name="copied ? 'check' : 'clipboard'" size="sm" />{{ copied ? t('keys.quickConfigureModal.copied') : t('keys.quickConfigureModal.copy') }}
          </button>
          <button type="button" :disabled="!scriptReady" class="btn btn-primary btn-sm" data-testid="quick-config-download" @click="downloadScript">
            <Icon name="download" size="sm" />{{ t('keys.quickConfigureModal.download') }}
          </button>
        </div>
        <pre class="code-block max-h-72 overflow-auto" tabindex="0"><code>{{ script }}</code></pre>
      </div>

      <p v-if="actionStatus" role="status" aria-live="polite" data-testid="quick-config-action-status" :class="actionStatus === 'error' ? 'font-semibold text-[var(--ritel-danger)]' : 'font-semibold'">{{ t(`keys.quickConfigureModal.${actionStatus}Message`) }}</p>

      <div>
        <p class="input-label">{{ t('keys.quickConfigureModal.runTitle') }}</p>
        <p v-if="activePlatform === 'windows'">{{ runCommand }}</p>
        <code v-else class="code break-all">{{ runCommand }}</code>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveAs } from 'file-saver'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { buildCodexModelCatalogUrl } from '@/api/codex'
import { useSetupCatalog } from './useSetupCatalog'
import type { CodexQuickConfigSelection } from './keyConnection'
import { useKeyConnectionCopy } from './keyConnectionCopy'
import { parseCcSwitchModels } from '@/utils/ccsModelSelection'
import {
  buildMacLinuxCodexQuickConfigScript,
  buildWindowsCmdCodexQuickConfigScript,
  resolveCodexQuickConfigModel,
  type CodexQuickConfigPlatform
} from '@/utils/codexQuickConfig'

const props = defineProps<{
  show: boolean
  checkingAccess?: boolean
  apiKey: string
  baseUrl: string
  platform?: CodexQuickConfigPlatform | null
  selection?: CodexQuickConfigSelection
  siteName?: string
}>()

const emit = defineEmits<{ (event: 'close'): void }>()
const { t } = useI18n()
const kc = useKeyConnectionCopy()

type TargetPlatform = 'unix' | 'windows'
type CatalogMode = 'none' | 'remote' | 'file'

const detectPlatform = (): TargetPlatform => /windows/i.test(navigator.userAgent) ? 'windows' : 'unix'
const activePlatform = ref<TargetPlatform>(detectPlatform())
const copied = ref(false)
type ActionStatus = 'copySuccess' | 'downloadSuccess' | 'error' | null
const actionStatus = ref<ActionStatus>(null)
const isOpenAI = computed(() => !props.platform || props.platform === 'openai')
// Legacy routed shortcuts outside the Codex picker have no selection to reuse.
const needsCatalog = computed(() => !isOpenAI.value && !props.selection)
const { state, models, manifest, reload } = useSetupCatalog(() => {
  if (!props.show || !needsCatalog.value || !props.platform || !props.apiKey.trim()) return
  return { platform: props.platform, baseUrl: props.baseUrl, apiKey: props.apiKey }
})
const catalog = computed(() => needsCatalog.value ? manifest.value : props.selection?.catalog)
const model = computed(() => resolveCodexQuickConfigModel(props.platform, props.selection?.model))
const modelVerified = computed(() => {
  const id = model.value
  if (!props.show || !props.apiKey.trim() || !catalog.value || !id) return false
  if (needsCatalog.value) return state.value === 'ready' && models.value.some(item => item.id === id)
  if (props.selection?.model !== id || (isOpenAI.value && !id.startsWith('gpt-'))) return false
  try {
    return parseCcSwitchModels(catalog.value.content).some(item => item.id === id)
  } catch {
    return false
  }
})
const modelError = computed(() => state.value === 'error' ? kc.value.modelsError
  : catalog.value && model.value ? kc.value.unsupportedModel(model.value) : kc.value.modelsUnavailable)
const catalogOversized = computed(() => (catalog.value?.responseBytes ?? 0) > 1024 * 1024)
const defaultCatalogMode = computed<CatalogMode>(() => {
  if (!isOpenAI.value) return props.selection?.catalogMode === 'file' ? 'file' : 'none'
  return catalogOversized.value ? 'file' : props.selection?.catalogMode ?? 'remote'
})
const catalogMode = ref<CatalogMode>(defaultCatalogMode.value)
const includeModelCatalog = computed({
  get: () => catalogMode.value === 'file',
  set: (enabled: boolean) => { catalogMode.value = enabled ? 'file' : 'none' }
})
const modelCatalogUrl = computed(() => buildCodexModelCatalogUrl(props.baseUrl))

const input = computed(() => ({
  apiKey: props.apiKey,
  baseUrl: props.baseUrl.trim() || window.location.origin,
  platform: props.platform,
  siteName: props.siteName,
  model: model.value,
  reasoningEffort: props.selection?.reasoningEffort,
  modelCatalogUrl: isOpenAI.value && catalogMode.value === 'remote' ? modelCatalogUrl.value : undefined,
  modelCatalogContent: includeModelCatalog.value ? catalog.value?.content : undefined
}))

const scriptReady = computed(() => !props.checkingAccess && modelVerified.value &&
  !(catalogMode.value === 'remote' && catalogOversized.value) &&
  !(catalogMode.value === 'none' && props.selection?.reasoningEffort === 'persistent'))
const script = computed(() => !scriptReady.value ? '' : activePlatform.value === 'windows'
  ? buildWindowsCmdCodexQuickConfigScript(input.value)
  : buildMacLinuxCodexQuickConfigScript(input.value))

const fileName = computed(() => activePlatform.value === 'windows'
  ? 'sub2api-codex-config.cmd'
  : 'sub2api-codex-config.sh')

const runCommand = computed(() => activePlatform.value === 'windows'
  ? t('keys.quickConfigureModal.windowsRun')
  : `chmod +x ${fileName.value} && ./${fileName.value}`)

watch([() => props.show, () => props.apiKey, () => props.baseUrl, () => props.platform, () => props.selection], ([show]) => {
  if (show) {
    activePlatform.value = detectPlatform()
    copied.value = false
    actionStatus.value = null
    catalogMode.value = defaultCatalogMode.value
  }
})

async function copyScript() {
  if (!scriptReady.value) return
  try {
    await navigator.clipboard.writeText(script.value)
    copied.value = true
    actionStatus.value = 'copySuccess'
    window.setTimeout(() => { copied.value = false }, 1800)
  } catch {
    copied.value = false
    actionStatus.value = 'error'
  }
}

function downloadScript() {
  if (!scriptReady.value) return
  try {
    saveAs(new Blob([script.value], { type: 'text/plain;charset=utf-8' }), fileName.value)
    actionStatus.value = 'downloadSuccess'
  } catch {
    actionStatus.value = 'error'
  }
}
</script>
