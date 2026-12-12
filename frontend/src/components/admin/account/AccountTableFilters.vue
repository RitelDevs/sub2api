<template>
  <div class="account-filter-fields" :class="{ 'directory-filters': compact }">
    <SearchInput :label="t('admin.accounts.searchAccounts')"
      :model-value="searchQuery"
      :placeholder="t('admin.accounts.searchAccounts')"
      class="account-search"
      @update:model-value="$emit('update:searchQuery', $event)"
      @search="!compact && $emit('change')"
    />
    <button v-if="compact" type="button" class="directory-filter-toggle" :aria-expanded="expanded" :aria-controls="extraFilterIds.join(' ')" @click="expanded = !expanded">
      <Icon name="filter" size="sm" aria-hidden="true" />{{ t('admin.accounts.directory.filters') }}<span v-if="applied">({{ applied }})</span>
    </button>
    <label v-show="!compact || expanded" :id="extraFilterIds[0]" data-field-role="filter" class="block min-w-0">
      <span class="sr-only">{{ t('admin.accounts.allPlatforms') }}</span>
      <Select :model-value="filters.platform" :aria-label="t('admin.accounts.allPlatforms')" class="account-filter" :options="pOpts" @update:model-value="updatePlatform" @change="$emit('change')" />
    </label>
    <label data-field-role="filter" class="account-status-filter block min-w-0">
      <span class="sr-only">{{ t('admin.accounts.allStatus') }}</span>
      <Select :model-value="filters.status" :aria-label="t('admin.accounts.allStatus')" class="account-filter" :options="sOpts" @update:model-value="updateStatus" @change="$emit('change')" />
    </label>
    <label v-show="!compact || expanded" :id="extraFilterIds[1]" data-field-role="filter" class="block min-w-0">
      <span class="sr-only">{{ t('admin.accounts.allTypes') }}</span>
      <Select :model-value="filters.type" :aria-label="t('admin.accounts.allTypes')" class="account-filter" :options="tOpts" @update:model-value="updateType" @change="$emit('change')" />
    </label>
    <label v-show="!compact || expanded" :id="extraFilterIds[2]" data-field-role="filter" class="block min-w-0">
      <span class="sr-only">{{ t('admin.accounts.allPrivacyModes') }}</span>
      <Select :model-value="filters.privacy_mode" :aria-label="t('admin.accounts.allPrivacyModes')" class="account-filter" :options="privacyOpts" @update:model-value="updatePrivacyMode" @change="$emit('change')" />
    </label>
    <label v-show="!compact || expanded" :id="extraFilterIds[3]" data-field-role="filter" class="block min-w-0">
      <span class="sr-only">{{ t('admin.accounts.allGroups') }}</span>
      <Select :model-value="filters.group" :aria-label="t('admin.accounts.allGroups')" class="account-filter" :options="gOpts" @update:model-value="updateGroup" @change="$emit('change')" />
    </label>
    <slot><TableToolbarTarget v-if="!compact" /></slot>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Icon from '@/components/icons/Icon.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import type { AdminGroup } from '@/types'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
const props = defineProps<{ searchQuery: string; filters: Record<string, any>; groups?: AdminGroup[]; compact?: boolean }>()
const expanded = ref(false)
const id = useId()
const secondaryFields = ['platform', 'type', 'privacy_mode', 'group'] as const
const extraFilterIds = secondaryFields.map(field => `${id}-${field}`)
const applied = computed(() => secondaryFields.filter(field => props.filters[field]).length)
const emit = defineEmits(['update:searchQuery', 'update:filters', 'change']); const { t } = useI18n()
const matchesAccountPlatform = (group: AdminGroup, platform: unknown) =>
  platform === 'gateway' ? !group.require_oauth_only : group.platform === platform
const updatePlatform = (value: string | number | boolean | null) => {
  const group = props.filters.group
  const groupMatchesPlatform = !value || !group || group === 'ungrouped' ||
    (props.groups || []).some(g => String(g.id) === String(group) && matchesAccountPlatform(g, value))
  emit('update:filters', { ...props.filters, platform: value, group: groupMatchesPlatform ? group : '' })
}
const updateType = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, type: value }) }
const updateStatus = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, status: value }) }
const updatePrivacyMode = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, privacy_mode: value }) }
const updateGroup = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, group: value }) }
const pOpts = computed(() => [{ value: '', label: t('admin.accounts.allPlatforms') }, ...CONCRETE_PLATFORM_OPTIONS, { value: 'gateway', label: 'Sub2API / New API' }])
const tOpts = computed(() => [{ value: '', label: t('admin.accounts.allTypes') }, { value: 'oauth', label: t('admin.accounts.oauthType') }, { value: 'setup-token', label: t('admin.accounts.setupToken') }, { value: 'apikey', label: t('admin.accounts.apiKey') }, { value: 'bedrock', label: 'AWS Bedrock' }, { value: 'gateway', label: 'Sub2API / New API' }])
const sOpts = computed(() => [{ value: '', label: t('admin.accounts.allStatus') }, { value: 'active', label: t('admin.accounts.status.active') }, { value: 'inactive', label: t('admin.accounts.status.inactive') }, { value: 'error', label: t('admin.accounts.status.error') }, { value: 'rate_limited', label: t('admin.accounts.status.rateLimited') }, { value: 'temp_unschedulable', label: t('admin.accounts.status.tempUnschedulable') }, { value: 'unschedulable', label: t('admin.accounts.status.unschedulable') }])
const privacyOpts = computed(() => [
  { value: '', label: t('admin.accounts.allPrivacyModes') },
  { value: '__unset__', label: t('admin.accounts.privacyUnset') },
  { value: 'training_off', label: 'Privacy' },
  { value: 'training_set_cf_blocked', label: 'CF' },
  { value: 'training_set_failed', label: 'Fail' }
])
const gOpts = computed(() => [
  { value: '', label: t('admin.accounts.allGroups') },
  { value: 'ungrouped', label: t('admin.accounts.ungroupedGroup') },
  ...(props.groups || [])
    .filter(g => !props.filters.platform || matchesAccountPlatform(g, props.filters.platform))
    .map(g => ({ value: String(g.id), label: g.name }))
])
</script>

<style scoped>
.account-filter-fields { display: flex; flex-wrap: wrap; align-items: flex-end; gap: .75rem 1rem; min-width: 0; width: 100%; }
.account-search { flex: 1 1 13rem; min-width: 11rem; max-width: 15rem; }
.account-filter { flex: 1 1 7.5rem; min-width: 7rem; max-width: 12rem; }
.directory-filter-toggle { display: inline-flex; align-items: center; gap: 7px; align-self: center; min-height: 44px; padding: 0 8px; border: 0; background: transparent; color: var(--console-muted); font: inherit; font-size: .875rem; cursor: pointer; }
.directory-filter-toggle:hover, .directory-filter-toggle[aria-expanded='true'] { color: var(--console-text); }
.directory-filters { align-items: center; }
.directory-filters .account-status-filter { order: -1; }
.directory-filters .account-search { order: -2; max-width: 21rem; }
@media (max-width: 767px) {
  .account-filter-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .account-search { grid-column: 1 / -1; }
  .account-search, .account-filter { min-width: 0; max-width: none; width: 100%; }
}
</style>
