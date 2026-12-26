<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DefaultSubscriptionSetting } from '@/api/admin/settings'
import AppHeading from '@/components/common/AppHeading.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import Select from '@/components/common/Select.vue'
import type { SubscriptionGroupOption } from './useSubscriptionGroups'

const props = defineProps<{
  subscriptions: DefaultSubscriptionSetting[]
  groups: SubscriptionGroupOption[]
  fieldLabelScope: string
  sourceIndex?: number
}>()
const { t } = useI18n()
const isGlobal = computed(() => props.sourceIndex === undefined)
const groupLabel = computed(() => t('admin.settings.defaults.subscriptionGroup'))
const rows = computed(() => {
  const { subscriptions, fieldLabelScope, sourceIndex } = props
  return subscriptions.map((item, index) => ({
    item,
    groupId: isGlobal.value ? `field-${fieldLabelScope}-81-${index}` : `field-${fieldLabelScope}-88-${sourceIndex}-${index}`,
    daysId: isGlobal.value ? `field-${fieldLabelScope}-82-${index}` : `field-${fieldLabelScope}-89-${sourceIndex}-${index}`
  }))
})

function addSubscription() {
  const { subscriptions, groups } = props
  const used = new Set(subscriptions.map(item => item.group_id))
  const next = groups.find(group => !used.has(group.value))
  if (next) subscriptions.push({ group_id: next.value, validity_days: 30 })
}

function removeSubscription(index: number) {
  const { subscriptions } = props
  subscriptions.splice(index, 1)
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex-1 basis-56">
        <AppHeading :as="isGlobal ? 'h3' : 'h4'" :variant="isGlobal ? 'subsection' : 'minor'">
          {{ isGlobal ? t('admin.settings.defaults.defaultSubscriptions') : t('admin.settings.authSourceDefaults.defaultSubscriptionsLabel') }}
        </AppHeading>
        <p class="mt-1 text-sm text-ink-muted">
          {{ isGlobal ? t('admin.settings.defaults.defaultSubscriptionsHint') : t('admin.settings.authSourceDefaults.defaultSubscriptionsHint') }}
        </p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" :disabled="groups.length === 0" @click="addSubscription">
        {{ t('admin.settings.defaults.addDefaultSubscription') }}
      </button>
    </div>
    <p v-if="!rows.length" class="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-muted">
      {{ isGlobal ? t('admin.settings.defaults.defaultSubscriptionsEmpty') : t('admin.settings.authSourceDefaults.noSourceSubscriptions') }}
    </p>
    <div v-else class="segmented">
      <div v-for="(row, index) in rows" :key="row.groupId" class="grid grid-cols-1 items-end gap-3 p-3 md:grid-cols-[minmax(0,1fr)_160px_auto]">
        <div class="min-w-0">
          <label :id="row.groupId" :for="`${row.groupId}-input`" class="input-label">{{ groupLabel }}</label>
          <Select
            :id="`${row.groupId}-input`"
            v-model="row.item.group_id"
            class="default-sub-group-select"
            :aria-labelledby="row.groupId"
            :aria-label="groupLabel"
            :options="groups"
            :placeholder="groupLabel"
          >
            <template #selected="{ option }">
              <GroupBadge v-if="option" v-bind="(option as SubscriptionGroupOption).badge" />
              <span v-else class="text-ink-muted">{{ groupLabel }}</span>
            </template>
            <template #option="{ option, selected }">
              <GroupOptionItem v-bind="option.badge" :description="option.description" :selected="selected" />
            </template>
          </Select>
        </div>
        <div>
          <label :id="row.daysId" :for="`${row.daysId}-input`" class="input-label">
            {{ t('admin.settings.defaults.subscriptionValidityDays') }}
          </label>
          <input
            :id="`${row.daysId}-input`"
            v-model.number="row.item.validity_days"
            :aria-labelledby="row.daysId"
            type="number"
            min="1"
            max="36500"
            class="input h-[42px]"
          />
        </div>
        <button
          type="button"
          class="btn btn-ghost btn-sm w-full text-[var(--ritel-danger)]"
          :class="{ 'default-sub-delete-btn': isGlobal }"
          @click="removeSubscription(index)"
        >
          {{ t('common.delete') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.default-sub-group-select :deep(.select-trigger) {
  @apply h-[42px];
}

.default-sub-delete-btn {
  @apply h-[42px];
}
</style>
