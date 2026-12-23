<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatDateTimeLocalInput } from '@/utils/format'

const props = defineProps<{
  platform: string
  groupId: number | null
  timeRange: string
  customStartTime?: string | null
  customEndTime?: string | null
}>()
const emit = defineEmits<{
  platform: [value: string]
  group: [value: number | null]
  range: [value: string]
  custom: [start: string, end: string]
}>()
const { t } = useI18n()
const id = useId()
const groupInput = ref<InstanceType<typeof Select> | null>(null)
const platforms = computed(() => [{ value: '', label: t('common.all') }, ...CONCRETE_PLATFORM_OPTIONS])
const { data: groups, load, loading, error } = useDashboardRequest(signal => adminAPI.groups.getAll(undefined, signal))
onMounted(() => load())

function retryGroups() {
  groupInput.value?.focus()
  void load()
}

const groupOptions = computed(() => [
  { value: null, label: t('common.all') },
  ...(groups.value ?? [])
    .filter(group => !props.platform || group.platform === props.platform)
    .map(group => ({ value: group.id, label: group.name }))
])

// A platform can change while the group catalogue is still loading.
watch([() => props.platform, groups], ([platform, list]) => {
  if (!platform || props.groupId == null) return
  const selected = list?.find(group => group.id === props.groupId)
  if (selected && selected.platform !== platform) emit('group', null)
})

function changeGroup(value: SelectOption['value']) {
  const group = typeof value === 'string' ? Number.parseInt(value, 10) : value
  emit('group', typeof group === 'number' && Number.isFinite(group) && group > 0 ? group : null)
}

const ranges = computed(() => ['5m', '30m', '1h', '6h', '24h', 'custom'].map(value => ({
  value, label: t(`admin.ops.timeRange.${value}`)
})))
const savedRange = computed(() => props.timeRange === 'custom' && props.customStartTime && props.customEndTime
  ? `${formatTimestamp(props.customStartTime)} ~ ${formatTimestamp(props.customEndTime)}`
  : '')
const draft = ref<{ start: string; end: string } | null>(null)
const valid = computed(() => !!draft.value && Date.parse(draft.value.start) < Date.parse(draft.value.end))

function changeRange(value: SelectOption['value']) {
  if (value !== 'custom') {
    emit('range', String(value || '1h'))
    return
  }
  const end = props.customEndTime ? Date.parse(props.customEndTime) : Date.now()
  const start = props.customStartTime ? Date.parse(props.customStartTime) : end - 3_600_000
  draft.value = { start: formatDateTimeLocalInput(start / 1000), end: formatDateTimeLocalInput(end / 1000) }
}

function confirmRange() {
  if (!draft.value || !valid.value) return
  emit('custom', new Date(draft.value.start).toISOString(), new Date(draft.value.end).toISOString())
  draft.value = null
}
</script>

<template>
  <div class="ops-filters" data-field-role="filter" role="group" :aria-label="t('common.filter')">
    <div class="filter-field">
      <label :id="`${id}-platform-label`" :for="`${id}-platform`">{{ t('admin.usage.platform') }}</label>
      <Select
        :id="`${id}-platform`" :aria-labelledby="`${id}-platform-label ${id}-platform`"
        :model-value="platform" :options="platforms" @update:model-value="emit('platform', String($event || ''))"
      />
    </div>
    <div class="filter-field">
      <label :id="`${id}-group-label`" :for="`${id}-group`">{{ t('admin.usage.group') }}</label>
      <Select
        ref="groupInput" :id="`${id}-group`" :aria-labelledby="`${id}-group-label ${id}-group`"
        :model-value="groupId" :options="groupOptions" :loading="loading" @update:model-value="changeGroup"
      />
    </div>
    <div class="filter-field range-field">
      <label :id="`${id}-range-label`" :for="`${id}-range`">{{ t('admin.dashboard.timeRange') }}</label>
      <Select
        :id="`${id}-range`" :aria-labelledby="`${id}-range-label ${id}-range`"
        :aria-describedby="savedRange ? `${id}-saved` : undefined"
        :model-value="timeRange" :options="ranges" :searchable="false" @update:model-value="changeRange"
      >
        <template #option="{ option }">
          <span>{{ option.label }}<span v-if="option.value === 'custom' && savedRange" class="block text-sm">{{ savedRange }}</span></span>
        </template>
      </Select>
    </div>
    <slot />
    <button v-if="savedRange" :id="`${id}-saved`" type="button" class="btn btn-ghost btn-md saved-range" @click="changeRange('custom')">
      {{ savedRange }} · {{ t('common.edit') }}
    </button>
    <div v-if="error" class="col-span-full flex flex-wrap items-center gap-2 text-sm" role="alert">
      {{ t('admin.users.failedToLoadGroups') }}
      <button type="button" class="btn btn-secondary btn-md" @click="retryGroups">{{ t('common.retry') }}</button>
    </div>
  </div>

  <BaseDialog :show="!!draft" :title="t('admin.ops.timeRange.custom')" width="narrow" @close="draft = null">
    <form v-if="draft" class="space-y-4" @submit.prevent="confirmRange">
      <label v-for="field in ['start', 'end'] as const" :key="field" class="grid min-w-0 gap-1 text-sm font-medium">
        {{ t(`admin.ops.customTimeRange.${field}Time`) }}
        <input
          v-model="draft[field]" type="datetime-local" class="input min-w-0 w-full" required
          :autofocus="field === 'start'" :aria-invalid="!valid" :aria-describedby="!valid ? `${id}-invalid` : undefined"
        />
      </label>
      <p v-if="!valid" :id="`${id}-invalid`" class="text-sm text-[var(--ritel-danger)]" role="alert">
        {{ t('admin.ops.customTimeRange.invalid') }}
      </p>
      <div class="flex flex-wrap justify-end gap-3 pt-2">
        <button type="button" class="btn btn-secondary" @click="draft = null">{{ t('common.cancel') }}</button>
        <button type="submit" class="btn btn-primary" :disabled="!valid">{{ t('common.confirm') }}</button>
      </div>
    </form>
  </BaseDialog>
</template>

<style scoped>
.ops-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: end;
}
.filter-field { display: grid; gap: 4px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.filter-field label { color: var(--ritel-muted); font-size: .875rem; }
.range-field, .saved-range { grid-column: 1 / -1; }
.saved-range { justify-self: start; white-space: normal; text-align: start; }
@media (min-width: 680px) {
  .ops-filters { grid-template-columns: repeat(2, minmax(0, 1fr)) minmax(0, 1.25fr); }
  .range-field { grid-column: auto; }
}
@media (min-width: 1100px) {
  .ops-filters { grid-template-columns: repeat(2, minmax(0, 15rem)) minmax(0, 17rem) minmax(11rem, 1fr); }
}
</style>
