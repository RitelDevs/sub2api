<template>
  <AppLayout>
    <div class="connect-hub" data-testid="connect-hub">
      <section class="card card-body connect-choices" aria-labelledby="connect-client-heading">
        <AppHeading id="connect-client-heading" as="h2" variant="section">
          {{ t('connectHub.tools') }}
          <NewFeatureBadge v-if="auth.isAdmin" :notice-id="NEW_FEATURE_NOTICES.connectHub" :user-id="auth.user?.id" />
        </AppHeading>
        <p v-if="modelHint" class="flex min-w-0 flex-wrap items-center gap-x-2" data-testid="connect-model">
          <span class="text-ink-muted">{{ t('connectHub.chosenModel') }}</span>
          <strong class="min-w-0 [overflow-wrap:anywhere]">{{ modelHint }}</strong>
        </p>
        <ConnectAgentGrid :model-value="client" :items="mainClients" @select="chooseClient" />
        <template v-if="!mobile">
          <AppHeading as="h2" variant="minor">{{ t('connectHub.apps') }}</AppHeading>
          <ConnectAgentGrid compact :model-value="client" :items="commonApps" @select="chooseClient" />
        </template>
        <details ref="more" class="connect-more">
          <summary>
            {{ mobile ? t('connectHub.apps') : t('connectHub.more') }}
            <span v-if="selectedExtra" class="flex min-w-0 items-center gap-2"><CcsAppIcon :app="selectedExtra" />{{ clientName(selectedExtra) }}</span>
            <span v-else class="flex gap-3" aria-hidden="true"><CcsAppIcon v-for="item in extraApps.slice(0, 4)" :key="item" :app="item" /></span>
          </summary>
          <ConnectAgentGrid compact :model-value="client" :items="extraApps" @select="chooseClient" />
        </details>
      </section>

      <div v-if="loading && !settings" role="status" class="skeleton h-14"><span class="sr-only">{{ t('connectHub.loading') }}</span></div>
      <div v-if="keyError || availableGroups.error.value" role="alert" class="flex flex-wrap items-center gap-3">
        <p class="input-error-text">{{ t(keyError ? 'connectHub.loadError' : 'connectHub.groupsLoadError') }}</p>
        <button type="button" class="btn btn-secondary" @click="keyError ? loadKeys() : availableGroups.load()">{{ t('connectHub.retry') }}</button>
      </div>
      <section v-if="client && settings && !error" ref="setup" tabindex="-1" class="card card-body connect-setup" aria-labelledby="connect-key-heading" :aria-busy="loading">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <AppHeading id="connect-key-heading" as="h2" variant="section">{{ t('connectHub.configure', { client: clientName(client) }) }}</AppHeading>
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
          <div v-if="!keys.length && searched" class="flex flex-wrap items-center gap-3" data-testid="connect-empty">
            {{ t('connectHub.empty') }}
            <button type="button" class="btn btn-secondary" @click="search = ''; submitSearch()">{{ t('connectHub.clearSearch') }}</button>
          </div>
          <div v-else-if="keys.length" class="key-row">
            <label for="connect-key" class="font-semibold">{{ t('connectHub.chooseKey') }}</label>
            <select id="connect-key" v-model="selectedKeyId" class="input" data-testid="connect-key-select">
              <option :value="null" disabled>{{ t('connectHub.selectKey') }}</option>
              <option v-for="{ key, available } in keyOptions" :key="key.id" :value="key.id" :disabled="!available">
                {{ key.name }} · {{ groupName(key) }}{{ available ? '' : ` — ${t('connectHub.unavailable')}` }}
              </option>
            </select>
            <button v-if="selectedKey && (client !== 'ccswitch' || modelHint || onPhone)" type="button" class="btn btn-primary" aria-haspopup="dialog" data-testid="connect-manual" @click="openManual">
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
            <p v-else-if="keys.length || total > pageSize" class="text-ink-muted">{{ t('connectHub.noneAvailable') }}</p>
            <RouterLink v-if="!searched" :to="createLink" class="btn btn-primary md:justify-self-start" data-testid="connect-create">
              <Icon name="plus" size="sm" aria-hidden="true" />{{ t('connectHub.createKey') }}
            </RouterLink>
          </template>
          <p v-if="selectedKey && (selectedKey.group_ids?.length || 0) > 1" class="text-ink-muted">{{ t('connectHub.multiGroup', { group: groupName(selectedKey) }) }}</p>
          <template v-if="selectedKey && client === 'ccswitch' && !modelHint && !onPhone">
            <SegmentedControl v-if="selectedKey.group?.platform === 'antigravity' && !selectedKey.group.claude_code_only" v-model="ccClient" :options="ccClients" :label="t('connectHub.importClient')" />
            <div v-if="quickStatus" class="flex flex-wrap items-center gap-2">
              <span v-if="checking" role="status">{{ quickStatus }}</span>
              <template v-else>
                <span role="alert" class="input-error-text">{{ quickStatus }}</span>
                <button type="button" class="btn btn-secondary btn-sm" data-testid="models-retry" @click="retryQuick">{{ kc.modelsRetry }}</button>
              </template>
            </div>
            <p v-else class="flex items-center gap-2"><Icon name="shield" size="sm" aria-hidden="true" />{{ kc.importConsent }}</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="btn btn-primary" data-testid="connect-import" :disabled="!!quickStatus" @click="importKey">{{ attempt ? kc.retryImport : t('connectHub.import') }}</button>
              <button type="button" class="btn btn-secondary" aria-haspopup="dialog" data-testid="connect-manual" @click="openManual">{{ t('connectHub.manualFallback') }}</button>
            </div>
            <p v-if="attempt" :role="attempt.failed ? 'alert' : 'status'" :class="{ 'input-error-text': attempt.failed }" data-testid="connect-import-help">
              {{ attempt.failed ? t('keys.ccSwitchNotInstalled') : kc.ccsFollowUp }}
            </p>
          </template>
        </template>
        <ConnectInstall v-if="hasAvailable" :key="client" :client="client" />
      </section>
    </div>
    <UseKeyModal v-if="showManual && selectedKey && settings" show
      :api-key="selectedKey.key" :key-record="selectedKey" :public-settings="settings" :base-url="settings.api_base_url || origin" :site-name="settings.site_name"
      :platform="selectedKey.group?.platform || null" :allow-messages-dispatch="selectedKey.group?.allow_messages_dispatch"
      :initial-client="initialClient" :initial-model="modelHint" :prefer-import="preferSwitch" @close="showManual = false" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useKeyConnectionCopy } from '@/components/keys/keyConnectionCopy'
import { RouterLink, useRoute } from 'vue-router'
import ConnectAgentGrid from '@/components/connect/ConnectAgentGrid.vue'
import ConnectInstall from '@/components/connect/ConnectInstall.vue'
import CcsAppIcon from '@/components/keys/CcsAppIcon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import UseKeyModal from '@/components/keys/UseKeyModal.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { keysAPI } from '@/api/keys'
import { userGroupsAPI } from '@/api/groups'
import { authAPI } from '@/api/auth'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import type { ApiKey, PublicSettings } from '@/types'
import {
  APPLICATION_IDS, CONNECT_CLIENTS, MAIN_CLIENTS, clientName, firstManualClient, isConnectKeyUsable,
  isSetupTool, linkedCcSwitch, offersCcSwitch, readGroupHint, readModelHint, suggestedKey, supportsConnectClient, type Application, type ConnectClient,
} from '@/data/connectHub'
import { redactManagedKey } from '@/features/user-keys/keyAccess'
import { buildCcSwitchImportDeeplink, getCcSwitchApplicationProfiles, type CcSwitchClientType } from '@/utils/ccswitchImport'
import { setupModelContext, useSetupCatalog } from '@/components/keys/useSetupCatalog'
import { useToolImport } from '@/components/keys/useToolImport'
import { needsDesktopLink } from '@/data/setupTools'

const { t } = useI18n()
const kc = useKeyConnectionCopy()
const auth = useAuthStore()
const authorized = computed(() => !auth.isSessionPending && auth.isAuthenticated && !!auth.user?.id)
const route = useRoute()
const groupHint = computed(() => readGroupHint(route.query.group_id))
const modelHint = computed(() => readModelHint(route.query.model))
const origin = window.location.origin
const keys = shallowRef<ApiKey[]>([])
const availableGroups = useDashboardRequest(async signal => new Map(
  (await userGroupsAPI.getAvailable(signal)).map(group => [group.id, group.name]),
))
const groupName = ({ group }: ApiKey) => group ? availableGroups.data.value?.get(group.id) ?? group.name : t('connectHub.noGroup')
const settings = shallowRef<PublicSettings | null>(null)
const client = ref<ConnectClient>()
const onPhone = needsDesktopLink()
const showSwitch = computed(() => offersCcSwitch(settings.value))
const linkedSwitch = computed(() => showSwitch.value && linkedCcSwitch(client.value, route.query.client, route.query.tool))
const preferSwitch = computed(() => client.value === 'ccswitch' || linkedSwitch.value)
const more = ref<HTMLDetailsElement>()
const setup = ref<HTMLElement>()
const createLink = computed(() => ({
  path: '/keys',
  query: {
    create: '1', returnTo: 'connect', client: client.value === 'claude' && !linkedSwitch.value ? undefined : client.value,
    tool: linkedSwitch.value ? 'ccswitch' : undefined,
    group_id: groupHint.value, model: modelHint.value,
  },
}))
const mainClients = computed(() => MAIN_CLIENTS.filter(id => id !== 'ccswitch' || showSwitch.value))
const mobile = useMediaQuery('(max-width: 767px)')
const commonApps: Application[] = ['codex', 'claude', 'gemini', 'opencode']
const otherApps = APPLICATION_IDS.filter(id => !commonApps.includes(id))
const extraApps = computed(() => mobile.value ? [...commonApps, ...otherApps] : otherApps)
const selectedExtra = computed(() => extraApps.value.find(id => id === client.value))
const ccClients: { value: CcSwitchClientType; label: string }[] = [{ value: 'claude', label: 'Claude Code' }, { value: 'gemini', label: 'Gemini CLI' }]
const pinnedId = ref<number | null>(null)
const requireReturnKey = ref(false)
const checkingKeys = ref(false)
const keyError = ref(false)
// Names are optional on subsites. Subscription access must be confirmed before setup.
const needsSubscription = computed(() => keys.value.some(key => key.group?.subscription_type === 'subscription' && isConnectKeyUsable(key)))
const loading = computed(() => checkingKeys.value || (needsSubscription.value && availableGroups.loading.value))
const error = computed(() => keyError.value || (needsSubscription.value && availableGroups.error.value))
// The list API also matches secondary groups. Setup always uses the primary group.
const matchesGroup = (key: ApiKey) => !groupHint.value ||
  (key.group_id === groupHint.value && key.group?.id === groupHint.value)
function isAvailable(key: ApiKey) {
  if (!client.value || !matchesGroup(key) || !isConnectKeyUsable(key)) return false
  if (key.group?.subscription_type === 'subscription' &&
    (key.group_id !== key.group.id || !availableGroups.data.value?.has(key.group.id))) return false
  return supportsConnectClient(key, client.value, linkedSwitch.value ? settings.value : undefined)
}
const keyOptions = computed(() => keys.value.map(key => ({ key, available: isAvailable(key) })))
const eligibleKeys = computed(() => keyOptions.value.filter(option => option.available).map(option => option.key))
const hasAvailable = computed(() => eligibleKeys.value.length > 0)
const selectedKey = computed(() => {
  if (!authorized.value || loading.value || error.value || !client.value) return
  const pinned = eligibleKeys.value.find(key => key.id === pinnedId.value)
  // Never silently substitute a different key for an explicit return link.
  if (pinned || requireReturnKey.value) return pinned
  return suggestedKey(eligibleKeys.value, client.value)
})
const selectedKeyId = computed({
  get: () => selectedKey.value?.id ?? null,
  set(id: number | null) { pinnedId.value = id; requireReturnKey.value = false },
})
const missingReturnKey = computed(() => requireReturnKey.value && !loading.value && !selectedKey.value)
const showManual = ref(false)
const ccClient = ref<CcSwitchClientType>('claude')
const initialClient = computed(() => {
  if (!client.value || !isSetupTool(client.value)) return client.value
  const group = selectedKey.value?.group
  if (client.value === 'ccswitch' && group?.platform === 'antigravity' && !group.claude_code_only) return ccClient.value
  return firstManualClient(group)
})
const search = ref('')
const searched = ref('')
const page = ref(1)
const pageSize = 20
const total = ref(0)
let controller: AbortController | undefined
let preferredKeyId: number | undefined

async function chooseClient(id: ConnectClient) {
  if (more.value) more.value.open = false
  if (client.value !== id) {
    client.value = id
    requireReturnKey.value = false
  }
  await nextTick()
  setup.value?.focus({ preventScroll: true })
  setup.value?.scrollIntoView?.({ block: 'nearest' })
}
function submitSearch() {
  searched.value = search.value.trim()
  page.value = 1
  void loadKeys()
}
async function loadKeys() {
  if (!authorized.value || route.path !== '/connect') return
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  const returnId = preferredKeyId
  checkingKeys.value = true
  keyError.value = false
  showManual.value = false
  try {
    const configuration = settings.value ?? authAPI.getPublicSettings().catch(() => null)
    const result = await keysAPI.list(page.value, pageSize, { search: searched.value, group_id: groupHint.value }, { signal })
    if (signal.aborted) return
    const linked = returnId ? await keysAPI.getById(returnId, { signal }).catch(() => null) : null
    if (signal.aborted) return
    const preferred = linked && linked.id === returnId && matchesGroup(linked) ? redactManagedKey(linked) : null
    const publicSettings = await configuration
    if (signal.aborted) return
    if (!publicSettings) throw new Error('Missing connection settings')
    const rows = result.items.filter(matchesGroup).map(redactManagedKey)
    preferredKeyId = undefined
    keys.value = preferred ? [preferred, ...rows.filter(row => row.id !== preferred.id)] : rows
    total.value = result.total
    pinnedId.value = preferred?.id ?? null
    requireReturnKey.value = !!returnId
    settings.value = publicSettings
    if (client.value === 'ccswitch' && !showSwitch.value) client.value = undefined
    if (returnId && !client.value) {
      client.value = firstManualClient(preferred?.group) ?? 'claude'
    }
    if (needsSubscription.value) void availableGroups.load(true)
    else if (publicSettings.subsite_id && !availableGroups.data.value && !availableGroups.loading.value) void availableGroups.load()
  } catch {
    if (signal.aborted) return
    keys.value = []
    keyError.value = true
  } finally {
    if (!signal.aborted) checkingKeys.value = false
  }
}

watch([client, selectedKeyId], () => {
  showManual.value = false
  ccClient.value = 'claude'
})
watch([authorized, () => auth.user?.id, () => auth.sessionIdentity, () => route.query.key, () => route.query.client, groupHint, modelHint, () => route.query.tool],
  ([ready, , , rawId, requested], previous) => {
    controller?.abort()
    availableGroups.reset()
    keys.value = []
    settings.value = null
    pinnedId.value = null
    requireReturnKey.value = false
    showManual.value = false
    page.value = 1
    search.value = ''
    searched.value = ''
    checkingKeys.value = false
    keyError.value = false
    total.value = 0
    client.value = CONNECT_CLIENTS.find(id => id === requested)
    const id = typeof rawId === 'string' && /^\d+$/.test(rawId) ? Number(rawId) : 0
    const changedAccount = previous?.[1] != null && previous[1] !== auth.user?.id
    preferredKeyId = !changedAccount && Number.isSafeInteger(id) && id > 0 ? id : undefined
    if (ready) void loadKeys()
  }, { immediate: true })
onUnmounted(() => controller?.abort())

function openManual() {
  if (selectedKey.value && isAvailable(selectedKey.value)) showManual.value = true
}
// Prepare the selected key before the click. Custom protocols must launch during
// the user gesture, and a previous key's model catalog must never be reused.
const { state, models, reload: retryQuick } = useSetupCatalog(() => {
  const key = selectedKey.value
  if (onPhone || client.value !== 'ccswitch' || !showSwitch.value || modelHint.value || !key?.group) return
  return { baseUrl: settings.value?.api_base_url || origin, apiKey: key.key, id: key.id, platform: key.group.platform }
})
const quickContext = computed(() => setupModelContext(selectedKey.value, models.value))
const quickProfile = computed(() => {
  const platform = selectedKey.value?.group?.platform
  if (state.value !== 'ready' || !platform) return
  const app = initialClient.value === 'grok' ? 'grokbuild' : initialClient.value
  return getCcSwitchApplicationProfiles(platform, settings.value?.ccs_import_config, quickContext.value)
    .find(profile => profile.app === app)
})
const checking = computed(() => state.value === 'idle' || state.value === 'loading')
const quickStatus = computed(() => {
  if (checking.value) return kc.value.modelsLoading
  if (state.value === 'error') return kc.value.modelsError
  if (quickProfile.value?.unavailableReason === 'protocol') return kc.value.protocolUnavailable
  if (!quickProfile.value?.modelOptions?.length || quickProfile.value.unavailableReason) return kc.value.modelsUnavailable
  return ''
})
const { attempt, launch } = useToolImport([selectedKey, initialClient, client, state])
function importKey() {
  const key = selectedKey.value
  const profile = quickProfile.value
  const site = settings.value
  if (quickStatus.value || !profile || !key || !site || !isAvailable(key) || client.value !== 'ccswitch' || !showSwitch.value || modelHint.value) return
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
  .key-row label { font-size: .9375rem; }
  .connect-more summary { width: 100%; }
}
</style>
