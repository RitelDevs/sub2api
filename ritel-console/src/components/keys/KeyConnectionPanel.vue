<template>
  <div class="connection">
    <div v-if="!platform" class="connection-warning card-tone-orange">
      <AppHeading as="h3" variant="subsection">{{ t('keys.useKeyModal.noGroupTitle') }}</AppHeading>
      <p>{{ t('keys.useKeyModal.noGroupDescription') }}</p>
    </div>

    <template v-else>
      <p v-if="applicationTabs.length === 1" class="flex items-center gap-2 font-semibold"><CcsAppIcon :app="activeApplication" />{{ activeLabel }}</p>
      <details v-else-if="applicationTabs.length" class="connection-disclosure app-picker" :open="choosing" @toggle="choosing = ($event.currentTarget as HTMLDetailsElement).open">
        <summary ref="appSummary" tabindex="0">
          <template v-if="choosing">{{ kc.chooseClient }}</template>
          <template v-else>
            <CcsAppIcon :app="activeApplication" />{{ activeLabel }}
            <span class="ml-auto text-sm text-ink-muted">{{ kc.switchApp }}</span>
          </template>
        </summary>
        <nav class="connection-apps" role="tablist" :aria-label="kc.application">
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
            @click="chooseApplication(tab.id)"
          >
            <CcsAppIcon :app="tab.id" />{{ tab.label }}
          </button>
        </nav>
      </details>

      <section v-show="!choosing" id="connection-application-panel" class="connection" :role="applicationTabs.length > 1 ? 'tabpanel' : undefined" :aria-label="activeLabel" :data-application="activeApplication">
        <template v-if="platform !== 'typesafe'">
          <div v-if="modelMismatch && requestedModel" class="grid justify-items-start gap-3" data-testid="model-hint-unavailable">
            <p role="alert">{{ kc.unsupportedModel(requestedModel) }}</p>
            <button v-if="profileReady" type="button" class="btn btn-primary" data-testid="use-default-model" @click="acceptDefault = true">
              {{ nativeClaude ? kc.clientDefault : kc.useModel(selectedModel) }}
            </button>
          </div>
          <p v-else-if="verifiedModel && (nativeClaude || activeApplication === 'claude-desktop') && !selectedModels[activeApplication]" role="status" data-testid="model-hint-native">
            {{ kc.selectInApp(verifiedModel, activeLabel) }}
          </p>
          <div v-if="unavailableMessage()" class="flex flex-wrap items-center gap-3">
            <LoadingSpinner v-if="['idle', 'loading'].includes(codexModelManifestState)" size="sm" />
            <p :role="codexModelManifestState === 'error' ? 'alert' : 'status'" class="min-w-0 flex-1" data-testid="model-selection-status">{{ unavailableMessage() }}</p>
            <button v-if="codexModelManifestState === 'error'" type="button" class="btn btn-secondary btn-sm" data-testid="models-retry" @click="retryModelManifest">{{ kc.modelsRetry }}</button>
          </div>
        </template>
        <SegmentedControl v-if="modes.length > 1 && !modelMismatch" v-model="mode" :options="modes" :label="kc.importOptions" class="setup-modes" test-id-prefix="setup-mode">
          <template #default="{ option }">
            <Icon v-if="option.value === 'manual'" name="terminal" size="sm" aria-hidden="true" />
            <SetupToolIcon v-else :tool="option.value" />
            <span>{{ option.label }}</span>
            <span v-if="option.value === 'magpie'" class="recommend badge">{{ kc.recommended }}</span>
          </template>
        </SegmentedControl>
        <div v-if="!modelMismatch && (selectedCcsProfiles.length || showMagpieImport)" v-show="mode !== 'manual'" class="connection" data-testid="selected-application-import">
          <ToolSetupSteps v-if="showMagpieImport" :desktop-link="mode === 'magpie' ? desktopLink : undefined" v-show="mode === 'magpie'" tool="magpie" :attempted="attempt?.tool === 'magpie' && !attempt.failed" :app="activeApplication" :model="setupSelection?.model">
            <button type="button" class="btn btn-secondary" :disabled="!canImportMagpie" data-testid="magpie-copy-key" @click="copyForMagpie(apiKey)">
              <Icon :name="copied ? 'check' : 'clipboard'" size="sm" aria-hidden="true" />{{ copied ? t('keys.useKeyModal.copied') : kc.copySecret }}
            </button>
            <button type="button" class="btn btn-primary magpie-import" :aria-label="magpieAction" :disabled="!canImportMagpie" data-testid="connection-magpie" @click="importMagpie">
              <span class="long-label">{{ magpieAction }}</span><span class="short-label">{{ attempt?.tool === 'magpie' ? kc.retryImport : kc.importShort }}</span><Icon name="externalLink" size="sm" aria-hidden="true" />
            </button>
            <template #error><p v-if="attempt?.tool === 'magpie' && attempt.failed" role="alert" class="input-error-text" data-testid="magpie-import-error">{{ kc.magpieImportError }}</p></template>
          </ToolSetupSteps>
          <ToolSetupSteps v-if="selectedCcsProfiles.length" :desktop-link="mode === 'ccswitch' ? desktopLink : undefined" v-show="mode === 'ccswitch'" tool="ccswitch" :attempted="attempt?.tool === 'ccswitch' && !attempt.failed" :app="activeApplication">
            <button v-for="(profile, index) in selectedCcsProfiles" :key="profile.id" type="button" class="btn" :class="index ? 'btn-tonal' : 'btn-primary'" :disabled="!canImportApplication(profile)" :title="unavailableMessage(profile) || undefined" :data-testid="`connection-ccs-${profile.id}`" @click="importConnection(profile)">
              {{ attempt?.tool === 'ccswitch' && attempt.target === profile.id ? kc.retryImport : kc.oneClickImport }}<template v-if="selectedCcsProfiles.length > 1"> · {{ profile.label }}</template><Icon name="externalLink" size="sm" aria-hidden="true" />
            </button>
            <template #error><p v-if="attempt?.tool === 'ccswitch' && attempt.failed" role="alert" class="input-error-text">{{ t('keys.ccSwitchNotInstalled') }}</p></template>
          </ToolSetupSteps>
        </div>
        <div v-if="currentFiles.length || (activeClientTab === 'dsh' && modelSetupReady)" v-show="mode === 'manual'" class="connection">
          <DesktopSetupLink v-if="mode === 'manual' && desktopLink" :key="desktopLink" :link="desktopLink" secondary />
          <template v-if="currentFiles.length">
            <SegmentedControl v-model="activeTab" :options="currentTabs" :label="kc.operatingSystem" class="shell-tabs justify-self-start" />
            <div v-if="showCodexModelCatalog && codexModelCatalogMode === 'file'" class="flex flex-wrap items-center gap-2">
              <p class="min-w-0 flex-1 basis-48">{{ kc.localCatalog(codexModelCatalogPath) }}</p>
              <button type="button" class="btn btn-secondary btn-sm" @click="downloadCodexModelManifest">{{ t('keys.useKeyModal.codexModelCatalog.download') }}</button>
            </div>
            <KeySetupSteps :key="`${activeApplication}-${activeTab}-${codexAuthMode}-${mode}`" :application="activeApplication" :files="currentFiles" />
            <p v-if="platform === 'typesafe'" class="connection-note">{{ platformNote }}</p>
          </template>
          <HarnessSetup v-if="activeClientTab === 'dsh' && modelSetupReady" :endpoint="dshConnectionUrl" :protocol="dshProtocol" @copy-key="clipboardCopy(apiKey)" />
        </div>

        <SetupRequestCheck v-if="keyRecord?.id && modelSetupReady" :key-id="keyRecord.id" />
        <details v-if="modelSetupReady" class="connection-disclosure" :key="`options-${activeApplication}-${mode}`" data-testid="advanced-configuration">
          <summary tabindex="0">{{ kc.advanced }}<span v-if="!nativeClaude && mode !== 'magpie'" class="ml-auto min-w-0 text-sm text-ink-muted [overflow-wrap:anywhere]">{{ selectedModel }}</span></summary>
          <div class="connection-disclosure-body" data-testid="application-model-selection">
            <p v-if="showMagpieImport" v-show="mode === 'magpie'" class="connection-note" data-testid="magpie-import-guide">{{ kc.magpieImportScope }}</p>
            <p v-if="nativeClaude" v-show="mode !== 'magpie'" data-testid="native-claude-model">{{ kc.nativeClaudeModel }}</p>
            <KeyModelPicker v-else v-model="selectedModel" :options="modelOptions" :label="kc.defaultModel" />
            <KeyEffortControl v-show="mode !== 'magpie'" v-if="effortOptions.length" v-model="requestedEffort" :options="effortOptions" :label="kc.reasoningEffort" />
            <div v-show="mode !== 'magpie'" v-if="effortOptions.includes('persistent')" class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" class="chip" :aria-pressed="persistentActive" data-testid="codex-persistent" @click="requestedEffort = persistentActive ? '' : 'persistent'">
                <span aria-hidden="true" class="text-xl leading-none">∞</span>Persistent
              </button>
              <p class="connection-note min-w-0 flex-1 basis-48">{{ persistentActive ? kc.persistentActive : kc.persistentHint }}</p>
            </div>
            <p v-show="mode !== 'magpie'" v-else-if="persistentNotice" class="connection-note" data-testid="codex-persistent-notice">
              {{ persistentNotice }}
              <button v-if="!persistentRestricted" type="button" class="theme-action-link" data-testid="refresh-models" @click="retryModelManifest">{{ kc.refreshModels }}</button>
            </p>
            <ul v-show="mode !== 'magpie'" v-if="!nativeClaude" class="flex flex-wrap gap-1.5" data-testid="model-catalog-capabilities">
              <li v-for="capability in capabilities" :key="capability" class="badge badge-gray">{{ capability }}</li>
            </ul>
            <dl v-show="mode !== 'magpie'" v-if="roleModels || nativeClaude" class="connection-roles" data-testid="model-role-table">
              <div v-for="(model, role) in roleModels" :key="role"><dt class="capitalize">{{ role }}</dt><dd>{{ model }}</dd></div>
              <div v-if="activeApplication === 'claude'"><dt>Subagent</dt><dd>{{ kc.subagentInherit }}</dd></div>
            </dl>
            <div v-if="showCodexAuthMode" v-show="mode !== 'magpie'" class="connection-options">
              <div data-testid="codex-transport">
                <span class="input-label">{{ kc.connectionMethod }}</span>
                <SegmentedControl v-model="codexWebSocket" :options="transportOptions" :label="kc.connectionMethod" />
              </div>
              <div>
                <span class="input-label">{{ t('keys.useKeyModal.openai.authModeTitle') }}</span>
                <SegmentedControl v-model="codexAuthMode" :options="authOptions" :label="t('keys.useKeyModal.openai.authModeTitle')">
                  <template #default="{ option }"><span :data-testid="`codex-auth-mode-${option.value}`">{{ option.label }}</span></template>
                </SegmentedControl>
              </div>
            </div>
            <p v-show="mode !== 'magpie'" v-if="showCodexAuthMode && codexAuthMode === 'api-key'" class="connection-note" data-testid="codex-api-key-restart-notice">{{ t('keys.useKeyModal.openai.authModeApiKeyRestartNotice') }}</p>
            <p v-if="hasManualConfiguration && showPlatformNote" v-show="mode === 'manual'" class="connection-note">{{ platformNote }}</p>
            <section v-if="showCodexModelCatalog" v-show="mode !== 'magpie'" class="connection-file" data-testid="codex-model-catalog">
              <AppHeading as="h3" variant="subsection">{{ t('keys.useKeyModal.codexModelCatalog.title') }}</AppHeading>
              <div class="flex flex-wrap items-center gap-2">
                <select v-model="codexModelCatalogMode" data-testid="codex-model-catalog-mode" :aria-label="t('keys.useKeyModal.codexModelCatalog.mode')" class="input min-w-0 flex-1 basis-64">
                  <option value="remote" :disabled="codexModelCatalogOversized">{{ t('keys.useKeyModal.codexModelCatalog.remote') }}</option>
                  <option value="file">{{ t('keys.useKeyModal.codexModelCatalog.local') }}</option>
                </select>
                <button type="button" class="btn btn-secondary" @click="downloadCodexModelManifest">
                  <Icon name="download" size="sm" />{{ t('keys.useKeyModal.codexModelCatalog.download') }}
                </button>
              </div>
              <p class="connection-note"><code class="break-all">{{ codexModelCatalogMode === 'remote' ? codexModelCatalogUrl : codexModelCatalogPath }}</code></p>
              <p v-if="codexModelCatalogMode === 'file'" class="connection-note">{{ t(codexModelCatalogOversized ? 'keys.useKeyModal.codexModelCatalog.oversized' : 'keys.useKeyModal.codexModelCatalog.description') }}</p>
              <p class="connection-note">{{ t('keys.useKeyModal.codexModelCatalog.modelsCount', { count: codexModelManifest?.modelCount }) }}</p>
            </section>
            <details v-if="selectedCcsProfiles.length" v-show="mode === 'ccswitch'" class="ccs-options" data-testid="import-notes">
              <summary>{{ kc.importNotes }}</summary>
              <div class="setting-facts">
                <p v-for="note in importNotes" :key="note.text" :data-testid="note.id"><Icon name="infoCircle" size="sm" aria-hidden="true" />{{ note.text }}</p>
                <a v-if="activeApplication === 'claude-desktop'" href="https://github.com/farion1231/cc-switch/blob/main/docs/user-manual/zh/2-providers/2.6-claude-desktop.md" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ kc.officialGuide }}</a>
              </div>
            </details>
            <div v-if="fullProviderConfig && selectedCcsProfiles.length" v-show="mode === 'ccswitch'" class="connection-file">
              <button type="button" class="btn btn-secondary justify-self-start" data-testid="copy-full-provider-config" @click="clipboardCopy(fullProviderConfig.content)">
                <Icon name="clipboard" size="sm" />{{ kc.copyFullProviderConfig }} · {{ fullProviderConfig.formatLabel }}
              </button>
              <p class="connection-note" data-testid="full-provider-config">{{ kc.fullProviderConfigScope }}<template v-if="fullProviderConfig.requiresProviderId"> {{ kc.providerIdPlaceholder }}</template></p>
            </div>
          </div>
        </details>
      </section>
    </template>
    <details v-if="keyRecord" v-show="!choosing" :key="`key-${activeApplication}-${mode}`" class="connection-disclosure" :open="!platform">
      <summary tabindex="0">{{ kc.credentials }}</summary>
      <dl class="segmented" data-testid="key-connection-summary">
        <div v-for="endpoint in connectionUrls" :key="endpoint.url" class="connection-row">
          <dt>{{ kc.configUrl }}<template v-if="endpoint.label"> · {{ endpoint.label }}</template></dt>
          <dd><code data-testid="connection-url">{{ endpoint.url }}</code></dd>
          <button type="button" class="btn btn-secondary btn-sm" data-testid="copy-connection-url" :aria-label="`${kc.copyUrl} ${kc.configUrl}`" @click="clipboardCopy(endpoint.url)">{{ kc.copyUrl }}</button>
        </div>
        <div class="connection-row">
          <dt>API Key</dt>
          <dd><code data-testid="connection-key">{{ maskApiKey(apiKey) }}</code></dd>
          <button type="button" class="btn btn-secondary btn-sm" data-testid="copy-connection-key" :aria-label="`${kc.copyKey} API Key`" @click="clipboardCopy(apiKey)">{{ kc.copyKey }}</button>
        </div>
      </dl>
    </details>
  </div>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { ref, computed, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useKeyConnectionCopy } from './keyConnectionCopy'
import { setupModelContext, useSetupCatalog } from './useSetupCatalog'
import { useToolImport } from './useToolImport'
import KeyEffortControl from './KeyEffortControl.vue'
import KeyModelPicker from './KeyModelPicker.vue'
import CcsAppIcon from './CcsAppIcon.vue'
import { saveAs } from 'file-saver'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { buildCodexModelCatalogUrl } from '@/api/codex'
import { escapeTomlBasicString } from '@/utils/codexQuickConfig'
import { APPLICATION_IDS, APPLICATIONS, manualClients, readModelHint, supportsConnectClient, type SetupMode } from '@/data/connectHub'
import { maskApiKey } from '@/utils/maskApiKey'
import SetupRequestCheck from './SetupRequestCheck.vue'
import KeySetupSteps from './KeySetupSteps.vue'
import SetupToolIcon from './SetupToolIcon.vue'
import ToolSetupSteps from './ToolSetupSteps.vue'
import DesktopSetupLink from './DesktopSetupLink.vue'
import HarnessSetup from './HarnessSetup.vue'
import { setupQuery } from '@/features/user-keys/setupNavigation'
import { needsDesktopLink, setupTools } from '@/data/setupTools'
import type { CodexQuickConfigSelection, FileConfig, KeyConnectionProps } from './keyConnection'
import { buildCcSwitchImportDeeplink, getCcSwitchApplicationProfiles, isCcSwitchOmpKeyReference, type CcSwitchApplicationProfile } from '@/utils/ccswitchImport'
import { buildCcSwitchProviderConfig } from '@/utils/ccsProviderConfig'
import { buildCodexImportConfig } from '@/utils/codexImportConfig'
import { buildMagpieImportUrl } from '@/utils/magpieImport'
import { CODEX_PERSISTENT_MODEL, ccSwitchContextWindow, ccSwitchEffortOptions, type CcSwitchImportContext } from '@/utils/ccsModelSelection'

const props = defineProps<KeyConnectionProps>()

const { t } = useI18n()
const kc = useKeyConnectionCopy()
const { copyToClipboard: clipboardCopy } = useClipboard()
const { copyToClipboard: copyForMagpie, copied } = useClipboard()

const { selection: codexManifestContext, state: codexModelManifestState, models: availableModels, manifest: codexModelManifest, reload } = useSetupCatalog(() => {
  if (!props.show || !props.apiKey || !props.platform || props.platform === 'typesafe') return
  return { baseUrl: props.baseUrl, apiKey: props.apiKey, platform: props.platform, id: props.keyRecord?.id }
})
const showMagpieImport = computed(() => !!props.keyRecord && !!props.platform && props.platform !== 'typesafe' && !props.keyRecord.group?.claude_code_only)
const canImportMagpie = computed(() => props.show && showMagpieImport.value && !!props.apiKey && modelSetupReady.value)
function importMagpie() {
  if (!canImportMagpie.value || !props.keyRecord || !props.platform) return
  const record = props.keyRecord
  const platform = props.platform
  launch('magpie', profileApp.value, () => buildMagpieImportUrl({
    baseUrl: props.baseUrl || window.location.origin, apiKey: props.apiKey,
    dashboardOrigin: window.location.origin, keyId: record.id, keyName: record.name,
    platform, app: profileApp.value, context: importContext.value
  }))
}
const codexEfforts = ref<Record<string, string>>({})
const selectedModels = ref<Record<string, string>>({})
const activeApplication = computed(() => activeClientTab.value)
const profileApp = computed(() => activeApplication.value === 'grok' ? 'grokbuild' : activeApplication.value as CcSwitchApplicationProfile['app'])
const requestedModel = computed(() => readModelHint(props.initialModel))
const acceptDefault = ref(false)
// Only pass a catalog entry into configuration. A matching slug alone doesn't
// guarantee that the application supports its protocol or can select it.
const verifiedModel = computed(() => {
  if (!requestedModel.value || !props.platform || codexModelManifestState.value !== 'ready') return
  const entry = availableModels.value.find(model => model.id === requestedModel.value)
  if (!entry) return
  const settings = props.publicSettings?.ccs_import_config
  const profile = getCcSwitchApplicationProfiles(props.platform, settings?.profiles?.length ? settings : undefined, {
    models: availableModels.value, selectedModel: entry.id,
  }).find(item => item.app === profileApp.value)
  if (!profile?.modelOptions?.includes(entry.id) || profile.unavailableReason) return
  return profile.nativeClaude || profile.parameters.model === entry.id ? entry.id : undefined
})
const modelMismatch = computed(() => !!requestedModel.value && codexModelManifestState.value === 'ready' &&
  !verifiedModel.value && !acceptDefault.value)
const importContext = computed<CcSwitchImportContext>(() => ({
  ...setupModelContext(props.keyRecord, availableModels.value),
  selectedModel: selectedModels.value[activeApplication.value] ?? verifiedModel.value,
  allowCodexPersistent: activeApplication.value === 'codex' && props.platform === 'openai' &&
    props.keyRecord?.group?.platform === 'openai' && !props.keyRecord.reasoning_effort,
  requestedEfforts: activeApplication.value === 'codex' ? codexEfforts.value : undefined,
}))
const applicationProfiles = computed(() => props.platform
  ? getCcSwitchApplicationProfiles(props.platform, props.publicSettings?.ccs_import_config, importContext.value) : [])
const activeProfiles = computed(() => applicationProfiles.value.filter(profile => profile.app === profileApp.value))
const selectedCcsProfiles = computed(() => !props.keyRecord || props.publicSettings?.hide_ccs_import_button ? [] : activeProfiles.value)
const activeProfile = computed(() => activeProfiles.value[0] ?? (props.platform
  ? getCcSwitchApplicationProfiles(props.platform, undefined, importContext.value).find(profile => profile.app === profileApp.value) : undefined))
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
    )
    else notes.push({ text: ['gemini', 'agy'].includes(app) ? kc.value.geminiNativeOnly : kc.value.ccsRouting })
    if (app === 'kimi') notes.push({ text: kc.value.kimiModelNamespace })
    if (app === 'omp') notes.push({ text: kc.value.ompKeyLimit })
    if (!nativeClaude.value) notes.push({ id: 'model-selection-scope', text: kc.value.modelSelectionScope })
    if (['claude-desktop', 'mcode', 'kimi', 'dsh', 'omp'].includes(app)) notes.push({ text: kc.value.ccsNewImportVersion })
  }
  return notes
})
const selectedInputModalities = computed(() => availableModels.value.find(model => model.id === selectedModel.value)?.inputModalities ?? [])
const profileReady = computed(() => codexModelManifestState.value === 'ready' && !!activeProfile.value && !activeProfile.value.unavailableReason && modelOptions.value.length > 0)
const modelSetupReady = computed(() => profileReady.value && !modelMismatch.value)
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
  props.show && !!props.apiKey && !modelMismatch.value && codexModelManifestState.value === 'ready' && !unavailableMessage(profile)
function connectionDeeplink(profile: CcSwitchApplicationProfile, apiKey: string) {
  return buildCcSwitchImportDeeplink({
    baseUrl: props.baseUrl || window.location.origin,
    platform: props.platform,
    profile,
    context: importContext.value,
    settings: props.publicSettings?.ccs_import_config,
    providerName: 'Ritel.SI API',
    apiKey, keyName: props.keyRecord?.name, userId: props.keyRecord?.user_id
  })
}
const choosing = ref(false)
const appSummary = ref<HTMLElement>()
async function chooseApplication(id: string) {
  activeClientTab.value = id
  choosing.value = false
  await nextTick()
  appSummary.value?.focus()
}
const apiRoot = computed(() => (props.baseUrl?.trim() || window.location.origin).replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, ''))
const dshConnectionUrl = computed(() => {
  const root = apiRoot.value
  if (props.platform === 'antigravity') return root.endsWith('/antigravity') ? root : `${root}/antigravity`
  return props.platform === 'anthropic' ? root : `${root}/v1`
})
const dshProtocol = computed(() => {
  const format = activeProfile.value?.parameters.apiFormat
  return format === 'anthropic' ? 'Anthropic Messages' : format === 'openai_responses' ? 'OpenAI Responses'
    : format === 'gemini_native' ? 'Gemini Native' : 'OpenAI Chat Completions'
})
// A tool may translate one API into another. A manual client talks directly to
// its own API, so its base URL must never depend on an import template.
const manualUrls = computed(() => {
  const root = apiRoot.value
  const antigravityRoot = root.endsWith('/antigravity') ? root : `${root}/antigravity`
  const client = activeClientTab.value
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
const connectionUrls = computed(() => {
  const profile = selectedCcsProfiles.value[0]
  if (mode.value !== 'manual' && profile && canImportApplication(profile)) {
    try {
      const endpoint = new URL(connectionDeeplink(profile, '')).searchParams.get('endpoint')
      if (endpoint) return [{ url: endpoint, label: '' }]
    } catch { /* A missing import profile must not block access to the manual address. */ }
  }
  return manualUrls.value
})
function importConnection(profile: CcSwitchApplicationProfile) {
  const record = props.keyRecord
  if (!props.show || !record || !canImportApplication(profile) || !selectedCcsProfiles.value.some(item => item.id === profile.id)) return
  launch('ccswitch', profile.id, () => connectionDeeplink(profile, props.apiKey))
}

const activeTab = ref('unix')
const activeClientTab = ref<string>('claude')
const codexWebSocket = ref(true)
type CodexAuthMode = 'legacy' | 'api-key'
const codexAuthMode = ref<CodexAuthMode>('api-key')
const codexModelCatalogMode = ref<'remote' | 'file'>('remote')
const codexModelCatalogOversized = computed(() => (codexModelManifest.value?.responseBytes ?? 0) > 1024 * 1024)
const quickConfigSelection = computed<CodexQuickConfigSelection | undefined>(() => {
  if (!props.show || !modelSetupReady.value || !usesCodexPicker.value || !codexModelManifest.value ||
    !modelOptions.value.includes(selectedModel.value) || (props.platform === 'openai' && !selectedModel.value.startsWith('gpt-'))) return
  return {
    model: selectedModel.value,
    reasoningEffort: effortOptions.value.includes(requestedEffort.value) ? requestedEffort.value : undefined,
    catalogMode: codexModelCatalogMode.value,
    catalog: codexModelManifest.value,
  }
})
const codexModelCatalogUrl = computed(() => buildCodexModelCatalogUrl(props.baseUrl))
const codexLocalCatalogToml = computed(() => codexModelCatalogMode.value === 'file'
  ? `model_catalog_json = "${CODEX_MODEL_CATALOG_CONFIG_PATH}"\n`
  : '')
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

const clientTabs = computed(() => {
  const clients = manualClients(props.platform, props.allowMessagesDispatch)
  return props.keyRecord?.group?.claude_code_only ? clients.filter(id => id === 'claude') : clients
})
const applicationTabs = computed(() => {
  if (!props.platform || props.platform === 'typesafe') return []
  return APPLICATION_IDS.filter(id => {
    if (props.keyRecord?.group?.claude_code_only) return id === 'claude'
    return !!props.keyRecord || clientTabs.value.includes(id)
  }).map(id => ({ id, label: id === 'codex' ? 'Codex / ChatGPT' : APPLICATIONS[id] }))
})
const activeLabel = computed(() => applicationTabs.value.find(tab => tab.id === activeApplication.value)?.label ?? 'System One')

watch([() => props.initialClient, () => props.show, () => props.keyRecord?.id, () => props.initialMode,
  () => props.platform, () => props.allowMessagesDispatch, () => props.keyRecord?.group?.claude_code_only], () => {
  const id = props.initialClient
  const requested = applicationTabs.value.find(tab => tab.id === id)?.id
  const canResumeImport = requested && props.initialMode && props.keyRecord &&
    supportsConnectClient(props.keyRecord, requested, props.initialMode, props.publicSettings)
  activeClientTab.value = requested && (canResumeImport || !['claude', 'gemini'].includes(requested) || clientTabs.value.includes(requested))
    ? requested : clientTabs.value[0] ?? applicationTabs.value[0]?.id ?? ''
  choosing.value = false
  codexAuthMode.value = 'api-key'
}, { immediate: true })

watch([requestedModel, activeApplication, codexManifestContext], () => { acceptDefault.value = false })
watch(requestedModel, () => { selectedModels.value = {} })
watch(codexManifestContext, () => {
  selectedModels.value = {}
  codexEfforts.value = {}
  codexModelCatalogMode.value = 'remote'
})
watch(codexModelCatalogOversized, oversized => { if (oversized) codexModelCatalogMode.value = 'file' })

const usesWindowsTab = (app: string) => ['codex', 'grok', 'opencode'].includes(app)
watch(activeClientTab, app => {
  activeTab.value = /windows/i.test(navigator.userAgent)
    ? usesWindowsTab(app) ? 'windows' : 'powershell'
    : 'unix'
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

const hasManualConfiguration = computed(() => clientTabs.value.includes(activeClientTab.value))
const modes = computed(() => {
  const items: { value: SetupMode; label: string }[] = []
  if (showMagpieImport.value) items.push({ value: 'magpie', label: setupTools.magpie.name })
  if (selectedCcsProfiles.value.length) items.push({ value: 'ccswitch', label: setupTools.ccswitch.name })
  if (hasManualConfiguration.value || activeApplication.value === 'dsh') items.push({ value: 'manual', label: kc.value.manual })
  return items
})
const chosenMode = ref<SetupMode>()
const mode = computed<SetupMode>({
  get() {
    const preferred = chosenMode.value ?? props.initialMode ?? 'magpie'
    return modes.value.find(item => item.value === preferred)?.value ?? modes.value[0]?.value ?? 'manual'
  },
  set(value) { chosenMode.value = value },
})
watch([codexManifestContext, () => props.initialMode], () => { chosenMode.value = undefined })

// Both a phone link and a replacement draft resume the same verified application and method.
const setupSelection = computed(() => {
  const client = APPLICATION_IDS.find(id => id === activeApplication.value)
  if (!client || !modelSetupReady.value) return
  const model = nativeClaude.value ? importContext.value.selectedModel : selectedModel.value
  return { client, tool: mode.value, model: model && !model.includes(props.apiKey) ? readModelHint(model) : undefined }
})
const editedSelection = computed(() => {
  const next = setupSelection.value
  if (!next) return
  const changedModel = selectedModels.value[next.client] || acceptDefault.value
  if (!changedModel && !chosenMode.value && next.client === props.initialClient) return
  return { ...next, model: changedModel || requestedModel.value ? next.model : undefined }
})
defineExpose({ quickConfigSelection, editedSelection })

const onPhone = needsDesktopLink()
const desktopLink = computed(() => {
  const record = props.keyRecord
  if (!onPhone || !setupSelection.value || !record || !Number.isSafeInteger(record.id) || record.id < 1) return
  const primary = record.group_id
  const groupId = primary && Number.isSafeInteger(primary) && primary > 0 && primary === record.group?.id ? primary : undefined
  const url = new URL(import.meta.env.BASE_URL + 'connect', window.location.origin)
  url.search = new URLSearchParams(setupQuery({ ...setupSelection.value, groupId }, record.id)).toString()
  return url.href
})

const { attempt, launch } = useToolImport([codexManifestContext, codexModelManifestState, activeApplication, mode, selectedModel, requestedEffort])

const magpieAction = computed(() => attempt.value?.tool === 'magpie' ? kc.value.retryImport : kc.value.magpieImport)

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

const showCodexAuthMode = computed(() =>
  props.platform === 'openai' &&
  activeClientTab.value === 'codex'
)

const currentTabs = computed(() => usesWindowsTab(activeClientTab.value) ? openaiTabs : shellTabs)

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

function retryModelManifest() {
  appSummary.value?.focus()
  void reload()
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
  if (!hasManualConfiguration.value || (props.platform !== 'typesafe' && !modelSetupReady.value)) return []
  const root = apiRoot.value
  const endpoint = manualUrls.value[0]?.url || root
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
  const sample = {
    model: 'jev-latest',
    state: 'Text to evaluate',
    questions: { safety: { type: 'noul', instructions: 'Evaluate whether the text is unsafe' } }
  }
  const payload = JSON.stringify(sample, null, 2)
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
  --data "${JSON.stringify(sample).replace(/"/g, '\\"')}"`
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
  provider.options.baseURL = manualUrls.value[0]!.url
  provider.options.apiKey = '{env:RITEL_API_KEY}'
  return {
    path: activeTab.value === 'windows' ? '%USERPROFILE%\\.config\\opencode\\opencode.json' : '~/.config/opencode/opencode.json',
    content: JSON.stringify({
      $schema: 'https://opencode.ai/config.json',
      model: `ritel/${selectedModel.value}`,
      provider: { ritel: provider }
    }, null, 2),
    hint: activeTab.value === 'windows' ? undefined : t('keys.useKeyModal.opencode.hint')
  }
}

</script>

<style scoped>
.short-label { display: none; }
.setup-modes { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; width: 100%; }
.setup-modes :deep(button) { min-width: 0; gap: 7px; padding-inline: 8px; min-height: 52px; }
.setup-modes .tool-icon { width: 26px; height: 26px; }
.recommend { font-size: .8125rem; font-weight: 600; color: var(--ritel-on-primary-container); background: var(--ritel-primary-container); }
.setting-facts { display: grid; gap: 4px; }
.setting-facts p { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; background: var(--ritel-surface-2); border-radius: var(--ritel-radius-field); }
.setting-facts svg { flex: none; margin-top: 3px; color: var(--ritel-primary); }
@media (max-width: 840px) { .recommend { display: none; } }
@media (max-width: 600px) {
  .magpie-import .long-label { display: none; }
  .magpie-import .short-label { display: inline; }
  .setup-modes :deep(button) { flex-direction: column; gap: 4px; min-height: 72px; padding: 8px 2px; font-size: .875rem; line-height: 1.12; white-space: normal; }
  .setup-modes :deep(button svg) { width: 22px; height: 26px; }
}
.connection { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 10px; }
.connection-row { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr) auto; align-items: center; gap: 16px; min-height: 60px; padding: 8px 12px 8px 20px; }
.connection-row dt { color: var(--ritel-muted); font-size: .9375rem; }
.connection-row code { overflow-wrap: anywhere; font-family: var(--ritel-mono); font-size: .9375rem; }
.connection-warning { padding: 20px 24px; border-radius: 26px; }
.connection-apps { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 6px; padding: 4px 16px 18px; }
.connection-apps .chip { min-width: 0; min-height: 52px; padding-inline: 12px; justify-content: flex-start; white-space: normal; text-align: left; }
.connection-note { color: var(--ritel-muted); font-size: .9375rem; font-weight: 400; }
.connection-disclosure.app-picker { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.app-picker summary > span:last-child { flex: none; }
.app-picker[open] { background: var(--ritel-surface-1); color: var(--ritel-fg); }
.connection :deep(.button-group) { max-width: 100%; }
.connection .btn { min-width: 0; max-width: 100%; white-space: normal; }
.connection-roles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 4px; overflow: hidden; border-radius: 20px; }
.connection-roles div { padding: 12px 16px; border-radius: 8px; background: var(--ritel-surface-3); }
.connection-roles dt { color: var(--ritel-muted); font-size: .875rem; }
.connection-roles dd { overflow-wrap: anywhere; font-weight: 600; font-size: .9375rem; }
.connection-disclosure { min-width: 0; border-radius: 26px; background: var(--ritel-surface-1); }
/* Match native disclosure visibility for the dialog's computed-style focus loop. */
.connection-disclosure:not([open]) > :not(summary) { display: none; }
.connection-disclosure > summary { gap: 12px; min-height: 52px; padding-block: 8px; padding-inline-start: 24px; border-radius: inherit; font-weight: 600; }
.connection-disclosure-body { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 22px; padding: 6px 24px 24px; }
.connection-options { display: flex; flex-wrap: wrap; gap: 18px 32px; }
.connection-options > div { min-width: 0; max-width: 100%; }
.connection-file { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 10px; }

@media (max-width: 767px) {
  .shell-tabs { flex-wrap: wrap; }
  .connection :deep(.tool-steps .btn) { min-height: 44px; }
  .connection-options :deep(.button-group) { flex-wrap: wrap; }
  .connection-options :deep(.button-group button) { padding-inline: 12px; font-size: .875rem; }
  .shell-tabs :deep(button) { padding-inline: 8px; font-size: .8125rem; }
  .connection-row { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding-block: 12px; }
  .connection-row dt { grid-column: 1; }
  .connection-row dd { grid-column: 1; }
  .connection-row button { grid-area: 1 / 2 / span 2; }
  .connection-apps { grid-template-columns: repeat(2, minmax(0, 1fr)); padding-inline: 8px; }
  .connection-apps .chip { padding-inline: 8px; font-size: .875rem; }
  .connection-disclosure > summary { padding-inline-start: 18px; }
  .connection-disclosure-body { padding-inline: 18px; }
}
</style>
