<template>
  <AppLayout>
    <ol class="connect-steps" data-testid="connect-hub">
      <li>
        <BrandShape class="step-mark" shape="clover8" :size="52">1</BrandShape>
        <section aria-labelledby="connect-client-heading">
          <AppHeading id="connect-client-heading" as="h2" variant="section">{{ t('connectHub.chooseClient') }} <NewFeatureBadge v-if="auth.isAdmin" :notice-id="NEW_FEATURE_NOTICES.connectHub" :user-id="auth.user?.id" /></AppHeading>
          <ConnectAgentGrid v-model="selectedClient" :items="clientCards" />
          <details v-if="guide" :key="selectedClient" class="connect-install">
            <summary>{{ t('connectHub.install', { client: t(`connectHub.clients.${selectedClient}`) }) }}</summary>
            <SegmentedControl v-model="installTab" :options="installOptions" :label="t('connectHub.installMethod')" />
            <div v-if="install" class="connect-command">
              <pre tabindex="0" class="code-block"><code>{{ install.command }}</code></pre>
              <button type="button" class="btn btn-secondary" @click="copyToClipboard(install.command)">{{ t('common.copy') }}</button>
            </div>
            <a :href="guide.officialDocsUrl" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ t('connectHub.officialDocs') }}</a>
          </details>
        </section>
      </li>

      <li>
        <BrandShape class="step-mark" shape="cookie9" tone="blue" :size="52">2</BrandShape>
        <section aria-labelledby="connect-key-heading" :aria-busy="loading">
          <AppHeading id="connect-key-heading" as="h2" variant="section">{{ t('connectHub.chooseKey') }}</AppHeading>
          <form v-show="total > pageSize || search || searched" class="flex gap-2" @submit.prevent="page = 1; loadKeys()">
            <label for="connect-search" class="sr-only">{{ t('connectHub.search') }}</label>
            <input id="connect-search" v-model="search" type="search" class="input min-w-0 flex-1" :placeholder="t('connectHub.search')" />
            <button type="submit" class="btn btn-secondary" :disabled="loading">{{ t('connectHub.searchButton') }}</button>
          </form>
          <div v-if="loading" role="status" class="skeleton h-14"><span class="sr-only">{{ t('connectHub.loading') }}</span></div>
          <div v-else-if="error" role="alert" class="flex flex-wrap items-center gap-3">
            <p class="input-error-text">{{ t('connectHub.loadError') }}</p>
            <button type="button" class="btn btn-secondary" @click="loadKeys()">{{ t('connectHub.retry') }}</button>
          </div>
          <template v-else>
            <p v-if="missingReturnKey" role="alert" class="input-error-text">{{ t('connectHub.missingKey') }}</p>
            <p v-if="keys.length === 0" data-testid="connect-empty">{{ t('connectHub.empty') }}</p>
            <select v-else id="connect-key" v-model="selectedKeyId" class="input" :aria-label="t('connectHub.selectKey')" data-testid="connect-key-select">
              <option :value="null">{{ t('connectHub.selectKey') }}</option>
              <option v-for="key in keys" :key="key.id" :value="key.id" :disabled="!isAvailable(key)">
                {{ key.name }} · {{ key.group?.name || t('connectHub.noGroup') }}{{ isAvailable(key) ? '' : ` — ${t('connectHub.unavailable')}` }}
              </option>
            </select>
            <div v-if="total > pageSize" class="flex flex-wrap items-center gap-3">
              <button type="button" class="btn btn-secondary btn-sm" :disabled="page <= 1" @click="page--; loadKeys()">{{ t('connectHub.previous') }}</button>
              <span>{{ t('connectHub.page', { page, pages: Math.ceil(total / pageSize) }) }}</span>
              <button type="button" class="btn btn-secondary btn-sm" :disabled="page * pageSize >= total" @click="page++; loadKeys()">{{ t('connectHub.next') }}</button>
            </div>
            <p v-if="keys.length && !keys.some(isAvailable)" class="text-ink-muted">{{ t('connectHub.noneAvailable') }}</p>
          </template>
          <RouterLink :to="createLink" class="btn btn-secondary justify-self-start" data-testid="connect-create">
            <Icon name="plus" size="sm" aria-hidden="true" />{{ t('connectHub.createKey') }}
          </RouterLink>
        </section>
      </li>

      <li :data-waiting="!canConfigure || undefined">
        <BrandShape class="step-mark" shape="sunny" tone="orange" :size="52">3</BrandShape>
        <section aria-labelledby="connect-config-heading">
          <AppHeading id="connect-config-heading" as="h2" variant="section">{{ t(selectedClient === 'ccswitch' ? 'connectHub.configureImport' : 'connectHub.configure') }}</AppHeading>
          <template v-if="selectedKey && canConfigure">
            <p v-if="(selectedKey.group_ids?.length || 0) > 1" class="text-ink-muted">{{ t('connectHub.multiGroup', { group: selectedKey.group?.name }) }}</p>
            <template v-if="selectedClient === 'ccswitch'">
              <SegmentedControl v-if="selectedKey.group?.platform === 'antigravity'" v-model="ccClient" :options="ccClients" :label="t('connectHub.importClient')" />
              <p>{{ t('connectHub.importConsent') }}</p>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="btn btn-primary btn-lg" data-testid="connect-import" @click="importKey">{{ t('connectHub.import') }}</button>
                <button type="button" class="btn btn-secondary btn-lg" data-testid="connect-manual" @click="openManual">{{ t('connectHub.manual') }}</button>
              </div>
              <p v-if="importAttempted" role="status" data-testid="connect-import-help">{{ t('connectHub.importHelp') }}</p>
            </template>
            <template v-else>
              <button type="button" class="btn btn-primary btn-lg justify-self-start" data-testid="connect-manual" @click="openManual">{{ t('connectHub.manual') }}</button>
              <i18n-t v-if="guide" keypath="connectHub.launch" tag="p" class="text-ink-muted"><template #command><code class="code">{{ guide.launchCommand }}</code></template></i18n-t>
            </template>
          </template>
          <p v-else class="text-ink-muted">{{ t('connectHub.selectHint') }}</p>
        </section>
      </li>
    </ol>
    <UseKeyModal v-if="showManual && selectedKey && canConfigure" :show="showManual"
      :api-key="selectedKey.key" :key-record="selectedKey" :public-settings="settings" :base-url="settings?.api_base_url || origin" :site-name="settings?.site_name"
      :platform="selectedKey.group?.platform || null" :allow-messages-dispatch="selectedKey.group?.allow_messages_dispatch || false"
      :initial-client="selectedClient === 'ccswitch' ? undefined : selectedClient" @close="showManual = false" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import ConnectAgentGrid from '@/components/connect/ConnectAgentGrid.vue'
import { CONNECT_GUIDES } from '@/data/connectHubGuides'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import UseKeyModal from '@/components/keys/UseKeyModal.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { keysAPI } from '@/api/keys'
import { authAPI } from '@/api/auth'
import type { ApiKey } from '@/types'
import { CONNECT_CLIENTS, isConnectKeyUsable, supportsConnectClient, type ConnectClient } from '@/data/connectHub'
import { buildCcSwitchImportDeeplink, CC_SWITCH_USAGE_SCRIPT, type CcSwitchClientType } from '@/utils/ccswitchImport'
import { resolveSiteProviderName } from '@/utils/codexQuickConfig'
import { useClipboard } from '@/composables/useClipboard'

const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const auth = useAuthStore()
const route = useRoute()
const origin = window.location.origin
const keys = ref<ApiKey[]>([])
const settings = ref<Awaited<ReturnType<typeof authAPI.getPublicSettings>> | null>(null)
const requestedClient = CONNECT_CLIENTS.find(client => client === route.query.client)
const selectedClient = ref<ConnectClient>(requestedClient ?? 'claude')
const createLink = computed(() => ({
  path: '/keys', query: { create: '1', returnTo: 'connect', client: selectedClient.value === 'claude' ? undefined : selectedClient.value }
}))
const clientCards = computed(() => CONNECT_CLIENTS.filter(client => client !== 'ccswitch' || (settings.value && !settings.value.hide_ccs_import_button)).map(id => ({ id, name: t(`connectHub.clients.${id}`) })))
const guide = computed(() => CONNECT_GUIDES[selectedClient.value])
const installTab = ref(guide.value?.installTabs[0]?.id || '')
const install = computed(() => guide.value?.installTabs.find(tab => tab.id === installTab.value) || guide.value?.installTabs[0])
const installOptions = computed(() => guide.value?.installTabs.map(tab => ({ value: tab.id, label: tab.label })) || [])
const ccClients: { value: CcSwitchClientType; label: string }[] = [{ value: 'claude', label: 'Claude Code' }, { value: 'gemini', label: 'Gemini CLI' }]
const selectedKeyId = ref<number | null>(null)
const selectedKey = computed(() => keys.value.find(key => key.id === selectedKeyId.value))
const canConfigure = computed(() => !loading.value && !error.value && !!settings.value && (selectedClient.value !== 'ccswitch' || !settings.value.hide_ccs_import_button) && !!selectedKey.value && isAvailable(selectedKey.value))
const isAvailable = (key: ApiKey) => isConnectKeyUsable(key) && supportsConnectClient(key, selectedClient.value)
const showManual = ref(false)
const ccClient = ref<CcSwitchClientType>('claude')
const importAttempted = ref(false)
const search = ref('')
const searched = ref('')
const missingReturnKey = ref(false)
const page = ref(1)
const pageSize = 20
const total = ref(0)
const loading = ref(false)
const error = ref(false)
let controller: AbortController | undefined
let sequence = 0
const queryId = typeof route.query.key === 'string' ? Number(route.query.key) : NaN
let preferredKeyId = Number.isSafeInteger(queryId) && queryId > 0 ? queryId : null

async function loadKeys() {
  if (!auth.user?.id) return
  const returnKeyId = preferredKeyId
  const request = ++sequence
  searched.value = search.value.trim()
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = false
  showManual.value = false
  importAttempted.value = false
  try {
    const [result, publicSettings] = await Promise.all([
      keysAPI.list(page.value, pageSize, { search: searched.value }, { signal: controller.signal }),
      authAPI.getPublicSettings()
    ])
    if (request !== sequence) return
    // The return path contains an ID only; fetch it through the authenticated API.
    const preferred = returnKeyId ? await keysAPI.getById(returnKeyId).catch(() => null) : null
    if (request !== sequence) return
    missingReturnKey.value = !!returnKeyId && !preferred
    settings.value = publicSettings
    if (publicSettings.hide_ccs_import_button && selectedClient.value === 'ccswitch') selectedClient.value = 'claude'
    keys.value = preferred && !result.items.some(key => key.id === preferred.id) ? [preferred, ...result.items] : result.items
    total.value = result.total
    if (preferred && isConnectKeyUsable(preferred)) {
      selectedKeyId.value = preferred.id
      if (!supportsConnectClient(preferred, selectedClient.value)) {
        selectedClient.value = CONNECT_CLIENTS.find(client => supportsConnectClient(preferred, client)) || 'claude'
      }
    }
    preferredKeyId = null
    if (!keys.value.some(key => key.id === selectedKeyId.value && isAvailable(key))) selectedKeyId.value = null
  } catch {
    if (request !== sequence) return
    keys.value = []
    selectedKeyId.value = null
    settings.value = null
    error.value = true
    preferredKeyId = null
  } finally {
    if (request === sequence) loading.value = false
  }
}

watch(selectedClient, () => {
  installTab.value = guide.value?.installTabs[0]?.id || ''
  if (selectedKey.value && !supportsConnectClient(selectedKey.value, selectedClient.value)) selectedKeyId.value = null
  showManual.value = false
  importAttempted.value = false
})
watch(selectedKeyId, () => { showManual.value = false; importAttempted.value = false; ccClient.value = 'claude' })
watch(() => auth.user?.id, (_userId, previousUserId) => {
  if (previousUserId !== undefined) preferredKeyId = null
  sequence++
  controller?.abort()
  keys.value = []
  settings.value = null
  selectedKeyId.value = null
  showManual.value = false
  importAttempted.value = false
  page.value = 1
  search.value = ''
  searched.value = ''
  missingReturnKey.value = false
  loading.value = false
  error.value = false
  total.value = 0
  if (auth.user?.id) void loadKeys()
}, { immediate: true })
onUnmounted(() => { sequence++; controller?.abort(); keys.value = []; settings.value = null })

function openManual() {
  if (canConfigure.value && selectedKey.value && isConnectKeyUsable(selectedKey.value)) showManual.value = true
}
function importKey() {
  const key = selectedKey.value
  if (!canConfigure.value || !key || !isConnectKeyUsable(key) || selectedClient.value !== 'ccswitch') return
  const deeplink = buildCcSwitchImportDeeplink({
    baseUrl: settings.value?.api_base_url || origin,
    platform: key.group?.platform,
    clientType: key.group?.platform === 'gemini' ? 'gemini' : ccClient.value,
    providerName: resolveSiteProviderName(settings.value?.site_name),
    apiKey: key.key,
    usageScript: CC_SWITCH_USAGE_SCRIPT
  })
  // This is an explicit secret export to the local client, never a web fallback.
  importAttempted.value = true
  try { window.open(deeplink, '_self') } catch { /* The persistent help also covers unsupported handlers. */ }
}
</script>

<style scoped>
.connect-steps { display: grid; max-width: 860px; }
.connect-steps > li { position: relative; display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 0 24px; padding-bottom: 44px; }
.connect-steps > li:not(:last-child)::before { position: absolute; top: 62px; bottom: 10px; left: 24px; width: 4px; border-radius: 2px; background: var(--ritel-surface-3); content: ''; }
.step-mark { display: grid; place-items: center; font-family: var(--ritel-heading); font-size: 1.375rem; font-weight: 700; }
section { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; align-content: start; gap: 16px; padding-top: 8px; }
[data-waiting] .step-mark { background: var(--ritel-surface-3); color: var(--ritel-muted); }
.connect-install { min-width: 0; }
.connect-install summary { display: inline-flex; min-height: 44px; cursor: pointer; align-items: center; color: var(--ritel-primary); font-weight: 600; }
.connect-install[open] { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 12px; }
.connect-command { display: flex; width: 100%; min-width: 0; align-items: center; gap: 8px; }
.connect-command pre { min-width: 0; flex: 1; }
.connect-install > :deep(.button-group) { max-width: 100%; }
@media (max-width: 767px) {
  .connect-steps > li { grid-template-columns: 40px minmax(0, 1fr); gap: 0 14px; padding-bottom: 32px; }
  .connect-steps > li:not(:last-child)::before { top: 50px; left: 18px; }
  .step-mark { width: 40px !important; height: 40px !important; }
  section { padding-top: 3px; }
  .connect-command { flex-wrap: wrap; }
  .connect-command pre { flex-basis: 100%; }
}
</style>
