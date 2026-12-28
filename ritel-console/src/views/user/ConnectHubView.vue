<template>
  <AppLayout>
    <div class="connect-hub" data-testid="connect-hub">
      <component :is="client ? 'details' : 'section'" ref="chooser" class="card connect-chooser" data-testid="connect-chooser">
        <summary v-if="client" class="connect-target">
          <SetupToolIcon v-if="isSetupTool(client)" :tool="client" />
          <CcsAppIcon v-else :app="client" />
          <span class="grid min-w-0 gap-1">
            <strong>{{ clientName(client) }}</strong>
            <SetupContext :tool="linkedMode" :model="modelHint" model-test-id="connect-model" />
          </span>
          <span class="ml-auto text-sm font-semibold">{{ kc.switchApp }}</span>
        </summary>
        <div class="card-body connect-choices">
          <AppHeading as="h2" variant="section">
            {{ t('connectHub.tools') }}
            <NewFeatureBadge v-if="auth.isAdmin" :notice-id="NEW_FEATURE_NOTICES.connectHub" :user-id="auth.user?.id" />
          </AppHeading>
          <p v-if="modelHint && !client" class="flex min-w-0 flex-wrap items-center gap-x-2" data-testid="connect-model">
            <span class="text-ink-muted">{{ t('connectHub.chosenModel') }}</span>
            <strong class="min-w-0 [overflow-wrap:anywhere]">{{ modelHint }}</strong>
          </p>
          <ConnectAgentGrid :model-value="client" :items="mainClients" @select="chooseClient" />
          <AppHeading as="h2" variant="minor">{{ t('connectHub.apps') }}</AppHeading>
          <ConnectAgentGrid compact :model-value="client" :items="commonApps" @select="chooseClient" />
          <details ref="more" class="connect-more">
            <summary>
              {{ t('connectHub.more') }}
              <span class="flex gap-3" aria-hidden="true"><CcsAppIcon v-for="item in extraApps.slice(0, 4)" :key="item" :app="item" /></span>
            </summary>
            <ConnectAgentGrid compact :model-value="client" :items="extraApps" @select="chooseClient" />
          </details>
        </div>
      </component>

      <div v-if="loading && !settings" role="status" class="skeleton h-14"><span class="sr-only">{{ t('connectHub.loading') }}</span></div>
      <div v-if="loadError" role="alert" class="flex flex-wrap items-center gap-3">
        <p class="input-error-text">{{ t(loadError) }}</p>
        <button type="button" class="btn btn-secondary" @click="retry">{{ t('connectHub.retry') }}</button>
      </div>
      <section v-if="client && settings && !loadError" ref="setup" tabindex="-1" class="card card-body connect-setup" aria-labelledby="connect-key-heading" :aria-busy="loading">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <AppHeading id="connect-key-heading" as="h2" variant="section">{{ t('connectHub.chooseKey') }}</AppHeading>
          <RouterLink v-if="hasAvailable || searched" :to="createLink" class="btn btn-ghost btn-sm" data-testid="connect-create">
            <Icon name="plus" size="sm" aria-hidden="true" />{{ t('connectHub.createKey') }}
          </RouterLink>
        </div>
        <p v-if="missingReturnKey" role="alert" class="input-error-text">{{ t('connectHub.missingKey') }}</p>
        <form v-if="total > pageSize || searched" class="flex gap-2" @submit.prevent="submitSearch">
          <input id="connect-search" v-model="search" type="search" class="input min-w-0 flex-1" autocomplete="off"
            :aria-label="t('connectHub.search')" :placeholder="t('connectHub.search')" />
          <button type="submit" class="btn btn-secondary" :disabled="loading">{{ t('connectHub.searchButton') }}</button>
        </form>
        <div v-if="loading" class="skeleton h-14" role="status" :aria-label="t('connectHub.loading')" />
        <template v-else>
          <div v-if="!keyOptions.length && searched" class="flex flex-wrap items-center gap-3" data-testid="connect-empty">
            {{ t('connectHub.empty') }}
            <button type="button" class="btn btn-secondary" @click="search = ''; submitSearch()">{{ t('connectHub.clearSearch') }}</button>
          </div>
          <div v-else-if="keyOptions.length" class="key-row">
            <select id="connect-key" aria-labelledby="connect-key-heading" v-model="selectedKeyId" class="input" data-testid="connect-key-select" :disabled="refreshing">
              <option :value="null" disabled>{{ t('connectHub.selectKey') }}</option>
              <option v-for="{ key, available } in keyOptions" :key="key.id" :value="key.id" :disabled="!available">
                {{ key.name }} · {{ groupName(key) }}{{ available ? '' : ` — ${t('connectHub.unavailable')}` }}
              </option>
            </select>
            <button v-if="selectedKey && (client !== 'ccswitch' || modelHint || onPhone)" type="button" class="btn btn-primary" aria-haspopup="dialog" :disabled="refreshing" data-testid="connect-manual" @click="openGuide">
              {{ t('connectHub.manual') }}
            </button>
          </div>
          <div v-if="total > pageSize" class="flex flex-wrap items-center gap-3">
            <button type="button" class="btn btn-secondary btn-sm" :disabled="page <= 1" @click="page--; loadKeys()">{{ t('connectHub.previous') }}</button>
            <span>{{ t('connectHub.page', { page, pages: Math.ceil(total / pageSize) }) }}</span>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="page * pageSize >= total" @click="page++; loadKeys()">{{ t('connectHub.next') }}</button>
          </div>
          <template v-if="!hasAvailable">
            <p v-if="!searched && groupHint && total <= pageSize" class="text-ink-muted" data-testid="connect-group-empty">{{ t('connectHub.noGroupKey') }}</p>
            <p v-else-if="keyOptions.length || total > pageSize" class="text-ink-muted">{{ t('connectHub.noneAvailable') }}</p>
            <RouterLink v-if="!searched" :to="createLink" class="btn btn-primary md:justify-self-start" data-testid="connect-create">
              <Icon name="plus" size="sm" aria-hidden="true" />{{ t('connectHub.createKey') }}
            </RouterLink>
          </template>
          <p v-if="selectedKey && (selectedKey.group_ids?.length || 0) > 1" class="text-ink-muted">{{ t('connectHub.multiGroup', { group: groupName(selectedKey) }) }}</p>
          <template v-if="selectedKey && client === 'ccswitch' && !modelHint && !onPhone">
            <SegmentedControl v-if="canChooseCcApp" v-model="ccClient" :options="ccClients" :label="t('connectHub.importClient')" />
            <div v-if="quickStatus" class="flex flex-wrap items-center gap-2">
              <span v-if="checking" role="status">{{ quickStatus }}</span>
              <template v-else>
                <span role="alert" class="input-error-text">{{ quickStatus }}</span>
                <button type="button" class="btn btn-secondary btn-sm" data-testid="models-retry" @click="retryQuick">{{ kc.modelsRetry }}</button>
              </template>
            </div>
            <p v-else class="flex items-center gap-2"><Icon name="shield" size="sm" aria-hidden="true" />{{ kc.importConsent }}</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="btn btn-primary" data-testid="connect-import" :disabled="refreshing || !!quickStatus" @click="importKey">{{ attempt ? kc.retryImport : t('connectHub.import') }}</button>
              <button type="button" class="btn btn-secondary" aria-haspopup="dialog" :disabled="refreshing" data-testid="connect-manual" @click="openGuide">{{ t('connectHub.manualFallback') }}</button>
            </div>
            <p v-if="attempt" :role="attempt.failed ? 'alert' : 'status'" :class="{ 'input-error-text': attempt.failed }" data-testid="connect-import-help">
              {{ attempt.failed ? t('keys.ccSwitchNotInstalled') : kc.ccsFollowUp }}
            </p>
            <SetupRequestCheck v-if="attempt && !attempt.failed && !guideOpen" :key="attempt.time"
              :key-id="selectedKey.id" :model="quickModel" :primary-group="selectedKey.group_id" />
          </template>
        </template>
        <ConnectInstall v-if="hasAvailable" :key="client" :client="client" />
      </section>
    </div>
    <UseKeyModal ref="guide" v-if="guideOpen && selectedKey && settings" :checking-access="refreshing" show
      :api-key="selectedKey.key" :key-record="selectedKey" :public-settings="settings" :base-url="settings.api_base_url || origin" :site-name="settings.site_name"
      :platform="selectedKey.group?.platform || null" :allow-messages-dispatch="selectedKey.group?.allow_messages_dispatch"
      :initial-client="initialClient" :initial-model="modelHint" :initial-mode="initialMode" @close="closeGuide" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useKeyConnectionCopy } from '@/components/keys/keyConnectionCopy'
import { RouterLink } from 'vue-router'
import ConnectAgentGrid from '@/components/connect/ConnectAgentGrid.vue'
import ConnectInstall from '@/components/connect/ConnectInstall.vue'
import SetupToolIcon from '@/components/keys/SetupToolIcon.vue'
import SetupContext from '@/components/keys/SetupContext.vue'
import CcsAppIcon from '@/components/keys/CcsAppIcon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import SetupRequestCheck from '@/components/keys/SetupRequestCheck.vue'
import UseKeyModal from '@/components/keys/UseKeyModal.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import {
  APPLICATION_IDS, MAIN_CLIENTS, clientName, firstManualClient,
  isSetupTool, type Application, type ConnectClient,
} from '@/data/connectHub'
import { useSetupKeys } from '@/features/user-keys/useSetupKeys'
import { buildCcSwitchImportDeeplink, getCcSwitchApplicationProfiles } from '@/utils/ccswitchImport'
import { setupModelContext, useSetupCatalog } from '@/components/keys/useSetupCatalog'
import { useToolImport } from '@/components/keys/useToolImport'
import { needsDesktopLink } from '@/data/setupTools'

const { t } = useI18n()
const kc = useKeyConnectionCopy()
const auth = useAuthStore()
const origin = window.location.origin
const onPhone = needsDesktopLink()
const guide = ref<InstanceType<typeof UseKeyModal>>()
const {
  client, showSwitch, linkedMode, groupHint, modelHint, chooseClient: selectClient, createLinkFor,
  loading, refreshing, loadError, retry, settings, search, searched, submitSearch, page, pageSize, total, loadKeys,
  keyOptions, groupName, hasAvailable, selectedKey, selectedKeyId, missingReturnKey, isAvailable,
  guideOpen, openGuide, closeGuide,
} = useSetupKeys(() => guide.value?.setupSelection ?? {
  client: initialClient.value, tool: initialMode.value, model: quickModel.value ?? modelHint.value,
})
const initialMode = computed(() => client.value && isSetupTool(client.value) ? client.value : linkedMode.value)
const chooser = ref<HTMLElement>()
const more = ref<HTMLDetailsElement>()
const setup = ref<HTMLElement>()
const mainClients = computed(() => MAIN_CLIENTS.filter(id => id !== 'ccswitch' || showSwitch.value))
const commonApps: Application[] = ['codex', 'claude', 'gemini', 'opencode']
const extraApps = APPLICATION_IDS.filter(id => !commonApps.includes(id))
type CcTarget = 'claude' | 'gemini'
const ccClients: { value: CcTarget; label: string }[] = [{ value: 'claude', label: 'Claude Code' }, { value: 'gemini', label: 'Gemini CLI' }]
const ccClient = ref<CcTarget>('claude')
const canChooseCcApp = computed(() => client.value === 'ccswitch' && !modelHint.value && !onPhone &&
  selectedKey.value?.group?.platform === 'antigravity' && !selectedKey.value.group.claude_code_only)
const createLink = computed(() => {
  const target = canChooseCcApp.value ? { client: ccClient.value, tool: 'ccswitch' as const }
    : { client: client.value, tool: linkedMode.value }
  return createLinkFor(target)
})
const initialClient = computed(() => {
  if (!client.value || !isSetupTool(client.value)) return client.value
  const group = selectedKey.value?.group
  if (canChooseCcApp.value) return ccClient.value
  return firstManualClient(group)
})
async function chooseClient(id: ConnectClient) {
  if (more.value) more.value.open = false
  if (chooser.value instanceof HTMLDetailsElement) chooser.value.open = false
  selectClient(id)
  await nextTick()
  setup.value?.focus({ preventScroll: true })
  setup.value?.scrollIntoView?.({ block: 'nearest' })
}
watch(canChooseCcApp, canChoose => { if (!canChoose) ccClient.value = 'claude' })

// Prepare the selected key before the click. Custom protocols must launch during
// the user gesture, and a previous key's model catalog must never be reused.
const { state, models, reload: retryQuick } = useSetupCatalog(() => {
  const key = selectedKey.value
  if (onPhone || client.value !== 'ccswitch' || !showSwitch.value || modelHint.value || !key?.group) return
  return { baseUrl: settings.value?.api_base_url || origin, apiKey: key.key, id: key.id, platform: key.group.platform }
}, () => selectedKey.value?.group_ids)
const quickContext = computed(() => setupModelContext(selectedKey.value, models.value))
const quickProfile = computed(() => {
  const platform = selectedKey.value?.group?.platform
  if (state.value !== 'ready' || !platform) return
  const app = initialClient.value === 'grok' ? 'grokbuild' : initialClient.value
  return getCcSwitchApplicationProfiles(platform, settings.value?.ccs_import_config, quickContext.value)
    .find(profile => profile.app === app)
})
const quickModel = computed(() => {
  const model = quickProfile.value?.parameters.model
  return typeof model === 'string' ? model : undefined
})
const checking = computed(() => state.value === 'idle' || state.value === 'loading')
const quickStatus = computed(() => {
  if (checking.value) return kc.value.modelsLoading
  if (state.value === 'error') return kc.value.modelsError
  if (quickProfile.value?.unavailableReason === 'protocol') return kc.value.protocolUnavailable
  if (!quickProfile.value?.modelOptions?.length || quickProfile.value.unavailableReason) return kc.value.modelsUnavailable
  return ''
})
const { attempt, launch } = useToolImport([selectedKeyId, initialClient, client, state])
function importKey() {
  const key = selectedKey.value
  const profile = quickProfile.value
  const site = settings.value
  if (refreshing.value || quickStatus.value || !profile || !key || !site || !isAvailable(key) || client.value !== 'ccswitch' || !showSwitch.value || modelHint.value) return
  launch('ccswitch', profile.id, () => buildCcSwitchImportDeeplink({
    baseUrl: site.api_base_url || origin, platform: key.group?.platform, profile, settings: site.ccs_import_config,
    context: quickContext.value, providerName: 'Ritel.SI API', apiKey: key.key, keyName: key.name, userId: key.user_id
  }))
}
</script>

<style scoped>
.connect-hub { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; max-width: 960px; }
.connect-choices, .connect-setup { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.connect-choices { padding-bottom: 14px; }
.connect-target { padding-block: 18px; padding-inline-start: 26px; gap: 14px; border-radius: var(--ritel-radius-card); background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.connect-target strong { font-size: 1.125rem; }
.connect-target > span:last-child { flex: none; }
.connect-target > .ccs-app-glyph { width: 32px; height: 32px; }
.connect-target > .ccs-app-glyph :deep(.ccs-app-mark), .connect-target > .ccs-app-glyph :deep(.ccs-app-mark svg) { width: 28px; height: 28px; }
.connect-chooser[open] .connect-target { background: var(--ritel-surface-2); color: var(--ritel-fg); }
.connect-more summary { display: flex; gap: 14px; width: fit-content; color: var(--ritel-primary); font-weight: 600; }
.connect-more[open] summary { margin-bottom: 10px; }
.connect-more[open] summary span { display: none; }
.connect-setup { scroll-margin-block: 16px 110px; overflow-wrap: anywhere; }
.connect-setup:focus { outline: none; }
.key-row { display: flex; align-items: center; gap: 14px; }
.key-row select { flex: 1; }
@media (max-width: 767px) {
  .connect-choices, .connect-setup { gap: 12px; padding: 20px 16px 14px; }
  .key-row { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr); }
  .connect-target { padding-inline-start: 18px; gap: 10px; }
  .connect-more summary { width: 100%; }
}
</style>
