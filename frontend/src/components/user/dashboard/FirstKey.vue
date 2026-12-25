<template>
  <div class="first-key">
    <p v-if="groupsLoading" class="py-4 text-ink-muted" role="status">{{ copy.loading }}</p>
    <div v-else-if="groupsError" class="flex flex-wrap items-center gap-3 py-4" role="alert">
      <span>{{ copy.loadFailed }}</span><button type="button" class="btn btn-secondary btn-sm" @click="emit('retryGroups')">{{ copy.retry }}</button>
    </div>
    <template v-else-if="platformGroups.length">
      <component :is="section.secondary ? 'details' : 'div'" v-for="section in sections" :key="section.key" class="first-options">
        <summary v-if="section.secondary">{{ copy.quickStart }}</summary>
        <div class="segmented">
          <button v-for="group in section.items" :key="platformBucket(group.platform)" type="button" class="segmented-row" :data-platform="platformBucket(group.platform)" :disabled="creating !== null || creationUnknown" @click="createKey(group)">
            <BrandShape v-bind="markFor(platformBucket(group.platform))" :size="36"><PlatformIcon :platform="platformIcon(group.platform)" size="md" /></BrandShape>
            <span class="flex-1 text-left font-semibold">{{ clientFor(group) || creationLabel(group.platform) }}</span>
            <span class="key-action"><span v-if="creating === group.platform" role="status">{{ copy.creating }}</span><span v-else>{{ copy.createKey }}</span><Icon name="arrowRight" size="sm" aria-hidden="true" /></span>
          </button>
        </div>
      </component>
      <router-link v-if="!creationUnknown && !creating" class="btn btn-ghost mt-2" to="/connect">{{ copy.quickHint }} <Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
    </template>
    <p v-else class="py-4 text-ink-muted">{{ copy.noGroups }}</p>
    <p v-if="createError" class="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">{{ creationUnknown ? copy.createUnknown : copy.createFailed }} <router-link v-if="creationUnknown" to="/keys" class="font-semibold underline">{{ copy.manageKeys }}</router-link></p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { quickKeyPlatformBucket, selectQuickKeyGroups } from '@/utils/quickKeyGroups'
import { GROUP_PLATFORM_OPTIONS } from '@/constants/platforms'
import { keysAPI } from '@/api/keys'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { ApiKey, Group, GroupPlatform } from '@/types'
import { useOverviewCopy } from './overviewCopy'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import { APPLICATIONS, quickClient } from '@/data/connectHub'

const props = defineProps<{ groups: Group[]; groupsLoading: boolean; groupsError: boolean }>()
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
  return client && APPLICATIONS[client]
}
const platformIcon = (platform: GroupPlatform): GroupPlatform => platformBucket(platform) === 'domestic' ? 'deepseek' : platform
const creationLabel = (platform: GroupPlatform) => platformBucket(platform) === 'domestic' ? copy.value.domestic : platformLabel(platform)
// Defaults only select from the permission-filtered group list.
const platformGroups = computed(() => selectQuickKeyGroups(props.groups, appStore.cachedPublicSettings?.quick_key_default_groups))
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
  if (creating.value || creationUnknown.value || !authStore.user || props.groupsLoading || props.groupsError) return
  if (!props.groups.some(current => current.id === group.id && current.status === 'active')) return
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
.first-key { width: 100%; }
.first-options summary { min-height: 44px; margin-top: 8px; padding-inline: 14px; font-weight: 600; }
.first-key .segmented-row { width: 100%; gap: 12px; background: var(--ritel-surface-1); }
.key-action { display: flex; align-items: center; gap: 6px; color: var(--ritel-primary); font-weight: 600; font-size: .9375rem; }
.first-key .segmented-row:hover { background: var(--ritel-surface-2); }
@media (max-width: 480px) {
  .first-key .segmented-row { padding: 12px; gap: 8px; }
  .key-action { font-size: .875rem; }
}
</style>
