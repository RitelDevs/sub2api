<template>
  <fieldset class="min-w-0">
    <legend class="input-label">{{ t('admin.announcements.form.targetingMode') }}</legend>
    <div class="flex flex-wrap gap-2">
      <label v-for="item in modeOptions" :key="item.value" class="chip cursor-pointer" :data-on="mode === item.value">
        <input type="radio" name="announcement-targeting-mode" class="sr-only" :value="item.value" :checked="mode === item.value" :data-testid="`announcement-targeting-mode-${item.value}`" @change="setMode(item.value)" />
        {{ item.label }}
      </label>
    </div>

    <div v-if="mode === 'users'" class="mt-4 space-y-2" data-testid="announcement-targeting-users">
      <AnnouncementUserPicker :model-value="singleConditionUserIds" @update:model-value="(ids) => setUserIds(0, 0, ids)" />
      <p v-if="validationError" class="text-[var(--ritel-danger)]">{{ validationError }}</p>
    </div>

    <div v-if="mode === 'custom'" class="mt-4 space-y-3" data-testid="announcement-targeting-custom">
      <template v-for="(group, groupIndex) in anyOf" :key="groupIndex">
        <p v-if="groupIndex > 0" class="text-center text-sm font-semibold text-ink-muted">{{ t('admin.announcements.form.or') }}</p>
        <div class="space-y-4 rounded-[22px] bg-surface-2 p-5">
          <div v-for="(cond, condIndex) in (group.all_of || [])" :key="condIndex" class="flex flex-col gap-3 md:flex-row md:items-end">
            <div class="w-full md:w-44">
              <label :id="'field-' + fieldLabelScope + '-1' + '-' + groupIndex + '-' + condIndex" class="input-label">{{ t('admin.announcements.form.conditionType') }}</label>
              <Select
                :aria-labelledby="'field-' + fieldLabelScope + '-1' + '-' + groupIndex + '-' + condIndex"
                :aria-label="t('admin.announcements.form.conditionType')"
                :model-value="cond.type"
                :options="conditionTypeOptions"
                @update:model-value="(v) => setConditionType(groupIndex, condIndex, v as any)"
              />
            </div>

            <div v-if="cond.type === 'subscription'" class="min-w-0 flex-1">
              <span class="input-label">{{ t('admin.announcements.form.selectPackages') }}</span>
              <GroupSelector v-model="subscriptionSelections[groupIndex][condIndex]" :groups="groups" />
            </div>
            <div v-else-if="cond.type === 'user'" class="min-w-0 flex-1">
              <span class="input-label">{{ t('admin.announcements.form.selectUsers') }}</span>
              <AnnouncementUserPicker :model-value="cond.user_ids ?? []" @update:model-value="(ids) => setUserIds(groupIndex, condIndex, ids)" />
            </div>
            <template v-else>
              <div class="w-full md:w-36">
                <label :id="'field-' + fieldLabelScope + '-2' + '-' + groupIndex + '-' + condIndex" class="input-label">{{ t('admin.announcements.form.operator') }}</label>
                <Select
                  :aria-labelledby="'field-' + fieldLabelScope + '-2' + '-' + groupIndex + '-' + condIndex"
                  :aria-label="t('admin.announcements.form.operator')"
                  :model-value="cond.operator"
                  :options="balanceOperatorOptions"
                  @update:model-value="(v) => setOperator(groupIndex, condIndex, v as any)"
                />
              </div>
              <div class="min-w-0 flex-1">
                <label :id="'field-' + fieldLabelScope + '-3' + '-' + groupIndex + '-' + condIndex" class="input-label">{{ t('admin.announcements.form.balanceValue') }}</label>
                <input
                  :aria-labelledby="'field-' + fieldLabelScope + '-3' + '-' + groupIndex + '-' + condIndex"
                  :value="String(cond.value ?? '')"
                  type="number"
                  step="any"
                  class="input"
                  @input="(e) => setBalanceValue(groupIndex, condIndex, (e.target as HTMLInputElement).value)"
                />
              </div>
            </template>
            <button type="button" class="btn btn-ghost btn-icon self-end" :title="t('common.delete')" :aria-label="t('common.delete')" @click="removeAndCondition(groupIndex, condIndex)"><Icon name="trash" size="sm" /></button>
          </div>

          <div class="flex flex-wrap justify-between gap-2">
            <button type="button" class="btn btn-tonal btn-sm" :disabled="(group.all_of?.length || 0) >= 50" @click="addAndCondition(groupIndex)"><Icon name="plus" size="sm" />{{ t('admin.announcements.form.addAndCondition') }}</button>
            <button v-if="anyOf.length > 1" type="button" class="btn btn-ghost btn-sm" @click="removeOrGroup(groupIndex)">{{ t('admin.announcements.form.removeOrGroup') }}</button>
          </div>
        </div>
      </template>

      <button type="button" class="btn btn-secondary btn-sm" :disabled="anyOf.length >= 50" @click="addOrGroup"><Icon name="plus" size="sm" />{{ t('admin.announcements.form.addOrGroup') }}</button>
      <p v-if="validationError" class="text-[var(--ritel-danger)]">{{ validationError }}</p>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  AdminGroup,
  AnnouncementTargeting,
  AnnouncementCondition,
  AnnouncementConditionGroup,
  AnnouncementConditionType,
  AnnouncementOperator
} from '@/types'

import Select from '@/components/common/Select.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import Icon from '@/components/icons/Icon.vue'
import AnnouncementUserPicker from './AnnouncementUserPicker.vue'
import { isSpecificUsersTargeting, targetingUserIds } from '@/utils/announcementTargeting'

const { t } = useI18n()

const props = defineProps<{
  modelValue: AnnouncementTargeting
  groups: AdminGroup[]
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: AnnouncementTargeting): void
}>()

const anyOf = computed(() => props.modelValue?.any_of ?? [])

type Mode = 'all' | 'users' | 'custom'
const deriveMode = (targeting?: AnnouncementTargeting): Mode => {
  if (!targeting?.any_of?.length) return 'all'
  return isSpecificUsersTargeting(targeting) ? 'users' : 'custom'
}
// 编辑框每次打开都会重新挂载：挂载时按已有规则确定模式，之后只随管理员点选变化。
// 「一个组里只有一个指定用户条件」在两种模式下都合法，实时按形状推断会让「按条件」里
// 一改条件类型就跳到「指定用户」。
const pickedMode = ref<Mode>(deriveMode(props.modelValue))
const mode = computed<Mode>(() => {
  if (anyOf.value.length === 0) return 'all'
  return pickedMode.value === 'all' ? deriveMode(props.modelValue) : pickedMode.value
})

const modeOptions = computed<{ value: Mode; label: string }[]>(() => [
  { value: 'all', label: t('admin.announcements.form.targetingAll') },
  { value: 'users', label: t('admin.announcements.form.targetingUsers') },
  { value: 'custom', label: t('admin.announcements.form.targetingCustom') }
])

const singleConditionUserIds = computed(() => anyOf.value[0]?.all_of?.[0]?.user_ids ?? [])

const conditionTypeOptions = computed(() => [
  { value: 'subscription', label: t('admin.announcements.form.conditionSubscription') },
  { value: 'balance', label: t('admin.announcements.form.conditionBalance') },
  { value: 'user', label: t('admin.announcements.form.conditionUser') }
])

const balanceOperatorOptions = computed(() => [
  { value: 'gt', label: t('admin.announcements.operators.gt') },
  { value: 'gte', label: t('admin.announcements.operators.gte') },
  { value: 'lt', label: t('admin.announcements.operators.lt') },
  { value: 'lte', label: t('admin.announcements.operators.lte') },
  { value: 'eq', label: t('admin.announcements.operators.eq') }
])

function setMode(next: Mode) {
  pickedMode.value = next
  if (next === 'all') {
    emit('update:modelValue', { any_of: [] })
    return
  }
  if (next === 'users') {
    // 从「按条件」切过来时保留已经选过的用户，其他条件不再生效
    if (!isSpecificUsersTargeting(props.modelValue)) {
      emit('update:modelValue', { any_of: [{ all_of: [defaultUserCondition(targetingUserIds(props.modelValue))] }] })
    }
    return
  }
  if (anyOf.value.length === 0) {
    emit('update:modelValue', { any_of: [{ all_of: [defaultSubscriptionCondition()] }] })
  }
}

function defaultSubscriptionCondition(): AnnouncementCondition {
  return {
    type: 'subscription' as AnnouncementConditionType,
    operator: 'in' as AnnouncementOperator,
    group_ids: []
  }
}

function defaultUserCondition(userIds: number[] = []): AnnouncementCondition {
  return {
    type: 'user' as AnnouncementConditionType,
    operator: 'in' as AnnouncementOperator,
    user_ids: userIds
  }
}

function defaultBalanceCondition(): AnnouncementCondition {
  return {
    type: 'balance' as AnnouncementConditionType,
    operator: 'gte' as AnnouncementOperator,
    value: 0
  }
}

type TargetingDraft = {
  any_of: AnnouncementConditionGroup[]
}

function updateTargeting(mutator: (draft: TargetingDraft) => void) {
  const draft: TargetingDraft = JSON.parse(JSON.stringify(props.modelValue ?? { any_of: [] }))
  if (!draft.any_of) draft.any_of = []
  mutator(draft)
  emit('update:modelValue', draft)
}

function addOrGroup() {
  updateTargeting((draft) => {
    if (draft.any_of.length >= 50) return
    draft.any_of.push({ all_of: [defaultSubscriptionCondition()] })
  })
}

function removeOrGroup(groupIndex: number) {
  updateTargeting((draft) => {
    draft.any_of.splice(groupIndex, 1)
  })
}

function addAndCondition(groupIndex: number) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group.all_of) group.all_of = []
    if (group.all_of.length >= 50) return
    group.all_of.push(defaultSubscriptionCondition())
  })
}

function removeAndCondition(groupIndex: number, condIndex: number) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return
    group.all_of.splice(condIndex, 1)
  })
}

function setConditionType(groupIndex: number, condIndex: number, nextType: AnnouncementConditionType) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return

    if (nextType === 'subscription') {
      group.all_of[condIndex] = defaultSubscriptionCondition()
    } else if (nextType === 'user') {
      group.all_of[condIndex] = defaultUserCondition()
    } else {
      group.all_of[condIndex] = defaultBalanceCondition()
    }
  })
}

function setOperator(groupIndex: number, condIndex: number, op: AnnouncementOperator) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return

    const cond = group.all_of[condIndex]
    if (!cond) return

    cond.operator = op
  })
}

function setUserIds(groupIndex: number, condIndex: number, userIds: number[]) {
  updateTargeting((draft) => {
    const cond = draft.any_of[groupIndex]?.all_of?.[condIndex]
    if (!cond) return
    cond.user_ids = userIds
  })
}

function setBalanceValue(groupIndex: number, condIndex: number, raw: string) {
  const n = raw === '' ? 0 : Number(raw)
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return

    const cond = group.all_of[condIndex]
    if (!cond) return

    cond.value = Number.isFinite(n) ? n : 0
  })
}

// We keep group_ids selection in a parallel reactive map because GroupSelector is numeric list.
// Then we mirror it back to targeting.group_ids via a watcher.
const subscriptionSelections = reactive<Record<number, Record<number, number[]>>>({})

function ensureSelectionPath(groupIndex: number, condIndex: number) {
  if (!subscriptionSelections[groupIndex]) subscriptionSelections[groupIndex] = {}
  if (!subscriptionSelections[groupIndex][condIndex]) subscriptionSelections[groupIndex][condIndex] = []
}

// Sync from modelValue to subscriptionSelections (one-way: model -> local state)
watch(
  () => props.modelValue,
  (v) => {
    const groups = v?.any_of ?? []
    for (let gi = 0; gi < groups.length; gi++) {
      const allOf = groups[gi]?.all_of ?? []
      for (let ci = 0; ci < allOf.length; ci++) {
        const c = allOf[ci]
        if (c?.type === 'subscription') {
          ensureSelectionPath(gi, ci)
          // Only update if different to avoid triggering unnecessary updates
          const newIds = (c.group_ids ?? []).slice()
          const currentIds = subscriptionSelections[gi]?.[ci] ?? []
          if (JSON.stringify(newIds.sort()) !== JSON.stringify(currentIds.sort())) {
            subscriptionSelections[gi][ci] = newIds
          }
        }
      }
    }
  },
  { immediate: true }
)

// Sync from subscriptionSelections to modelValue (one-way: local state -> model)
// Use a debounced approach to avoid infinite loops
let syncTimeout: ReturnType<typeof setTimeout> | null = null
watch(
  () => subscriptionSelections,
  () => {
    // Debounce the sync to avoid rapid fire updates
    if (syncTimeout) clearTimeout(syncTimeout)

    syncTimeout = setTimeout(() => {
      // Build the new targeting state
      const newTargeting: TargetingDraft = JSON.parse(JSON.stringify(props.modelValue ?? { any_of: [] }))
      if (!newTargeting.any_of) newTargeting.any_of = []

      const groups = newTargeting.any_of ?? []
      for (let gi = 0; gi < groups.length; gi++) {
        const allOf = groups[gi]?.all_of ?? []
        for (let ci = 0; ci < allOf.length; ci++) {
          const c = allOf[ci]
          if (c?.type === 'subscription') {
            ensureSelectionPath(gi, ci)
            c.operator = 'in' as AnnouncementOperator
            c.group_ids = (subscriptionSelections[gi]?.[ci] ?? []).slice()
          }
        }
      }

      // Only emit if there's an actual change (deep comparison)
      if (JSON.stringify(props.modelValue) !== JSON.stringify(newTargeting)) {
        emit('update:modelValue', newTargeting)
      }
    }, 0)
  },
  { deep: true }
)

const validationError = computed(() => {
  if (mode.value === 'all') return ''

  const groups = anyOf.value
  if (groups.length === 0) return t('admin.announcements.form.addOrGroup')

  if (groups.length > 50) return 'any_of > 50'

  for (const g of groups) {
    const allOf = g?.all_of ?? []
    if (allOf.length === 0) return t('admin.announcements.form.addAndCondition')
    if (allOf.length > 50) return 'all_of > 50'

    for (const c of allOf) {
      if (c.type === 'subscription') {
        if (!c.group_ids || c.group_ids.length === 0) return t('admin.announcements.form.selectPackages')
      }
      if (c.type === 'user') {
        if (!c.user_ids || c.user_ids.length === 0) return t('admin.announcements.form.selectUsersRequired')
      }
    }
  }

  return ''
})
</script>
