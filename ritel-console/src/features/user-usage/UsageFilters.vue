<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import type { ModelUsage } from '@/components/user/usageAnalytics'
import { useConsoleDestination } from '@/navigation/consoleContext'
import { useAppStore } from '@/stores/app'
import type { UserErrorRequest } from '@/types'
import { COMMON_ERROR_STATUS_CODES, formatErrorStatusLabel } from '@/utils/errorBadges'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { containsApiKey } from '@/utils/maskApiKey'
import { errorCategories } from '@/utils/errorCategory'
import type { UsageFilterChange, UsagePeriod, UsageQuery } from './usageQuery'
import type { UsageOptions } from './useUsageOptions'

const props = defineProps<{
  query: UsageQuery
  options: UsageOptions
  busy: boolean
  ranking?: readonly ModelUsage[]
  rankingLoading?: boolean
  errorRows: readonly UserErrorRequest[]
}>()
const emit = defineEmits<{
  filter: [change: UsageFilterChange]
  period: [period: UsagePeriod]
  refresh: []
  reset: []
}>()
const { t } = useI18n()
const appStore = useAppStore()
const hasWrapped = useConsoleDestination('/usage/wrapped')
const filters = computed(() => props.query.filters)
const errors = computed(() => props.query.task === 'errors')
const guide = computed(() => props.query.task === 'api')
const keySelect = ref<InstanceType<typeof Select>>()
const modelSelect = ref<InstanceType<typeof Select>>()
const groupSelect = ref<InstanceType<typeof Select>>()
const apiKeyOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allApiKeys') }, ...props.options.keys,
])
const groupOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allGroups') },
  ...(props.options.groups ?? []).map(group => ({ value: group.id, label: group.name })),
])
const modelFilterFailed = computed(() => props.options.failures.some(item => item.field === 'model'))
const modelOptions = computed<SelectOption[]>(() => {
  // Failure search accepts arbitrary fragments, including models on later pages.
  const names = new Set(errors.value ? props.errorRows.map(row => row.model)
    : props.options.modelNames ?? props.ranking?.map(row => row.model))
  if (filters.value.model) names.add(filters.value.model)
  return [
    ...(errors.value ? [] : [{ value: null, label: t('admin.usage.allModels') }]),
    ...Array.from(names).filter(model => model && !containsApiKey(model)).sort().map(model => ({ value: model, label: model })),
  ]
})
const categories = computed<SelectOption[]>(() => [
  { value: '', label: t('usage.errors.allCategories') },
  ...errorCategories.map(value => ({ value, label: t('usage.errors.categories.' + value) })),
])
const statuses = computed<SelectOption[]>(() => {
  const codes = new Set(COMMON_ERROR_STATUS_CODES)
  if (props.query.status_code && props.query.status_code !== 200) codes.add(props.query.status_code)
  return [
    { value: null, label: t('usage.errors.allStatuses') },
    { value: 200, label: t('usage.errors.http200StreamFailure') },
    ...Array.from(codes, value => ({ value, label: formatErrorStatusLabel(value, t) })),
  ]
})

// Native option values come back as strings. Resolve them against the typed
// choices so that balance billing (0), false and clearing are distinct.
type Field = 'billing_type' | 'billing_mode' | 'request_type' | 'native_compaction_v2'
function field<K extends Field>(key: K, label: string, choices: [UsageFilterChange[K] | null, string][]) {
  return {
    key, label: t(label), value: filters.value[key],
    options: choices.map(([value, name]) => ({ value, label: t(name) })),
    select(event: Event) {
      const raw = (event.target as HTMLSelectElement).value
      const value = choices.find(([value]) => String(value ?? '') === raw)?.[0]
      if (value !== undefined) emit('filter', { [key]: key === 'request_type' && value == null ? undefined : value })
    },
  }
}
const fields = computed(() => [
  ...(resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription) ? [
    field('billing_type', 'admin.usage.billingType', [
      [null, 'admin.usage.allBillingTypes'], [0, 'admin.usage.billingTypeBalance'], [1, 'admin.usage.billingTypeSubscription'],
    ]),
  ] : []),
  field('billing_mode', 'admin.usage.billingMode', [
    [null, 'admin.usage.allBillingModes'], ['token', 'admin.usage.billingModeToken'], ['per_request', 'admin.usage.billingModePerRequest'],
    ['image', 'admin.usage.billingModeImage'], ['video', 'admin.usage.billingModeVideo'],
  ]),
  field('request_type', 'usage.type', [
    [null, 'admin.usage.allTypes'], ['ws_v2', 'usage.ws'], ['live', 'usage.live'], ['stream', 'usage.stream'], ['sync', 'usage.sync'],
  ]),
  field('native_compaction_v2', 'usage.compactionFilter', [
    [null, 'usage.allCompactionTypes'], [true, 'usage.compactionOnly'], [false, 'usage.personal.withoutCompaction'],
  ]),
])
const applied = computed(() => {
  const { api_key_id, model, group_id } = filters.value
  const chips: { key: string; label: string; clear: UsageFilterChange }[] = []
  if (api_key_id) chips.push({ key: 'key', label: props.options.keyLabel, clear: { api_key_id: undefined } })
  if (model) chips.push({ key: 'model', label: model, clear: { model: undefined } })
  if (errors.value) {
    const { category, status_code } = props.query
    if (category) chips.push({ key: 'category', label: t('usage.errors.categories.' + category), clear: { category: '' } })
    if (status_code) chips.push({ key: 'status', label: `HTTP ${status_code}`, clear: { status_code: null } })
  } else {
    if (group_id) chips.push({ key: 'group', label: props.options.groups?.find(g => g.id === group_id)?.name || `#${group_id}`, clear: { group_id: undefined } })
    for (const { key, value, options } of fields.value) {
      const choice = options.find(option => option.value === value)
      if (value != null && choice) chips.push({ key, label: choice.label, clear: { [key]: key === 'request_type' ? undefined : null } })
    }
  }
  return chips
})
const initialAdvanced = !errors.value && fields.value.some(item => item.value != null)
function retryOptions(event: MouseEvent) {
  const failed = props.options.failures[0]?.field
  props.options.retry()
  if (event.detail === 0 && failed) {
    const target = { key: keySelect, group: groupSelect, model: modelSelect }[failed]
    void nextTick(() => target.value?.focus?.())
  }
}
</script>

<template>
  <div class="usage-filters">
    <FilterBar :submittable="false" :expanded="initialAdvanced" @reset="emit('reset')">
      <slot name="tasks" />
      <DateRangePicker v-if="!guide" class="usage-window" :class="{ 'is-custom': !query.preset }" :aria-label="t('admin.dashboard.timeRange')"
        enable-time rolling24-hours :preset="query.preset" :start-date="query.start" :end-date="query.end" @change="emit('period', $event)" />
      <template v-if="!guide" #more>
        <label>{{ t('usage.apiKeyFilter') }}
          <Select ref="keySelect" :model-value="filters.api_key_id" :aria-label="t('usage.apiKeyFilter')" :placeholder="options.keyLabel || apiKeyOptions[0].label"
            :options="apiKeyOptions" :loading="options.keysLoading" searchable @open="options.openKeys" @close="options.closeKeys"
            @update:model-value="emit('filter', { api_key_id: $event })" />
        </label>
        <label>{{ t('usage.model') }}
          <Select ref="modelSelect" :aria-label="t('usage.model')" :model-value="filters.model" :options="modelOptions" searchable :creatable="errors" :clearable="errors"
            :placeholder="filters.model || t('admin.usage.allModels')" :loading="rankingLoading || options.modelsLoading"
            :disabled="!errors && modelFilterFailed && modelOptions.length === 1" @open="options.openModels" @close="options.closeModels"
            @update:model-value="emit('filter', { model: $event })" />
        </label>
        <template v-if="errors">
          <label>{{ t('usage.errors.category') }}
            <Select :aria-label="t('usage.errors.category')" :model-value="query.category" searchable
              :options="categories" @update:model-value="emit('filter', { category: $event })" />
          </label>
          <label>{{ t('usage.errors.status') }}
            <Select :aria-label="t('usage.errors.status')" :model-value="query.status_code" searchable
              :options="statuses" @update:model-value="emit('filter', { status_code: $event })" />
          </label>
        </template>
        <template v-else>
          <label>{{ t('admin.usage.group') }}
            <Select ref="groupSelect" :aria-label="t('admin.usage.group')" :model-value="filters.group_id" searchable
              :placeholder="filters.group_id ? `#${filters.group_id}` : t('admin.usage.allGroups')" :options="groupOptions" :loading="options.groupsLoading"
              @open="options.loadGroups" @update:model-value="emit('filter', { group_id: $event })" />
          </label>
          <label v-for="item in fields" :key="item.key">{{ item.label }}
            <select class="input" :name="item.key" :aria-label="item.label" :value="String(item.value ?? '')" @change="item.select">
              <option v-for="option in item.options" :key="String(option.value)" :value="String(option.value ?? '')">{{ option.label }}</option>
            </select>
          </label>
        </template>
        <slot name="sort" />
      </template>
      <template v-if="!guide" #tools>
        <RefreshButton :spinning="busy" :disabled="busy" @click="emit('refresh')" />
        <slot :has-wrapped="hasWrapped" />
      </template>
    </FilterBar>
    <div v-if="!guide && applied.length" class="filter-controls" role="group" :aria-label="t('common.filter')">
      <button v-for="chip in applied" :key="chip.key" type="button" class="chip" data-on="true" :data-filter="chip.key"
        :aria-label="`${t('common.clear')} · ${chip.label}`" @click="emit('filter', chip.clear)">
        <span>{{ chip.label }}</span><Icon name="x" size="sm" aria-hidden="true" />
      </button>
      <button type="button" class="btn btn-ghost btn-sm" @click="emit('reset')">{{ t('common.reset') }}</button>
    </div>
    <div v-if="!guide && options.failures.length" class="usage-filter-failure" role="alert">
      <span v-for="failure in options.failures" :key="failure.field">{{ t(failure.message) }}</span>
      <button type="button" class="btn btn-sm btn-secondary" @click.stop="retryOptions">{{ t('common.retry') }}</button>
    </div>
  </div>
</template>

<style scoped>
.usage-filters { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.usage-filters :deep(.filter-bar-tools) { margin-left: 0; }
.usage-filters :deep(.filter-bar-panel label > *) { min-width: 0; }
.usage-filters :deep(.filter-bar:has(.filter-bar-toggle[aria-expanded='true']) + .filter-controls) { display: none; }
.usage-window { min-width: 0; max-width: 100%; }
.usage-window.is-custom { max-width: min(100%, 24rem); }
.chip { max-width: 100%; white-space: normal; text-align: start; overflow-wrap: anywhere; }
.chip svg { flex: none; }
.usage-filter-failure { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 8px 10px 8px 20px; border-radius: 24px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
@media (max-width: 767px) {
  .usage-window { flex: 1 1 114px; }
  .usage-window :deep(.date-picker-trigger) { gap: 5px; padding-inline: 10px; font-size: .9375rem; }
  .usage-window.is-custom { flex-basis: 100%; }
  .usage-filters :deep(.filter-bar-toggle) { min-height: 44px; padding-inline: 14px; }
  .usage-filters :deep(.filter-bar-tools) { margin-left: auto; }
  .usage-filters :deep(.btn-icon) { width: 44px; height: 44px; min-height: 44px; }
}
@media (max-width: 379px) {
  .usage-filters :deep(.filter-bar-toggle) { padding-inline: 10px; font-size: .875rem; }
  .usage-filters :deep(.filter-bar-toggle svg), .usage-window :deep(.date-picker-icon) { display: none; }
}
</style>
