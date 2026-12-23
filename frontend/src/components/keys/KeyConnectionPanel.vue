<template>
  <div class="connection">
    <dl v-if="keyRecord" class="segmented" data-testid="key-connection-summary">
      <div v-for="endpoint in connectionUrls" :key="endpoint.url" class="connection-row">
        <dt>{{ kc.configUrl }}<template v-if="endpoint.label"> · {{ endpoint.label }}</template></dt>
        <dd><code data-testid="connection-url">{{ endpoint.url }}</code></dd>
        <button type="button" class="btn btn-secondary btn-sm" data-testid="copy-connection-url" :aria-label="`${kc.copyUrl} ${kc.configUrl}`" @click="clipboardCopy(endpoint.url)">{{ kc.copyUrl }}</button>
      </div>
      <div class="connection-row">
        <dt>API Key</dt>
        <dd><code data-testid="connection-key">{{ apiKey }}</code></dd>
        <button type="button" class="btn btn-secondary btn-sm" data-testid="copy-connection-key" :aria-label="`${kc.copyKey} API Key`" @click="clipboardCopy(apiKey)">{{ kc.copyKey }}</button>
      </div>
    </dl>

    <div v-if="!platform" class="connection-warning card-tone-orange">
      <AppHeading as="h3" variant="subsection">{{ t('keys.useKeyModal.noGroupTitle') }}</AppHeading>
      <p>{{ t('keys.useKeyModal.noGroupDescription') }}</p>
    </div>

    <template v-else>
      <nav v-if="applicationTabs.length" class="connection-apps" role="tablist" :aria-label="kc.application">
        <button
          v-for="tab in applicationTabs"
          :id="`connection-tab-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          class="chip"
          :data-app-tab="tab.id"
          :data-on="activeApplication === tab.id"
          :aria-selected="activeApplication === tab.id"
          :tabindex="activeApplication === tab.id ? 0 : -1"
          aria-controls="connection-application-panel"
          @keydown="onApplicationTabKeydown($event, tab.id)"
          @click="activeClientTab = tab.id"
        >
          <CcsAppIcon :app="tab.id" />{{ tab.label }}
        </button>
      </nav>

      <section id="connection-application-panel" class="connection" :role="applicationTabs.length ? 'tabpanel' : undefined" :aria-labelledby="applicationTabs.length ? `connection-tab-${activeApplication}` : undefined" :data-application="activeApplication">
        <section v-if="platform !== 'typesafe'" class="card connection-models" data-testid="application-model-selection" aria-live="polite">
          <div v-if="unavailableMessage()" class="flex flex-wrap items-center gap-3">
            <LoadingSpinner v-if="['idle', 'loading'].includes(codexModelManifestState)" size="sm" />
            <p :role="codexModelManifestState === 'error' ? 'alert' : 'status'" class="min-w-0 flex-1" data-testid="model-selection-status">{{ unavailableMessage() }}</p>
            <button v-if="codexModelManifestState === 'error'" type="button" class="btn btn-secondary btn-sm" data-testid="models-retry" @click="retryModelManifest">{{ kc.modelsRetry }}</button>
          </div>
          <template v-if="modelSetupReady">
            <p v-if="nativeClaude" data-testid="native-claude-model">{{ kc.nativeClaudeModel }}</p>
            <KeyModelPicker v-else v-model="selectedModel" :options="modelOptions" :label="kc.defaultModel" />
            <KeyEffortControl v-if="effortOptions.length" v-model="requestedEffort" :options="effortOptions" :label="kc.reasoningEffort" />
            <div v-if="effortOptions.includes('persistent')" class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" class="chip" :aria-pressed="persistentActive" data-testid="codex-persistent" @click="requestedEffort = persistentActive ? '' : 'persistent'">
                <span aria-hidden="true" class="text-xl leading-none">∞</span>Persistent
              </button>
              <p class="connection-note min-w-0 flex-1 basis-48">{{ persistentActive ? kc.persistentActive : kc.persistentHint }}</p>
            </div>
            <p v-else-if="persistentNotice" class="connection-note" data-testid="codex-persistent-notice">
              {{ persistentNotice }}
              <button v-if="!persistentRestricted" type="button" class="theme-action-link" data-testid="refresh-models" @click="retryModelManifest">{{ kc.refreshModels }}</button>
            </p>
            <ul v-if="!nativeClaude" class="flex flex-wrap gap-1.5" data-testid="model-catalog-capabilities">
              <li v-for="capability in capabilities" :key="capability" class="badge badge-gray">{{ capability }}</li>
            </ul>
            <dl v-if="roleModels || nativeClaude" class="connection-roles" data-testid="model-role-table">
              <div v-for="(model, role) in roleModels" :key="role"><dt class="capitalize">{{ role }}</dt><dd>{{ model }}</dd></div>
              <div v-if="activeApplication === 'claude'"><dt>Subagent</dt><dd>{{ kc.subagentInherit }}</dd></div>
            </dl>
          </template>
        </section>

        <div v-if="selectedCcsProfiles.length || showMagpieImport" class="connection" data-testid="selected-application-import">
          <div class="flex flex-wrap gap-2">
            <button v-for="(profile, index) in selectedCcsProfiles" :key="profile.id" type="button" class="btn" :class="index ? 'btn-tonal' : 'btn-primary'" :disabled="!canImportApplication(profile)" :title="unavailableMessage(profile) || undefined" :data-testid="`connection-ccs-${profile.id}`" @click="importConnection(profile)">
              <Icon name="download" size="sm" />{{ kc.oneClickImport }}<template v-if="selectedCcsProfiles.length > 1"> · {{ profile.label }}</template>
            </button>
            <button v-if="showMagpieImport" type="button" class="btn btn-tonal" :disabled="!canImportMagpie" data-testid="connection-magpie" @click="importMagpie">
              <Icon name="download" size="sm" />{{ kc.magpieImport }}
            </button>
            <button v-if="fullProviderConfig" type="button" class="btn btn-secondary" data-testid="copy-full-provider-config" @click="clipboardCopy(fullProviderConfig.content)">
              <Icon name="clipboard" size="sm" />{{ kc.copyFullProviderConfig }}
            </button>
          </div>
          <p v-if="ccsImportFailed" role="alert" class="input-error-text">{{ t('keys.ccSwitchNotInstalled') }}</p>
          <p v-if="magpieImportFailed" role="alert" class="input-error-text" data-testid="magpie-import-error">{{ kc.magpieImportError }}</p>

          <details class="connection-disclosure" data-testid="import-notes">
            <summary>{{ kc.importNotes }}</summary>
            <div class="connection-disclosure-body">
              <ul class="connection-notes">
                <li v-for="note in importNotes" :key="note.text" :data-testid="note.id">{{ note.text }}</li>
                <li v-if="fullProviderConfig" data-testid="full-provider-config">{{ kc.copyFullProviderConfig }} ({{ fullProviderConfig.formatLabel }}): {{ kc.fullProviderConfigScope }}<template v-if="fullProviderConfig.requiresProviderId"> {{ kc.providerIdPlaceholder }}</template></li>
              </ul>
              <p class="flex flex-wrap gap-x-5 gap-y-2">
                <a v-if="activeApplication === 'claude-desktop'" href="https://github.com/farion1231/cc-switch/blob/v4.0.26/docs/user-manual/zh/2-providers/2.6-claude-desktop.md" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ kc.officialGuide }}</a>
                <a v-if="selectedCcsProfiles.length" href="https://ccswitch.io" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ kc.downloadCcs }}</a>
                <a v-if="showMagpieImport" href="https://usemagpie.ai" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ kc.downloadMagpie }}</a>
              </p>
            </div>
          </details>
        </div>

        <section v-if="activeClientTab === 'dsh'" class="card connection-models" data-testid="dsh-guide">
          <AppHeading as="h3" variant="subsection">DeepSeek Harness</AppHeading>
          <ol class="connection-notes list-decimal">
            <li>{{ kc.dshStart }} <code class="code">npx @deepseek-ai/dsh web</code></li>
            <li>{{ kc.dshProvider }}</li>
            <li>{{ kc.dshConnection }} <code class="code">{{ dshConnectionUrl }}</code> · {{ dshProtocol }}</li>
            <li>{{ kc.dshModels }}</li>
          </ol>
          <a href="https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/providers.md" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ kc.officialGuide }}</a>
        </section>

        <details v-else-if="hasManualConfiguration" class="connection-advanced connection-disclosure" data-testid="advanced-configuration" :open="advancedOpen" @toggle="advancedOpen = ($event.target as HTMLDetailsElement).open">
          <summary tabindex="0">{{ kc.advancedConfiguration }}</summary>
          <div class="connection-disclosure-body" :inert="!advancedOpen">
            <div class="connection-options">
              <div v-if="platform === 'openai' && activeClientTab === 'codex'" data-testid="codex-transport">
                <span class="input-label">{{ kc.connectionMethod }}</span>
                <SegmentedControl v-model="codexWebSocket" :options="transportOptions" :label="kc.connectionMethod" />
              </div>
              <div v-if="showCodexAuthMode">
                <span class="input-label">{{ t('keys.useKeyModal.openai.authModeTitle') }}</span>
                <SegmentedControl v-model="codexAuthMode" :options="authOptions" :label="t('keys.useKeyModal.openai.authModeTitle')">
                  <template #default="{ option }"><span :data-testid="`codex-auth-mode-${option.value}`">{{ option.label }}</span></template>
                </SegmentedControl>
              </div>
              <div v-if="showShellTabs">
                <span class="input-label">{{ kc.operatingSystem }}</span>
                <SegmentedControl v-model="activeTab" :options="currentTabs" :label="kc.operatingSystem" />
              </div>
            </div>
            <p v-if="showCodexAuthMode && codexAuthMode === 'api-key'" class="connection-note" data-testid="codex-api-key-restart-notice">{{ t('keys.useKeyModal.openai.authModeApiKeyRestartNotice') }}</p>

            <div v-for="(file, index) in currentFiles" :key="index" class="connection-file relative">
              <div class="flex items-center justify-between gap-3">
                <p class="min-w-0"><strong class="connection-path">{{ file.path }}</strong><span v-if="file.hint" class="connection-note block">{{ file.hint }}</span></p>
                <button type="button" class="btn btn-secondary btn-sm shrink-0" @click="copyContent(file.content, index)">
                  <Icon :name="copiedIndex === index ? 'check' : 'clipboard'" size="sm" />{{ copiedIndex === index ? t('keys.useKeyModal.copied') : t('keys.useKeyModal.copy') }}
                </button>
              </div>
              <pre class="code-block" tabindex="0"><code v-text="file.content"></code></pre>
            </div>
            <p v-if="showPlatformNote" class="connection-note">{{ platformNote }}</p>

            <section v-if="showCodexModelCatalog" class="connection-file" data-testid="codex-model-catalog">
              <AppHeading as="h3" variant="subsection">{{ t('keys.useKeyModal.codexModelCatalog.title') }}</AppHeading>
              <div class="flex flex-wrap items-center gap-2">
                <select v-model="codexModelCatalogMode" data-testid="codex-model-catalog-mode" :aria-label="t('keys.useKeyModal.codexModelCatalog.mode')" class="input min-w-0 flex-1 basis-64">
                  <option value="remote" :disabled="codexModelCatalogOversized">{{ t('keys.useKeyModal.codexModelCatalog.remote') }}</option>
                  <option value="file">{{ t('keys.useKeyModal.codexModelCatalog.local') }}</option>
                </select>
                <button v-if="codexModelManifestState === 'ready'" type="button" class="btn btn-secondary" @click="downloadCodexModelManifest">
                  <Icon name="download" size="sm" />{{ t('keys.useKeyModal.codexModelCatalog.download') }}
                </button>
                <button v-else type="button" data-testid="codex-model-catalog-fetch" class="btn btn-secondary" :disabled="codexModelManifestState === 'loading' || !apiKey" @click="retryModelManifest">
                  {{ codexModelManifestState === 'error' ? t('keys.useKeyModal.codexModelCatalog.retry') : t('keys.useKeyModal.codexModelCatalog.fetch') }}
                </button>
              </div>
              <p class="connection-note"><code class="break-all">{{ codexModelCatalogMode === 'remote' ? codexModelCatalogUrl : codexModelCatalogPath }}</code></p>
              <p v-if="codexModelCatalogMode === 'file'" class="connection-note">{{ t(codexModelCatalogOversized ? 'keys.useKeyModal.codexModelCatalog.oversized' : 'keys.useKeyModal.codexModelCatalog.description') }}</p>
              <p v-if="codexModelManifestState === 'ready'" class="connection-note">{{ t('keys.useKeyModal.codexModelCatalog.modelsCount', { count: codexModelManifest?.modelCount }) }}</p>
              <p v-else-if="codexModelManifestState === 'error'" class="input-error-text">{{ t('keys.useKeyModal.codexModelCatalog.errorDescription') }}</p>
            </section>
          </div>
        </details>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useKeyConnectionCopy } from './keyConnectionCopy'
import KeyEffortControl from './KeyEffortControl.vue'
import KeyModelPicker from './KeyModelPicker.vue'
import CcsAppIcon from './CcsAppIcon.vue'
import { saveAs } from 'file-saver'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { buildCodexModelCatalogUrl, fetchCodexModelsManifest, type CodexModelsManifestResult } from '@/api/codex'
import { escapeTomlBasicString } from '@/utils/codexQuickConfig'
import type { CodexQuickConfigSelection, KeyConnectionProps } from './keyConnection'
import { buildCcSwitchImportDeeplink, getCcSwitchApplicationProfiles, isCcSwitchOmpKeyReference, type CcSwitchApplicationProfile } from '@/utils/ccswitchImport'
import { buildCcSwitchProviderConfig } from '@/utils/ccsProviderConfig'
import { buildCodexImportConfig } from '@/utils/codexImportConfig'
import { buildMagpieImportUrl } from '@/utils/magpieImport'
import { CODEX_PERSISTENT_MODEL, parseCcSwitchModels, ccSwitchContextWindow, ccSwitchEffortOptions, type CcSwitchImportContext, type CcsModelInfo } from '@/utils/ccsModelSelection'

interface FileConfig {
  path: string
  content: string
  hint?: string
}

const props = defineProps<KeyConnectionProps>()

const { t } = useI18n()
const kc = useKeyConnectionCopy()
const { copyToClipboard: clipboardCopy } = useClipboard()

const ccsImportFailed = ref(false)
const magpieImportFailed = ref(false)
const showMagpieImport = computed(() => !!props.keyRecord && !!props.platform && props.platform !== 'typesafe')
const canImportMagpie = computed(() => props.show && showMagpieImport.value && !!props.apiKey && codexModelManifestState.value === 'ready' && !!modelOptions.value.length && !props.keyRecord?.group?.claude_code_only)
function importMagpie() {
  if (!canImportMagpie.value || !props.keyRecord || !props.platform) return
  magpieImportFailed.value = false
  try {
    const url = buildMagpieImportUrl({
      baseUrl: props.baseUrl || window.location.origin, apiKey: props.apiKey,
      dashboardOrigin: window.location.origin, keyId: props.keyRecord.id, keyName: props.keyRecord.name,
      platform: props.platform,
      app: activeApplication.value === 'grok' ? 'grokbuild' : activeApplication.value as CcSwitchApplicationProfile['app'],
      context: importContext.value
    })
    window.open(url, '_blank', 'noopener,noreferrer')
  } catch {
    magpieImportFailed.value = true
  }
}
const codexEfforts = ref<Record<string, string>>({})
const selectedModels = ref<Record<string, string>>({})
const availableModels = ref<CcsModelInfo[]>([])
const activeApplication = computed(() => activeClientTab.value)
const importContext = computed<CcSwitchImportContext>(() => ({
  models: availableModels.value,
  selectedModel: selectedModels.value[activeApplication.value],
  allowLongContext: props.keyRecord?.allow_long_context,
  contextTokenLimit: props.keyRecord?.context_token_limit,
  maxReasoningEffort: props.keyRecord?.group?.max_reasoning_effort,
  allowCodexPersistent: activeApplication.value === 'codex' && props.platform === 'openai' &&
    props.keyRecord?.group?.platform === 'openai' && !props.keyRecord.reasoning_effort,
  requestedEfforts: activeApplication.value === 'codex' ? codexEfforts.value : undefined,
}))
const applicationProfiles = computed(() => props.platform
  ? getCcSwitchApplicationProfiles(props.platform, props.publicSettings?.ccs_import_config, importContext.value) : [])
const activeProfiles = computed(() => applicationProfiles.value.filter(profile => profile.app === (activeApplication.value === 'grok' ? 'grokbuild' : activeApplication.value)))
const selectedCcsProfiles = computed(() => !props.keyRecord || props.publicSettings?.hide_ccs_import_button ? [] : activeProfiles.value)
const activeProfile = computed(() => activeProfiles.value[0] ?? (props.platform
  ? getCcSwitchApplicationProfiles(props.platform, undefined, importContext.value).find(profile => profile.app === (activeApplication.value === 'grok' ? 'grokbuild' : activeApplication.value)) : undefined))
const modelOptions = computed(() => activeProfile.value?.modelOptions ?? [])
const selectedModel = computed({
  get: () => String(activeProfile.value?.parameters.model || ''),
  set: (model: string) => { selectedModels.value[activeApplication.value] = model }
})
const nativeClaude = computed(() => activeProfile.value?.nativeClaude === true)
// An administrator's supplied configuration owns its own options.
const usesCodexPicker = computed(() => activeApplication.value === 'codex' && !activeProfiles.value.some(profile => profile.parameters.config))
const effortOptions = computed(() => usesCodexPicker.value
  ? ccSwitchEffortOptions(selectedModel.value, importContext.value) : [])
const persistentActive = computed(() => activeProfile.value?.reasoningEffort === 'persistent')
const persistentRestricted = computed(() => !importContext.value.allowCodexPersistent || !!importContext.value.maxReasoningEffort)
const persistentNotice = computed(() => {
  if (!usesCodexPicker.value || props.platform !== 'openai' || props.keyRecord?.group?.platform !== 'openai' || !selectedModel.value.startsWith('gpt-')) return ''
  if (!modelOptions.value.includes(CODEX_PERSISTENT_MODEL)) return kc.value.astraMissing
  if (selectedModel.value !== CODEX_PERSISTENT_MODEL) return ''
  return persistentRestricted.value ? kc.value.persistentRestricted : kc.value.persistentMissing
})
const requestedEffort = computed({
  get: () => codexEfforts.value[selectedModel.value] || '',
  set: (value: string) => { codexEfforts.value[selectedModel.value] = value },
})
const roleModels = computed(() => activeProfile.value?.roleModels)
const capabilities = computed(() => [
  activeProfile.value?.contextWindow && `${kc.value.contextWindow} ${activeProfile.value.contextWindow.toLocaleString()}`,
  `${kc.value.reasoningEffort} ${activeProfile.value?.reasoningEffort ?? kc.value.clientDefault}`,
  selectedInputModalities.value.length && `${kc.value.inputModalities} ${selectedInputModalities.value.join(' / ')}`,
].filter(Boolean) as string[])
const importNotes = computed(() => {
  const app = activeApplication.value
  const notes: { id?: string; text: string }[] = []
  if (selectedCcsProfiles.value.length) {
    if (app === 'codex') notes.push({ text: kc.value.codexSharedConfig }, { id: 'codex-fast-notice', text: kc.value.codexFastNotice })
    if (app === 'claude-desktop') notes.push(
      { id: 'claude-desktop-import-guide', text: kc.value.claudeDesktopSeparate },
      { id: 'desktop-model-limits', text: kc.value.desktopModelLimits },
      { text: kc.value.claudeDesktopRestart })
    else notes.push({ text: ['gemini', 'agy'].includes(app) ? kc.value.geminiNativeOnly : kc.value.ccsRouting })
    if (app === 'kimi') notes.push({ text: kc.value.kimiModelNamespace })
    if (app === 'omp') notes.push({ text: kc.value.ompKeyLimit })
    if (!nativeClaude.value) notes.push({ id: 'model-selection-scope', text: kc.value.modelSelectionScope })
    if (['claude-desktop', 'mcode', 'kimi', 'dsh', 'omp'].includes(app)) notes.push({ text: kc.value.ccsNewImportVersion })
  }
  if (showMagpieImport.value) notes.push({ id: 'magpie-import-guide', text: kc.value.magpieImportScope })
  return notes
})
const selectedInputModalities = computed(() => availableModels.value.find(model => model.id === selectedModel.value)?.inputModalities ?? [])
const modelSetupReady = computed(() => codexModelManifestState.value === 'ready' && !!activeProfile.value && !activeProfile.value.unavailableReason && modelOptions.value.length > 0)
function unavailableMessage(profile = activeProfile.value): string {
  if (codexModelManifestState.value === 'loading' || codexModelManifestState.value === 'idle') return kc.value.modelsLoading
  if (codexModelManifestState.value === 'error') return kc.value.modelsError
  if (profile?.unavailableReason === 'protocol') return ['gemini', 'agy'].includes(profile.app)
    ? kc.value.geminiNativeOnly : kc.value.protocolUnavailable
  if (profile?.unavailableReason === 'models' || !profile?.modelOptions?.length) return kc.value.modelsUnavailable
  if (profile.app === 'omp' && isCcSwitchOmpKeyReference(props.apiKey)) return kc.value.ompKeyLimit
  return ''
}
const fullProviderConfig = computed(() => modelSetupReady.value && activeProfile.value ? buildCcSwitchProviderConfig({
  profile: activeProfile.value, baseUrl: props.baseUrl || window.location.origin, apiKey: props.apiKey, context: importContext.value
}) : null)
const canImportApplication = (profile: CcSwitchApplicationProfile) =>
  props.show && !!props.apiKey && codexModelManifestState.value === 'ready' && !unavailableMessage(profile)
function connectionDeeplink(profile: CcSwitchApplicationProfile) {
  return buildCcSwitchImportDeeplink({
    baseUrl: props.baseUrl || window.location.origin,
    platform: props.platform,
    profile,
    context: importContext.value,
    settings: props.publicSettings?.ccs_import_config,
    providerName: 'Ritel.SI API',
    apiKey: props.apiKey, keyName: props.keyRecord?.name, userId: props.keyRecord?.user_id
  })
}
// System One 只有手动配置，直接展开。
const advancedDefault = () => props.platform === 'typesafe'
const advancedOpen = ref(advancedDefault())
const dshConnectionUrl = computed(() => {
  const root = (props.baseUrl || window.location.origin).replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
  if (props.platform === 'antigravity') return root.endsWith('/antigravity') ? root : `${root}/antigravity`
  return props.platform === 'anthropic' ? root : `${root}/v1`
})
const dshProtocol = computed(() => {
  const format = activeProfile.value?.parameters.apiFormat
  return format === 'anthropic' ? 'Anthropic Messages' : format === 'openai_responses' ? 'OpenAI Responses'
    : format === 'gemini_native' ? 'Gemini Native' : 'OpenAI Chat Completions'
})
const connectionUrls = computed(() => {
  const root = (props.baseUrl || window.location.origin).replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
  const antigravityRoot = root.endsWith('/antigravity') ? root : `${root}/antigravity`
  const client = activeClientTab.value
  const profile = selectedCcsProfiles.value[0]
  if (profile && canImportApplication(profile)) {
    try {
      return [{ url: new URL(connectionDeeplink(profile)).searchParams.get('endpoint') || root, label: '' }]
    } catch { /* Preserve manual setup when an import profile cannot be built. */ }
  }
  if (client === 'dsh') return [{ url: dshConnectionUrl.value, label: '' }]
  if (client === 'opencode') {
    if (props.platform === 'antigravity') return [
      { url: `${antigravityRoot}/v1`, label: 'Claude' },
      { url: `${root.replace(/\/antigravity$/, '')}/v1`, label: 'Gemini' }
    ]
    return [{ url: `${root}/v1`, label: '' }]
  }
  if (client === 'codex' || client === 'grok') return [{ url: `${root}/v1`, label: '' }]
  if (props.platform === 'antigravity') return [{ url: antigravityRoot, label: '' }]
  if (props.platform === 'typesafe') return [{ url: `${root}/v1/systemone`, label: '' }]
  return [{ url: root, label: '' }]
})
function importConnection(profile: CcSwitchApplicationProfile) {
  const record = props.keyRecord
  if (!props.show || !record || !canImportApplication(profile) || !selectedCcsProfiles.value.some(item => item.id === profile.id)) return
  ccsImportFailed.value = false
  try {
    const deeplink = connectionDeeplink(profile)
    window.open(deeplink, '_self')
  } catch {
    ccsImportFailed.value = true
  }
}
watch(() => [props.show, props.keyRecord?.id], () => { ccsImportFailed.value = false; magpieImportFailed.value = false; advancedOpen.value = advancedDefault() })

const copiedIndex = ref<number | null>(null)
const activeTab = ref<string>('unix')
const activeClientTab = ref<string>('claude')
const codexWebSocket = ref(true)
type CodexAuthMode = 'legacy' | 'api-key'
const codexAuthMode = ref<CodexAuthMode>('api-key')
type CodexModelManifestState = 'idle' | 'loading' | 'ready' | 'error'
const codexModelManifestState = ref<CodexModelManifestState>('idle')
const codexModelManifest = ref<CodexModelsManifestResult>()
const codexModelCatalogMode = ref<'remote' | 'file'>('remote')
const codexModelCatalogOversized = computed(() => (codexModelManifest.value?.responseBytes ?? 0) > 1024 * 1024)
const quickConfigSelection = computed<CodexQuickConfigSelection | undefined>(() => {
  if (!props.show || !modelSetupReady.value || !usesCodexPicker.value || !codexModelManifest.value ||
    props.platform !== 'openai' || !selectedModel.value.startsWith('gpt-')) return
  return {
    model: selectedModel.value,
    reasoningEffort: effortOptions.value.includes(requestedEffort.value) ? requestedEffort.value : undefined,
    catalogMode: codexModelCatalogMode.value,
    catalog: codexModelManifest.value,
  }
})
defineExpose({ quickConfigSelection })
const codexModelCatalogUrl = computed(() => buildCodexModelCatalogUrl(props.baseUrl))
const codexLocalCatalogToml = computed(() => codexModelCatalogMode.value === 'file'
  ? `model_catalog_json = "${CODEX_MODEL_CATALOG_CONFIG_PATH}"\n`
  : '')
let codexModelManifestController: AbortController | null = null
let codexModelManifestRequestID = 0

const showCodexModelCatalog = computed(() =>
  props.show && activeClientTab.value === 'codex'
)

const codexModelCatalogPath = computed(() => {
  const isWindows = activeTab.value === 'windows'
  const configDir = isWindows ? '%userprofile%\\.codex' : '~/.codex'
  return joinConfigPath(configDir, 'codex-models.json', isWindows)
})

// Codex expands a leading ~/ on every platform but not %userprofile%, which it
// resolves relative to the config directory, so config.toml always uses ~/.
const CODEX_MODEL_CATALOG_CONFIG_PATH = '~/.codex/codex-models.json'

const codexManifestContext = computed(() => {
  if (!props.show || !props.apiKey || !props.platform || props.platform === 'typesafe') return ''
  return JSON.stringify([props.platform, props.baseUrl, props.apiKey, props.keyRecord?.id])
})

// Reset tabs when platform changes
const defaultClientTab = computed(() => {
  switch (props.platform) {
    case 'openai':
      return 'codex'
    case 'grok':
      return 'grok'
    case 'gemini':
      return 'gemini'
    case 'antigravity':
      return 'claude'
    case 'typesafe':
      return 'systemone'
    default:
      return 'claude'
  }
})

watch(() => props.platform, () => {
  activeTab.value = 'unix'
  activeClientTab.value = defaultClientTab.value
  codexAuthMode.value = 'api-key'
}, { immediate: true })

watch(() => props.show, (show) => {
  if (show) {
    codexAuthMode.value = 'api-key'
  } else {
    resetCodexModelManifest()
  }
})

watch(codexManifestContext, (context, previousContext) => {
  if (context !== previousContext) {
    resetCodexModelManifest()
    selectedModels.value = {}
    codexEfforts.value = {}
    codexModelCatalogMode.value = 'remote'
    if (context) void loadCodexModelManifest()
  }
}, { immediate: true })

onBeforeUnmount(resetCodexModelManifest)

// Reset shell tab when client changes
watch(activeClientTab, () => {
  activeTab.value = 'unix'
  advancedOpen.value = advancedDefault()
  ccsImportFailed.value = false
  magpieImportFailed.value = false
})

// 能给出手动配置的客户端，由平台决定。
const clientTabs = computed((): string[] => {
  switch (props.platform) {
    case null: return []
    case 'openai': return props.allowMessagesDispatch ? ['codex', 'claude', 'opencode'] : ['codex', 'opencode']
    case 'gemini': return ['gemini', 'codex', 'opencode']
    case 'antigravity': return ['claude', 'gemini', 'codex', 'opencode']
    case 'grok': return ['grok', 'claude', 'codex', 'opencode']
    case 'typesafe': return ['systemone']
    default: return ['claude', 'codex', 'opencode']
  }
})

// The hub requests a tab, but the existing platform capability list remains authoritative.
watch([() => props.initialClient, () => props.show, clientTabs], () => {
  if (props.show && props.initialClient && clientTabs.value.includes(props.initialClient)) {
    activeClientTab.value = props.initialClient
  }
}, { immediate: true })

const shellTabs = [
  { value: 'unix', label: 'macOS / Linux' },
  { value: 'cmd', label: 'Windows CMD' },
  { value: 'powershell', label: 'PowerShell' }
]

const openaiTabs = [
  { value: 'unix', label: 'macOS / Linux' },
  { value: 'windows', label: 'Windows' }
]

const applicationTabs = computed(() => props.platform === 'typesafe' ? [] : [
  { id: 'codex', label: 'Codex / ChatGPT' },
  { id: 'claude', label: t('keys.useKeyModal.cliTabs.claudeCode') },
  { id: 'claude-desktop', label: 'Claude Desktop' },
  { id: 'opencode', label: t('keys.useKeyModal.cliTabs.opencode') },
  { id: 'openclaw', label: 'OpenClaw' },
  { id: 'gemini', label: t('keys.useKeyModal.cliTabs.geminiCli') },
  { id: 'agy', label: 'Antigravity' },
  { id: 'grok', label: 'Grok Build' },
  { id: 'hermes', label: 'Hermes' },
  { id: 'pi', label: 'Pi' },
  { id: 'mcode', label: 'MiniMax Code' },
  { id: 'kimi', label: 'Kimi Code' },
  { id: 'dsh', label: 'DeepSeek Harness' },
  { id: 'omp', label: 'Oh My Pi' }
])
const hasManualConfiguration = computed(() => clientTabs.value.includes(activeClientTab.value))
function onApplicationTabKeydown(event: KeyboardEvent, current: string) {
  const tabs = applicationTabs.value
  const index = tabs.findIndex(tab => tab.id === current)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
    : event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : -1
  if (next < 0) return
  event.preventDefault()
  activeClientTab.value = tabs[next].id
  document.getElementById(`connection-tab-${tabs[next].id}`)?.focus()
}

const transportOptions = computed(() => [
  { value: true, label: t('keys.useKeyModal.cliTabs.codexCliWs') },
  { value: false, label: 'HTTPS' }
])
const authOptions = computed(() => [
  { value: 'legacy' as const, label: t('keys.useKeyModal.openai.authModeLegacy') },
  { value: 'api-key' as const, label: t('keys.useKeyModal.openai.authModeApiKey') }
])
const showShellTabs = computed(() => activeClientTab.value !== 'opencode')

const showCodexAuthMode = computed(() =>
  props.platform === 'openai' &&
  activeClientTab.value === 'codex'
)

const currentTabs = computed(() => {
  if (!showShellTabs.value) return []
  if (activeClientTab.value === 'codex' || activeClientTab.value === 'grok') {
    return openaiTabs
  }
  return shellTabs
})

const platformNote = computed(() => {
  const windows = activeTab.value === 'windows'
  const note = (key: string) => t(`keys.useKeyModal.${key}`)
  if (props.platform === 'typesafe') return note('typesafe.note')
  if (activeClientTab.value === 'codex') {
    if (props.platform === 'openai') return note(windows ? 'openai.noteWindows' : 'openai.note')
    if (props.platform === 'grok') return note(windows ? 'grok.codexNoteWindows' : 'grok.codexNote')
    return note('routedCodex.note')
  }
  if (activeClientTab.value === 'grok') return note(windows ? 'grok.noteWindows' : 'grok.note')
  return note('note')
})

const showPlatformNote = computed(() => activeClientTab.value !== 'opencode')

function resetCodexModelManifest() {
  codexModelManifestController?.abort()
  codexModelManifestController = null
  codexModelManifestRequestID += 1
  codexModelManifestState.value = 'idle'
  codexModelManifest.value = undefined
  availableModels.value = []
}

function retryModelManifest() {
  // The retry button is removed during loading. Tab should continue into the model picker.
  document.getElementById(`connection-tab-${activeApplication.value}`)?.focus()
  void loadCodexModelManifest()
}

async function loadCodexModelManifest() {
  if (!codexManifestContext.value) return

  const requestContext = codexManifestContext.value
  codexModelManifestController?.abort()
  const controller = new AbortController()
  const requestID = ++codexModelManifestRequestID
  codexModelManifestController = controller
  codexModelManifestState.value = 'loading'

  try {
    const result = await fetchCodexModelsManifest(props.baseUrl, props.apiKey, controller.signal)
    if (requestID !== codexModelManifestRequestID || requestContext !== codexManifestContext.value) return
    const models = parseCcSwitchModels(result.content)
    availableModels.value = models
    codexModelManifest.value = result
    if (codexModelCatalogOversized.value) codexModelCatalogMode.value = 'file'
    codexModelManifestState.value = 'ready'
  } catch (error) {
    const errorName = error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : ''
    if (requestID !== codexModelManifestRequestID || requestContext !== codexManifestContext.value || errorName === 'AbortError') return
    codexModelManifestState.value = 'error'
  } finally {
    if (requestID === codexModelManifestRequestID) {
      codexModelManifestController = null
    }
  }
}

function downloadCodexModelManifest() {
  if (!codexModelManifest.value) return
  saveAs(
    new Blob([codexModelManifest.value.content], { type: 'application/json;charset=utf-8' }),
    'codex-models.json'
  )
}

// Generate file configs based on platform and active tab
const currentFiles = computed((): FileConfig[] => {
  if (props.platform !== 'typesafe' && !modelSetupReady.value) return []
  const root = (props.baseUrl || window.location.origin).replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
  const endpoint = connectionUrls.value[0]?.url || root
  const apiKey = props.apiKey
  if (props.platform === 'typesafe') return [generateSystemOneCurl(root, apiKey)]
  if (activeApplication.value === 'opencode') return [generateOpenCodeConfig(), ritelEnvironmentFile(apiKey)]
  if (activeApplication.value === 'codex') return generateCodexFiles(endpoint, apiKey)
  if (activeApplication.value === 'claude') return generateAnthropicFiles(endpoint, apiKey)
  if (activeApplication.value === 'gemini') return [generateGeminiCliContent(endpoint, apiKey)]
  if (activeApplication.value === 'grok') return generateGrokFiles(endpoint, apiKey)
  return []
})

function generateSystemOneCurl(baseUrl: string, apiKey: string): FileConfig {
  const endpoint = `${baseUrl}/v1/systemone`
  const payload = `{
  "model": "jev-latest",
  "state": "Text to evaluate",
  "questions": {
    "safety": {
      "type": "noul",
      "instructions": "Evaluate whether the text is unsafe"
    }
  }
}`
  if (activeTab.value === 'powershell') {
    return {
      path: 'PowerShell',
      content: `$headers = @{ Authorization = "Bearer ${apiKey}" }
$body = @'
${payload}
'@
Invoke-RestMethod -Method Post -Uri "${endpoint}" -Headers $headers -ContentType "application/json" -Body $body`
    }
  }
  if (activeTab.value === 'cmd') {
    return {
      path: 'Command Prompt',
      content: `curl -X POST "${endpoint}" ^
  -H "Authorization: Bearer ${apiKey}" ^
  -H "Content-Type: application/json" ^
  --data "{\"model\":\"jev-latest\",\"state\":\"Text to evaluate\",\"questions\":{\"safety\":{\"type\":\"noul\",\"instructions\":\"Evaluate whether the text is unsafe\"}}}"`
    }
  }
  return {
    path: 'Terminal',
    content: `curl -X POST "${endpoint}" \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  --data '${payload}'`
  }
}

function generateAnthropicFiles(baseUrl: string, apiKey: string): FileConfig[] {
  const environment: Record<string, string> = {
    ANTHROPIC_BASE_URL: baseUrl,
    ANTHROPIC_AUTH_TOKEN: apiKey,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
  }
  if (!nativeClaude.value) {
    const mark = (model: string) => (ccSwitchContextWindow(model, importContext.value) ?? 0) >= 1000000 ? `${model}[1M]` : model
    environment.ANTHROPIC_MODEL = mark(selectedModel.value)
    for (const [role, model] of Object.entries(roleModels.value ?? {})) {
      environment[`ANTHROPIC_DEFAULT_${role.toUpperCase()}_MODEL`] = mark(model)
    }
  }
  if (activeProfile.value?.reasoningEffort) {
    environment.CLAUDE_CODE_EFFORT_LEVEL = activeProfile.value.reasoningEffort
  }
  const shell = activeTab.value
  const content = Object.entries(environment).map(([name, value]) => {
    const literal = name === 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC' ? value : `"${value}"`
    if (shell === 'powershell') return `$env:${name}=${literal}`
    if (shell === 'cmd') return `set ${name}=${value}`
    return `export ${name}=${literal}`
  }).join('\n')
  return [
    { path: shell === 'powershell' ? 'PowerShell' : shell === 'cmd' ? 'Command Prompt' : 'Terminal', content },
    {
      path: shell === 'unix' ? '~/.claude/settings.json' : '%USERPROFILE%\\.claude\\settings.json',
      content: JSON.stringify({ $schema: 'https://json.schemastore.org/claude-code-settings.json', env: environment }, null, 2),
      hint: t('keys.useKeyModal.claudeSettingsHint')
    }
  ]
}

function generateGeminiCliContent(baseUrl: string, apiKey: string): FileConfig {
  const environment = [['GOOGLE_GEMINI_BASE_URL', baseUrl], ['GEMINI_API_KEY', apiKey], ['GEMINI_MODEL', selectedModel.value]]
  const note = `  # ${t('keys.useKeyModal.gemini.modelComment')}`
  if (activeTab.value === 'cmd') return { path: 'Command Prompt', content: environment.map(([name, value]) => `set ${name}=${value}`).join('\n') }
  const powershell = activeTab.value === 'powershell'
  return {
    path: powershell ? 'PowerShell' : 'Terminal',
    content: environment.map(([name, value]) => powershell ? `$env:${name}="${value}"` : `export ${name}="${value}"`).join('\n') + note
  }
}

function generateCodexFiles(baseUrl: string, apiKey: string): FileConfig[] {
  const isWindows = activeTab.value === 'windows'
  const configDir = isWindows ? '%userprofile%\\.codex' : '~/.codex'
  const model = selectedModel.value
  const useApiKey = props.platform !== 'openai' || codexAuthMode.value === 'api-key'
  const websocket = props.platform === 'openai' && codexWebSocket.value
  let config = buildCodexImportConfig({
    apiKey, endpoint: baseUrl, model,
    contextWindow: activeProfile.value?.contextWindow,
    reasoningEffort: activeProfile.value?.reasoningEffort ?? null,
    modelCatalogUrl: codexModelCatalogMode.value === 'remote' ? buildCodexModelCatalogUrl(baseUrl) : undefined
  }).config
  config = config.replace('\n[model_providers.custom]', `\nreview_model = "${escapeTomlBasicString(model)}"\n${codexLocalCatalogToml.value}\n[sandbox_workspace_write]\nnetwork_access = true\n\n[model_providers.custom]`)
  const auth = useApiKey ? generateCodexProviderAuthConfig() : 'requires_openai_auth = true'
  config = config.replace('requires_openai_auth = true', `supports_websockets = ${websocket}\n${auth}`)
  if (props.platform === 'openai') {
    if (!config.includes('[features]')) config += '\n[features]\n'
    config += 'goals = true\n'
  }
  const files: FileConfig[] = [{
    path: joinConfigPath(configDir, 'config.toml', isWindows), content: config,
    hint: t('keys.useKeyModal.openai.configTomlHint')
  }]
  if (useApiKey) files.unshift(ritelEnvironmentFile(apiKey))
  else files.push({ path: joinConfigPath(configDir, 'auth.json', isWindows), content: JSON.stringify({ OPENAI_API_KEY: apiKey }, null, 2) })
  return files
}

function generateCodexProviderAuthConfig(): string {
  return `requires_openai_auth = false
env_key = "RITEL_API_KEY"${props.platform === 'openai' ? '\nhttp_headers = { "x-openai-actor-authorization" = "local-image-extension" }' : ''}`
}

function ritelEnvironmentFile(apiKey: string): FileConfig {
  return { path: activeTab.value === 'windows' ? 'PowerShell' : 'Terminal', content: activeTab.value === 'windows' ? `$env:RITEL_API_KEY="${apiKey}"` : `export RITEL_API_KEY="${apiKey}"` }
}

function joinConfigPath(dir: string, file: string, windows: boolean): string {
  if (!windows) return `${dir}/${file}`
  return `${dir}\\${file}`
}

function generateGrokFiles(baseUrl: string, apiKey: string): FileConfig[] {
  const isWindows = activeTab.value === 'windows'
  const configDir = isWindows ? '%userprofile%\\.grok' : '~/.grok'
  // Grok Build's custom-model contract names the three native API backends.
  const format = activeProfile.value?.parameters.apiFormat
  const backend = format === 'openai_chat' ? 'chat_completions' : format === 'anthropic' ? 'messages' : 'responses'
  const effort = activeProfile.value?.reasoningEffort
  const modelBlocks = modelOptions.value.map(model => {
    const window = ccSwitchContextWindow(model, importContext.value)
    return `[model."${escapeTomlBasicString(model)}"]
model = "${escapeTomlBasicString(model)}"
name = "${escapeTomlBasicString(model)}"
env_key = "XAI_API_KEY"
api_backend = "${backend}"${window ? `\ncontext_window = ${window}` : ''}`
  }).join('\n\n')
  return [
    {
      path: isWindows ? 'PowerShell' : 'Terminal',
      content: isWindows ? `$env:GROK_MODELS_BASE_URL="${baseUrl}"\n$env:XAI_API_KEY="${apiKey}"` : `export GROK_MODELS_BASE_URL="${baseUrl}"\nexport XAI_API_KEY="${apiKey}"`
    },
    {
      path: joinConfigPath(configDir, 'config.toml', isWindows),
      content: `[endpoints]
models_base_url = "${baseUrl}"
models_list_url = "${baseUrl.replace(/\/+$/, '')}/models"
xai_api_base_url = "${baseUrl}"
cli_chat_proxy_base_url = "${baseUrl}"

[auth]
preferred_method = "api_key"

${modelBlocks}

[models]
default = "${escapeTomlBasicString(selectedModel.value)}"${effort ? `\ndefault_reasoning_effort = "${effort}"` : ''}`,
      hint: t('keys.useKeyModal.grok.configTomlHint')
    }
  ]
}

function generateOpenCodeConfig(): FileConfig {
  // The editor helper owns the same filtered catalog and capabilities as the import.
  const provider = JSON.parse(fullProviderConfig.value!.content)
  provider.name = 'Ritel.SI API'
  provider.options.apiKey = '{env:RITEL_API_KEY}'
  return {
    path: 'opencode.json',
    content: JSON.stringify({
      $schema: 'https://opencode.ai/config.json',
      model: `ritel/${selectedModel.value}`,
      provider: { ritel: provider }
    }, null, 2),
    hint: t('keys.useKeyModal.opencode.hint')
  }
}

let copyRequest = 0
let copyTimer: ReturnType<typeof setTimeout> | undefined
function clearCopyFeedback() {
  copyRequest++
  clearTimeout(copyTimer)
  copiedIndex.value = null
}
watch([currentFiles, () => props.show], clearCopyFeedback)
onBeforeUnmount(clearCopyFeedback)
const copyContent = async (content: string, index: number) => {
  clearCopyFeedback()
  const request = copyRequest
  const success = await clipboardCopy(content, t('keys.copied'))
  if (success && request === copyRequest) {
    copiedIndex.value = index
    copyTimer = setTimeout(() => {
      copiedIndex.value = null
    }, 2000)
  }
}
</script>

<style scoped>
.connection { display: grid; min-width: 0; gap: 20px; }
.connection-row { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr) auto; align-items: center; gap: 16px; min-height: 60px; padding: 8px 12px 8px 20px; }
.connection-row dt { color: var(--ritel-muted); font-size: .9375rem; }
.connection-row code { overflow-wrap: anywhere; font-family: var(--ritel-mono); font-size: .9375rem; }
.connection-warning { padding: 20px 24px; border-radius: 26px; }
.connection-apps { display: flex; flex-wrap: wrap; gap: 6px; }
.connection-apps .chip { padding-inline: 12px 16px; }
.connection-models { display: grid; gap: 22px; padding: 24px 28px 26px; }
.connection-note { color: var(--ritel-muted); font-size: .9375rem; font-weight: 400; }
.connection-roles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 4px; overflow: hidden; border-radius: 20px; }
.connection-roles div { padding: 12px 16px; border-radius: 8px; background: var(--ritel-surface-3); }
.connection-roles dt { color: var(--ritel-muted); font-size: .875rem; }
.connection-roles dd { overflow-wrap: anywhere; font-weight: 600; font-size: .9375rem; }
.connection-disclosure { border-radius: 26px; background: var(--ritel-surface-1); }
.connection-disclosure summary { min-height: 60px; padding-block: 8px; padding-inline-start: 24px; border-radius: inherit; font-weight: 600; }
.connection-disclosure-body { display: grid; min-width: 0; gap: 22px; padding: 6px 24px 24px; }
.connection-notes { display: grid; gap: 8px; padding-left: 20px; }
.connection-notes:not(.list-decimal) { list-style: disc; }
.connection-options { display: flex; flex-wrap: wrap; gap: 18px 32px; }
.connection-options > div { min-width: 0; max-width: 100%; }
.connection-file { display: grid; min-width: 0; gap: 10px; }
.connection-path { overflow-wrap: anywhere; font-family: var(--ritel-mono); font-size: .9375rem; font-weight: 600; }

@media (max-width: 767px) {
  .connection-row { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding-block: 12px; }
  .connection-row dt { grid-column: 1; }
  .connection-row dd { grid-column: 1; }
  .connection-row button { grid-area: 1 / 2 / span 2; }
  .connection-apps { flex-wrap: nowrap; overflow-x: auto; margin-inline: -22px; padding-inline: 22px; scrollbar-width: none; }
  .connection-models { padding: 20px 18px 22px; border-radius: 28px; }
  .connection-disclosure summary { padding-inline-start: 18px; }
  .connection-disclosure-body { padding-inline: 18px; }
}
</style>
