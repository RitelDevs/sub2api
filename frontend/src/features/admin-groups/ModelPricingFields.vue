<template>
  <div v-if="isProfitControlPlatform(platform)" class="space-y-3">
    <SwitchField v-model="profit.profit_control_enabled" :label="t('admin.groups.profitControl.enable')"
      :hint="t(profit.profit_control_enabled ? 'admin.groups.profitControl.enabledHint' : 'admin.groups.profitControl.disabledHint')" />
    <div v-if="profit.profit_control_enabled" class="grid gap-3 sm:grid-cols-2">
      <label v-for="[field, key] in percentages" :key="key" class="min-w-0">
        <span class="input-label">{{ t(`admin.groups.profitControl.${key}`) }}</span>
        <input v-model.number="profit[field]" type="number" min="0" max="99.99" step="0.01" class="input" placeholder="0"
          :title="t(`admin.groups.profitControl.${key}Hint`)" />
      </label>
    </div>
  </div>
  <SwitchField v-model="longContext" :label="t('admin.groups.modelPricing.longContext')" :hint="t('admin.groups.modelPricing.longContextHint')" />
  <div>
    <AppHeading variant="minor" as="h4">{{ t('admin.groups.modelPricing.title') }}</AppHeading>
    <p class="input-hint">{{ t('admin.groups.modelPricing.description') }}</p>
  </div>
  <PricingEntryCard v-for="(entry, index) in pricing.entries" :key="rowKey(entry)" :entry="entry" :platform="platform"
    :notice-user-id="auth.user?.id" hide-token-intervals @update="update(index, $event)" @remove="pricing.entries.splice(index, 1)" />
  <button type="button" class="btn btn-secondary" @click="pricing.entries.push(emptyGroupPricing())">
    <Icon name="plus" size="sm" />{{ t('admin.groups.modelPricing.add') }}
  </button>
  <DeepseekToolPricingFields v-if="platform === 'deepseek'" v-model="pricing.tools" :notice-user-id="auth.user?.id" :generic-pricing="pricing.entries" />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { GroupPlatform } from '@/types'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import PricingEntryCard from '@/components/admin/channel/PricingEntryCard.vue'
import type { PricingFormEntry } from '@/components/admin/channel/types'
import DeepseekToolPricingFields from '@/components/admin/group/DeepseekToolPricingFields.vue'
import { isProfitControlPlatform } from '@/views/admin/groupsProfitControl'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import { emptyGroupPricing, toolPriceConflict, type GroupPricing } from './modelPricing'
import type { GroupDraft } from './groupFormModel'
import SwitchField from '@/components/common/SwitchField.vue'

const pricing = defineModel<GroupPricing>({ required: true })
const profit = defineModel<GroupDraft['profit']>('profit', { required: true })
const longContext = defineModel<boolean>('longContext', { required: true })
const props = defineProps<{ platform: GroupPlatform }>()
const { t } = useI18n()
const auth = useAuthStore()
const app = useAppStore()
const rowKey = createStableObjectKeyResolver('price')
const percentages = [['profit_min_margin_percent', 'minMargin'], ['profit_safety_buffer_percent', 'safetyBuffer']] as const
function update(index: number, entry: PricingFormEntry) {
  const previous = pricing.value.entries[index]
  const conflict = props.platform === 'deepseek' && toolPriceConflict(previous, entry, pricing.value.tools)
  if (conflict) return app.showError(t('admin.groups.deepseekToolPricing.conflict', { rule: conflict }))
  // Preserve the row identity, focus and collapsed state when a single input changes.
  Object.assign(previous, entry)
}
</script>
