<template>
  <details class="extra-groups" data-testid="key-additional-groups" :open="openAtFirst">
    <summary>
      <strong>{{ t('keys.additionalGroups') }}</strong>
      <span aria-live="polite">{{ t('keys.groupSelectionSummary', { selected: selectedIDs.size, max: maxGroups }) }}</span>
    </summary>
    <div class="extra-groups-body">
      <p class="text-ink-muted">{{ t('keys.multiGroupHint') }}</p>
      <div class="flex flex-wrap gap-2" data-field-role="filter">
        <select v-model="platform" class="input min-w-0 flex-1 basis-32" :aria-label="t('keys.groupPlatformFilter')" data-testid="group-platform-filter">
          <option value="">{{ t('keys.allGroupPlatforms') }}</option>
          <option v-for="item in platforms" :key="item" :value="item">{{ platformLabel(item) }}</option>
        </select>
        <select v-model="sortOrder" class="input min-w-0 flex-1 basis-32" :aria-label="t('keys.groupRateSort')" data-testid="group-rate-sort">
          <option value="default">{{ t('keys.groupDefaultOrder') }}</option>
          <option value="asc">{{ t('keys.groupRateAscending') }}</option>
          <option value="desc">{{ t('keys.groupRateDescending') }}</option>
        </select>
      </div>
      <div v-if="visibleGroups.length" class="choice-list" role="group" :aria-label="t('keys.additionalGroups')">
        <label v-for="group in visibleGroups" :key="group.id" :class="{ 'is-disabled': isDisabled(group.id) }">
          <input type="checkbox" :value="group.id" :checked="modelValue.includes(group.id)" :disabled="isDisabled(group.id)"
            @change="toggleGroup(group.id, ($event.target as HTMLInputElement).checked)" />
          <GroupBadge :name="group.name" :platform="group.platform" :subscription-type="group.subscription_type" :rate-multiplier="group.rate_multiplier"
            :user-rate-multiplier="userRates[group.id]" :truncate="false" always-show-rate
            class="min-w-0 max-w-full [&>span:last-child]:shrink-0 [&>span:last-child]:whitespace-nowrap" />
        </label>
      </div>
      <p v-else class="py-3 text-center text-ink-muted">{{ t('keys.noGroupFound') }}</p>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GroupBadge from '@/components/common/GroupBadge.vue'
import type { Group, GroupPlatform } from '@/types'
import { platformLabel } from '@/utils/platformColors'

const props = withDefaults(defineProps<{
  modelValue: number[]
  groups: Group[]
  primaryGroupId: number | null
  userRates: Record<number, number>
  maxGroups?: number
}>(), { maxGroups: 20 })
const emit = defineEmits<{ 'update:modelValue': [value: number[]] }>()
const { t } = useI18n()
// 已经选了其他分组时直接展开。
const openAtFirst = props.modelValue.some(id => id !== props.primaryGroupId)
const platform = ref<GroupPlatform | ''>('')
const sortOrder = ref<'default' | 'asc' | 'desc'>('default')
const availableGroups = computed(() => props.groups.filter(group => group.id !== props.primaryGroupId))
const platforms = computed(() => [...new Set(availableGroups.value.map(group => group.platform))])
const selectedIDs = computed(() => new Set([
  ...props.modelValue,
  ...(props.primaryGroupId === null ? [] : [props.primaryGroupId])
]))
const visibleGroups = computed(() => {
  const result = availableGroups.value.filter(group => !platform.value || group.platform === platform.value)
  if (sortOrder.value === 'default') return result
  const direction = sortOrder.value === 'asc' ? 1 : -1
  // Match the displayed personal rate, including a valid zero multiplier.
  return result.sort((a, b) => direction * (
    (props.userRates[a.id] ?? a.rate_multiplier) - (props.userRates[b.id] ?? b.rate_multiplier)
  ))
})
// A primary-group change or refreshed catalog may remove the filtered platform.
watch(platforms, values => {
  if (platform.value && !values.includes(platform.value)) platform.value = ''
})
const isDisabled = (id: number) => !props.modelValue.includes(id) && selectedIDs.value.size >= props.maxGroups
const toggleGroup = (id: number, checked: boolean) => {
  if (checked && (isDisabled(id) || props.modelValue.includes(id))) return
  emit('update:modelValue', checked ? [...props.modelValue, id] : props.modelValue.filter(value => value !== id))
}
</script>

<style scoped>
.extra-groups { margin-top: 10px; border-radius: 22px; background: var(--ritel-surface-2); }
summary { min-height: 56px; flex-wrap: wrap; gap: 0 12px; padding-block: 8px; padding-inline-start: 20px; border-radius: inherit; }
summary strong { flex: 1; font-weight: 600; }
summary span { color: var(--ritel-muted); font-size: .9375rem; }
.extra-groups-body { display: grid; gap: 12px; padding: 0 20px 18px; font-size: .9375rem; }
.extra-groups-body .input { background-color: var(--ritel-surface-3); }
.choice-list .is-disabled { opacity: .65; }
</style>
