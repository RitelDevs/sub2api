<template>
  <BaseDialog
    :show="show"
    :title="t('keys.quickConfigureModal.title')"
    width="wide"
    @close="emit('close')"
  >
    <div class="grid gap-5">
      <div>
        <p>{{ t(isOpenAI ? 'keys.quickConfigureModal.openaiDescription' : 'keys.quickConfigureModal.description') }}</p>
        <p class="font-semibold">{{ t('keys.quickConfigureModal.warning') }}</p>
      </div>
      <p v-if="selection" class="flex flex-wrap gap-1.5" data-testid="quick-config-selection">
        <span class="badge badge-primary">{{ selection.model }}</span><span v-if="selection.reasoningEffort" class="badge badge-gray">{{ selection.reasoningEffort }}</span>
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
        <p v-if="includeModelCatalog && catalogState === 'loading'" data-testid="quick-config-catalog-loading" class="input-hint">{{ t('keys.quickConfigureModal.importCatalogLoading') }}</p>
        <p v-else-if="includeModelCatalog && catalogState === 'ready'" data-testid="quick-config-catalog-ready" class="input-hint">{{ t('keys.quickConfigureModal.importCatalogReady', { count: catalogModelCount }) }}</p>
        <p v-else-if="includeModelCatalog && catalogState === 'error'" data-testid="quick-config-catalog-error" class="input-error-text">{{ t('keys.quickConfigureModal.importCatalogError') }}</p>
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
import { buildCodexModelCatalogUrl, fetchCodexModelsManifest, OPENAI_CODEX_CATALOG_CLIENT_VERSION } from '@/api/codex'
import type { CodexQuickConfigSelection } from './keyConnection'
import { useKeyConnectionCopy } from './keyConnectionCopy'
import {
  buildMacLinuxCodexQuickConfigScript,
  buildWindowsCmdCodexQuickConfigScript,
  type CodexQuickConfigPlatform
} from '@/utils/codexQuickConfig'

const props = defineProps<{
  show: boolean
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
type CatalogState = 'idle' | 'loading' | 'ready' | 'error'

const detectPlatform = (): TargetPlatform => /windows/i.test(navigator.userAgent) ? 'windows' : 'unix'
const activePlatform = ref<TargetPlatform>(detectPlatform())
const copied = ref(false)
type ActionStatus = 'copySuccess' | 'downloadSuccess' | 'error' | null
const actionStatus = ref<ActionStatus>(null)
const isOpenAI = computed(() => !props.platform || props.platform === 'openai')
const catalogOversized = computed(() => (props.selection?.catalog.responseBytes ?? 0) > 1024 * 1024)
const defaultCatalogMode = computed(() => isOpenAI.value ? props.selection?.catalogMode ?? 'remote' : 'none')
const catalogMode = ref<CatalogMode>(defaultCatalogMode.value)
const includeModelCatalog = computed({
  get: () => catalogMode.value === 'file',
  set: (enabled: boolean) => { catalogMode.value = enabled ? 'file' : 'none' }
})
const modelCatalogUrl = computed(() => buildCodexModelCatalogUrl(props.baseUrl))
const catalogState = ref<CatalogState>('idle')
const catalogContent = ref('')
const catalogModelCount = ref(0)
let catalogController: AbortController | null = null
let catalogRequestID = 0

const input = computed(() => ({
  apiKey: props.apiKey,
  baseUrl: props.baseUrl.trim() || window.location.origin,
  platform: props.platform,
  siteName: props.siteName,
  model: props.selection?.model,
  reasoningEffort: props.selection?.reasoningEffort,
  modelCatalogUrl: isOpenAI.value && catalogMode.value === 'remote' ? modelCatalogUrl.value : undefined,
  modelCatalogContent: includeModelCatalog.value && catalogState.value === 'ready' ? catalogContent.value : undefined
}))

const script = computed(() => activePlatform.value === 'windows'
  ? buildWindowsCmdCodexQuickConfigScript(input.value)
  : buildMacLinuxCodexQuickConfigScript(input.value))

const fileName = computed(() => activePlatform.value === 'windows'
  ? 'sub2api-codex-config.cmd'
  : 'sub2api-codex-config.sh')

const runCommand = computed(() => activePlatform.value === 'windows'
  ? t('keys.quickConfigureModal.windowsRun')
  : `chmod +x ${fileName.value} && ./${fileName.value}`)

const scriptReady = computed(() => !includeModelCatalog.value || catalogState.value === 'ready')

watch(() => props.show, (show) => {
  if (show) {
    activePlatform.value = detectPlatform()
    copied.value = false
    actionStatus.value = null
    catalogMode.value = defaultCatalogMode.value
  }
})

watch([() => props.show, includeModelCatalog, () => props.baseUrl, () => props.apiKey, () => props.selection], ([show, enabled]) => {
  if (show && enabled) void loadCatalog()
  else resetCatalog()
}, { immediate: true })

function resetCatalog() {
  catalogController?.abort()
  catalogController = null
  catalogRequestID += 1
  catalogState.value = 'idle'
  catalogContent.value = ''
  catalogModelCount.value = 0
}

async function loadCatalog() {
  if (!includeModelCatalog.value || !props.apiKey) return
  catalogController?.abort()
  const controller = new AbortController()
  const requestID = ++catalogRequestID
  catalogController = controller
  catalogState.value = 'loading'
  try {
    const result = props.selection?.catalog ?? await fetchCodexModelsManifest(
      props.baseUrl,
      props.apiKey,
      controller.signal,
      isOpenAI.value ? OPENAI_CODEX_CATALOG_CLIENT_VERSION : undefined
    )
    if (requestID !== catalogRequestID) return
    catalogContent.value = result.content
    catalogModelCount.value = result.modelCount
    catalogState.value = 'ready'
  } catch (error) {
    const errorName = error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : ''
    if (requestID !== catalogRequestID || errorName === 'AbortError') return
    catalogState.value = 'error'
  } finally {
    if (requestID === catalogRequestID) catalogController = null
  }
}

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
