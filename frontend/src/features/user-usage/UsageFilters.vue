<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import { usageWords, type ModelUsage } from '@/components/user/usageAnalytics'
import { useAppStore } from '@/stores/app'
import type { UserErrorRequest } from '@/types'
import { COMMON_ERROR_STATUS_CODES, formatErrorStatusLabel } from '@/utils/errorBadges'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { errorCategories } from '@/views/user/usageLocation'
import type { Granularity, UsageFilterChange, UsagePeriod, UsageQuery } from './usageQuery'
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
  granularity: [value: Granularity]
  refresh: []
  reset: []
}>()
const { t, locale } = useI18n()
const appStore = useAppStore()
const words = computed(() => usageWords(locale?.value ?? 'en'))
const filters = computed(() => props.query.filters)
const errors = computed(() => props.query.task === 'errors')
const keySelect = ref<InstanceType<typeof Select>>()
const modelSelect = ref<InstanceType<typeof Select>>()
const groupSelect = ref<InstanceType<typeof Select>>()
function onToggle(event: Event) {
  if (event.currentTarget instanceof HTMLDetailsElement) props.options.toggleAdvanced(event.currentTarget.open)
}

const apiKeyOptions = computed<SelectOption[]>(() => [
  { value: null, label: t(errors.value ? 'usage.errors.allKeys' : 'usage.allApiKeys') },
  ...props.options.keys,
])
const groupOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allGroups') },
  ...(props.options.groups ?? []).map(group => ({ value: group.id, label: group.name })),
])
const modelFilterFailed = computed(() => props.options.failures.some(item => item.field === 'model'))
const modelOptions = computed<SelectOption[]>(() => {
  const names = new Set(props.options.modelNames ?? props.ranking?.map(row => row.model))
  if (filters.value.model) names.add(filters.value.model)
  return [
    { value: null, label: t('admin.usage.allModels') },
    ...Array.from(names).filter(Boolean).sort().map(model => ({ value: model, label: model })),
  ]
})
// Error search also accepts arbitrary model fragments, including models on later pages.
const errorModelOptions = computed(() => Array.from(new Set(props.errorRows.map(row => row.model).filter(Boolean)))
  .map(model => ({ value: model, label: model })))
const errorCategoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('usage.errors.allCategories') },
  ...errorCategories.map((c) => ({ value: c, label: t('usage.errors.categories.' + c) })),
])

// 后端 status_code 过滤对全量生效,若只列当前页出现过的码,用户就选不到仅在后续页的码。
const errorStatusOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allStatuses') },
  { value: 200, label: t('usage.errors.http200StreamFailure') },
  ...COMMON_ERROR_STATUS_CODES.map((c) => ({ value: c, label: formatErrorStatusLabel(c, t) })),
])

const granularityOptions = computed<SelectOption[]>(() => [
  { value: 'day', label: t('admin.dashboard.day') },
  { value: 'hour', label: t('admin.dashboard.hour') },
])
const requestTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'ws_v2', label: t('usage.ws') },
  { value: 'live', label: t('usage.live') },
  { value: 'stream', label: t('usage.stream') },
  { value: 'sync', label: t('usage.sync') },
])
const compactionOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allCompactionTypes') },
  { value: true, label: t('usage.compactionOnly') },
])
// 订阅功能关闭后只剩余额计费，「计费类型」筛选（余额/订阅）失去意义，整块隐藏。
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))
const billingTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingTypes') },
  { value: 0, label: t('admin.usage.billingTypeBalance') },
  { value: 1, label: t('admin.usage.billingTypeSubscription') },
])
const billingModeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingModes') },
  { value: 'token', label: t('admin.usage.billingModeToken') },
  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
  { value: 'image', label: t('admin.usage.billingModeImage') },
  { value: 'video', label: t('admin.usage.billingModeVideo') },
])

function retryOptions(event: MouseEvent) {
  const field = props.options.failures[0]?.field
  props.options.retry()
  // The retry button removes itself. Keyboard users return to the first failed field.
  if (event.detail === 0 && field) {
    const target = { key: keySelect, group: groupSelect, model: modelSelect }[field]
    void nextTick(() => target.value?.focus?.())
  }
}
</script>

<template>
  <div class="usage-filters">
    <div class="filter-controls" role="group" :aria-label="t('common.filter')">
      <DateRangePicker class="usage-chip is-set" :class="{ 'usage-window': !query.preset }" data-field-role="filter" :aria-label="t('admin.dashboard.timeRange')"
        enable-time rolling24-hours :preset="query.preset" :start-date="query.start" :end-date="query.end" @change="emit('period', $event)" />
      <Select ref="keySelect" class="usage-chip" :class="{ 'is-set': filters.api_key_id }" :model-value="filters.api_key_id"
        :aria-label="t(errors ? 'usage.errors.keyName' : 'usage.apiKeyFilter')" :placeholder="options.keyLabel || apiKeyOptions[0].label"
        :options="apiKeyOptions" :loading="options.keysLoading" searchable @open="options.openKeys" @close="options.closeKeys"
        @update:model-value="emit('filter', { api_key_id: $event })" />
      <template v-if="errors">
        <Select class="usage-chip" :class="{ 'is-set': filters.model }" :aria-label="t('usage.errors.model')" :model-value="filters.model"
          :options="errorModelOptions" searchable creatable clearable :placeholder="t('admin.usage.allModels')"
          @update:model-value="emit('filter', { model: $event })" />
        <Select class="usage-chip" :class="{ 'is-set': query.category }" :aria-label="t('usage.errors.category')" :model-value="query.category"
          :options="errorCategoryOptions" @update:model-value="emit('filter', { category: $event })" />
        <Select class="usage-chip" :class="{ 'is-set': query.status_code }" :aria-label="t('usage.errors.status')" :model-value="query.status_code"
          :options="errorStatusOptions" @update:model-value="emit('filter', { status_code: $event })" />
      </template>
      <template v-else>
        <Select ref="modelSelect" class="usage-chip" :class="{ 'is-set': filters.model }" :aria-label="t('usage.model')" :model-value="filters.model"
          :placeholder="filters.model || t('admin.usage.allModels')" :options="modelOptions" searchable
          :loading="rankingLoading || options.modelsLoading" :disabled="modelFilterFailed && modelOptions.length === 1"
          @open="options.openModels" @close="options.closeModels" @update:model-value="emit('filter', { model: $event })" />
        <Select ref="groupSelect" class="usage-chip" :class="{ 'is-set': filters.group_id }" :aria-label="t('admin.usage.group')" :model-value="filters.group_id"
          :placeholder="filters.group_id ? `#${filters.group_id}` : t('admin.usage.allGroups')" :options="groupOptions" :loading="options.groupsLoading" searchable
          @open="options.loadGroups" @update:model-value="emit('filter', { group_id: $event })" />
        <details class="usage-advanced" :open="options.expanded" @toggle="onToggle">
          <summary class="chip" :data-on="options.advancedCount > 0">
            {{ words.moreFilters }}<template v-if="options.advancedCount"> {{ options.advancedCount }}</template>
          </summary>
          <div class="filter-controls">
            <Select class="usage-chip" :class="{ 'is-set': filters.request_type }" :aria-label="t('usage.type')" :model-value="filters.request_type"
              :placeholder="t('admin.usage.allTypes')" :options="requestTypeOptions" @update:model-value="emit('filter', { request_type: $event })" />
            <Select class="usage-chip" :class="{ 'is-set': filters.native_compaction_v2 != null }" :aria-label="t('usage.compactionFilter')"
              :model-value="filters.native_compaction_v2" :options="compactionOptions" @update:model-value="emit('filter', { native_compaction_v2: $event })" />
            <Select v-if="subscriptionFeatureEnabled" class="usage-chip" :class="{ 'is-set': filters.billing_type != null }" :aria-label="t('admin.usage.billingType')"
              :model-value="filters.billing_type" :options="billingTypeOptions" @update:model-value="emit('filter', { billing_type: $event })" />
            <Select class="usage-chip" :class="{ 'is-set': filters.billing_mode }" :aria-label="t('admin.usage.billingMode')"
              :model-value="filters.billing_mode" :options="billingModeOptions" @update:model-value="emit('filter', { billing_mode: $event })" />
            <Select v-if="query.task === 'analysis'" class="usage-chip" :aria-label="t('admin.dashboard.granularity')"
              :model-value="query.granularity" :options="granularityOptions" @update:model-value="emit('granularity', $event)" />
          </div>
        </details>
      </template>
      <div class="usage-filter-actions">
        <RefreshButton class="btn-sm" :spinning="busy" :disabled="busy" @click="emit('refresh')" />
        <button type="button" class="btn btn-sm btn-ghost" @click="emit('reset')">{{ t('common.reset') }}</button>
      </div>
      <slot />
    </div>
    <div v-if="options.failures.length" class="usage-filter-failure" role="alert">
      <span v-for="failure in options.failures" :key="failure.field">{{ t(failure.message) }}</span>
      <button type="button" class="btn btn-sm btn-secondary" @click.stop="retryOptions">{{ t('common.retry') }}</button>
    </div>
  </div>
</template>

<style scoped>
.usage-advanced { display: contents; }
.usage-advanced::details-content { order: 1; flex-basis: 100%; min-width: 0; }
.usage-advanced:not([open])::details-content { display: none; }
.usage-filters { display: grid; gap: 8px; }
.usage-chip { width: auto; max-width: min(260px, 100%); }
.usage-filters :deep(.usage-chip.is-set :is(.select-trigger, .date-picker-trigger)) { border-radius: 22px; background-color: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.usage-filter-actions .btn-icon { padding: 0; }
.usage-filter-actions { display: flex; align-items: center; gap: 2px; }
.usage-filter-failure { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 8px 10px 8px 20px; border-radius: 24px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
@media (max-width: 767px) {
  .usage-filter-actions .btn { min-height: 44px; min-width: 44px; }
  .usage-chip { max-width: 100%; flex: 1 1 calc(50% - 8px); }
  .usage-chip.usage-window { flex-basis: 100%; }
}
</style>
