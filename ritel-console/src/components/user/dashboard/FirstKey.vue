<template>
  <section class="card first-key" :class="{ onboarding }" aria-labelledby="start-title" :data-testid="onboarding ? 'start-using' : undefined">
    <header>
      <BrandShape shape="cookie9" tone="solid" :size="48" aria-hidden="true"><Icon name="key" size="lg" /></BrandShape>
      <AppHeading id="start-title" as="h2" variant="section">{{ copy.createKey }}</AppHeading>
      <router-link v-if="canNavigate" :inert="!!creating" class="btn btn-ghost btn-sm" to="/connect">{{ copy.quickHint }} <Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
    </header>
    <p v-if="groupsLoading" class="py-4 text-ink-muted" role="status">{{ copy.loading }}</p>
    <div v-else-if="groupsError" class="flex flex-wrap items-center gap-3 py-4" role="alert">
      <span>{{ copy.loadFailed }}</span><button type="button" class="btn btn-secondary btn-sm" @click="emit('retryGroups')">{{ copy.retry }}</button>
    </div>
    <template v-else-if="platformGroups.length">
      <component :is="section.secondary ? 'details' : 'div'" v-for="section in sections" :key="section.key" class="first-options">
        <summary v-if="section.secondary">{{ copy.quickStart }}</summary>
        <div class="segmented">
          <button v-for="group in section.items" :key="platformBucket(group.platform)" type="button" class="segmented-row"
            :data-platform="platformBucket(group.platform)" :aria-label="`${copy.createKey} · ${labelFor(group)}`" aria-haspopup="dialog"
            :disabled="creating !== null || creationUnknown" @click="createKey(group)">
            <BrandShape v-bind="markFor(platformBucket(group.platform))" :size="36" aria-hidden="true"><PlatformIcon :platform="platformIcon(group.platform)" size="md" /></BrandShape>
            <span class="flex-1 text-left font-semibold">{{ labelFor(group) }}</span>
            <span v-if="creating === group.platform" role="status">{{ copy.creating }}</span>
            <Icon v-else name="plus" class="key-action" aria-hidden="true" />
          </button>
        </div>
      </component>
    </template>
    <p v-else class="py-4 text-ink-muted">{{ copy.noGroups }}</p>
    <p v-if="createError" class="input-error-text" role="alert">{{ creationUnknown ? copy.createUnknown : copy.createFailed }} <router-link v-if="creationUnknown && hasKeys" to="/keys" class="font-semibold underline">{{ copy.manageKeys }}</router-link></p>
  </section>
  <nav v-if="tools.length" :inert="!!creating" class="card setup-tools" aria-labelledby="setup-tools-title">
    <AppHeading id="setup-tools-title" as="h2" variant="section">{{ copy.setupTools }}</AppHeading>
    <div class="segmented">
      <router-link v-for="tool in tools" :key="tool" :to="{ path: '/connect', query: { client: tool } }" class="segmented-row is-interactive">
        <SetupToolIcon :tool="tool" />
        <strong>{{ clientName(tool) }}</strong>
        <StatusBadge v-if="tool === 'magpie'" status="recommended" tone="primary" :label="copy.recommended" />
        <Icon name="arrowRight" size="sm" class="ml-auto shrink-0" aria-hidden="true" />
      </router-link>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import SetupToolIcon from '@/components/keys/SetupToolIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { quickKeyPlatformBucket, selectQuickKeyGroups } from '@/utils/quickKeyGroups'
import { GROUP_PLATFORM_OPTIONS } from '@/constants/platforms'
import { keysAPI } from '@/api/keys'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useConsoleDestination } from '@/navigation/consoleContext'
import type { ApiKey, Group, GroupPlatform } from '@/types'
import { useOverviewCopy } from './overviewCopy'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import { APPLICATIONS, MAIN_CLIENTS, clientName, offersCcSwitch, quickClient, supportsConnectClient } from '@/data/connectHub'

const props = defineProps<{ onboarding: boolean; groups: Group[]; groupsLoading: boolean; groupsError: boolean }>()
const emit = defineEmits<{ retryGroups: []; created: [key: ApiKey] }>()
const copy = useOverviewCopy()
const appStore = useAppStore()
const authStore = useAuthStore()
const creating = ref<string | null>(null)
const createError = ref(false)
const creationUnknown = ref(false)
const platformBucket = quickKeyPlatformBucket
function clientFor(group: Group) {
  const client = quickClient(group.platform)
  return client && supportsConnectClient({ group }, client) && APPLICATIONS[client]
}
const labelFor = (group: Group) => clientFor(group) || creationLabel(group.platform)
const platformIcon = (platform: GroupPlatform): GroupPlatform => platformBucket(platform) === 'domestic' ? 'deepseek' : platform
const creationLabel = (platform: GroupPlatform) => platformBucket(platform) === 'domestic' ? copy.value.domestic : platformLabel(platform)
// Defaults only select from the permission-filtered group list.
const platformGroups = computed(() => selectQuickKeyGroups(props.groups, appStore.cachedPublicSettings?.quick_key_default_groups))
const hasKeys = useConsoleDestination('/keys', true)
const hasConnect = useConsoleDestination('/connect', true)
const canNavigate = computed(() => hasConnect.value && !props.groupsLoading && !props.groupsError && !creationUnknown.value &&
  platformGroups.value.some(group => group.platform !== 'typesafe'))
const tools = computed(() => {
  if (!props.onboarding || !canNavigate.value) return []
  const settings = appStore.cachedPublicSettings
  return MAIN_CLIENTS.filter(tool => {
    if (tool === 'ccswitch' && !offersCcSwitch(settings)) return false
    return props.groups.some(group => group.status === 'active' && supportsConnectClient({ group }, tool))
  })
})
const sections = computed(() => {
  const apps = platformGroups.value.filter(clientFor)
  const other = platformGroups.value.filter(group => !clientFor(group))
  return [
    { key: 'apps', items: apps, secondary: false },
    { key: 'models', items: other, secondary: apps.length > 0 },
  ].filter(section => section.items.length)
})
const platformLabel = (platform?: string) => GROUP_PLATFORM_OPTIONS.find(option => option.value === platform)?.label ?? platform ?? '—'
let generation = 0
let alive = true
watch([() => authStore.user?.id, () => authStore.sessionIdentity, () => Boolean(authStore.token)], () => {
  generation++
  creating.value = null
  createError.value = false
  creationUnknown.value = false
}, { flush: 'sync' })
onBeforeUnmount(() => { alive = false; generation++ })
async function createKey(group: Group) {
  if (creating.value || creationUnknown.value || props.groupsLoading || props.groupsError) return
  if (!authStore.user || !authStore.isAuthenticated || authStore.isSessionPending) return
  if (!platformGroups.value.includes(group)) return
  const owner = generation
  creating.value = group.platform
  createError.value = false
  try {
    const key = await keysAPI.create(`${creationLabel(group.platform)} Key`, group.id)
    if (!alive || owner !== generation) return
    emit('created', { ...key, group: key.group ?? group })
  } catch (error: unknown) {
    if (!alive || owner !== generation) return
    createError.value = true
    const failure = error as { status?: number; response?: { status?: number } }
    const status = failure?.status ?? failure?.response?.status
    creationUnknown.value = !status || status >= 500
  } finally {
    if (alive && owner === generation) creating.value = null
  }
}
</script>

<style scoped>
.first-key, .setup-tools { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); align-self: stretch; align-content: center; gap: 12px; padding: 22px 24px; }
.first-key { grid-area: keys; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.first-key.onboarding { grid-area: start; padding: clamp(20px, 3vw, 36px); }
.first-key header { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.first-key.onboarding h2 { font-size: clamp(1.5rem, 2.1vw, 2rem); }
.first-key header a { margin-left: auto; min-height: 44px; }
.first-options summary { padding-inline-start: 14px; font-weight: 600; }
.first-key .segmented-row { gap: 12px; background: var(--ritel-surface-1); overflow-wrap: anywhere; }
.key-action { flex: none; color: var(--ritel-primary); }
.setup-tools { grid-area: tools; }
.setup-tools .segmented-row { gap: 10px; padding-inline: 14px; }
.setup-tools .tool-icon { width: 40px; height: 40px; }
.setup-tools strong { font-weight: 600; }
@media (hover: hover) {
  .first-key .segmented-row:hover { background: var(--ritel-surface-2); }
}
.segmented-row:active { border-radius: var(--ritel-radius-control); }
@media (max-width: 1140px) {
  .setup-tools .segmented-row { gap: 6px; padding-inline: 10px; }
}
@media (max-width: 760px) {
  .first-key, .first-key.onboarding, .setup-tools { gap: 8px; padding: 16px 20px; }
  .first-key header { gap: 4px; }
  .first-key header .brand-shape { display: none; }
  .first-key header a { padding-inline: 6px; gap: 4px; }
  .first-key .segmented-row { padding: 8px 12px; gap: 8px; min-height: 52px; }
  .first-options summary { padding-inline-start: 12px; }
  .setup-tools h2 { font-size: 1.125rem; }
  .setup-tools .segmented { display: flex; flex-wrap: wrap; gap: 6px; }
  .setup-tools .segmented-row { flex: 1 0 max-content; max-width: 100%; min-height: 54px; border-radius: var(--ritel-radius-tile); justify-content: center; padding: 8px; }
  .setup-tools .segmented-row > svg { display: none; }
  .setup-tools .tool-icon { width: 30px; height: 30px; }
  .setup-tools .badge { padding-inline: 6px; }
  .setup-tools .segmented-row:active { border-radius: var(--ritel-radius-control); }
}
</style>
