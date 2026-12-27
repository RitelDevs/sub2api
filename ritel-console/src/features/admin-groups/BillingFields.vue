<template>
  <div class="grid gap-4 sm:grid-cols-2">
    <label class="min-w-0">
      <span class="input-label">{{ t('admin.groups.form.rateMultiplier') }}</span>
      <input v-model.number="billing.rate_multiplier" type="number" min="0.001" step="0.001" required class="input" data-testid="group-form-multiplier" />
      <span v-if="mode === 'create'" class="input-hint">{{ t('admin.groups.rateMultiplierHint') }}</span>
    </label>
    <label class="min-w-0">
      <span class="input-label">{{ t('admin.groups.form.rpmLimit') }}</span>
      <input v-model.number="billing.rpm_limit" type="number" min="0" step="1" class="input" :placeholder="t('admin.groups.form.rpmLimitPlaceholder')" />
      <span class="input-hint">{{ t('admin.groups.form.rpmLimitHint') }}</span>
    </label>
    <label class="min-w-0">
      <span class="input-label">{{ t('admin.groups.subscription.type') }}</span>
      <select class="input" :value="billing.subscription_type" :disabled="mode === 'edit'" :data-testid="`${mode}-subscription-type`"
        @change="onTypeChange">
        <option value="standard">{{ t('admin.groups.subscription.standard') }}</option>
        <option value="subscription">{{ t('admin.groups.subscription.subscription') }}</option>
      </select>
      <span class="input-hint">{{ t(mode === 'edit' ? 'admin.groups.subscription.typeNotEditable' : 'admin.groups.subscription.typeHint') }}</span>
    </label>
    <SwitchField v-if="billing.subscription_type === 'standard'" v-model="billing.is_exclusive"
      data-testid="group-form-exclusive" :label="t('admin.groups.form.exclusive')"
      :hint="t(billing.is_exclusive ? 'admin.groups.exclusiveHint' : 'admin.groups.public')">
      <HelpTooltip trigger="click">
        <template #trigger><button type="button" class="btn btn-icon btn-ghost btn-sm" :aria-label="t('admin.groups.exclusiveTooltip.title')"><Icon name="questionCircle" /></button></template>
        {{ t('admin.groups.exclusiveTooltip.description') }} {{ t('admin.groups.exclusiveTooltip.exampleContent') }}
      </HelpTooltip>
    </SwitchField>
  </div>
  <section v-if="billing.subscription_type === 'subscription'" class="space-y-3 rounded-3xl bg-surface-2 p-4">
    <div class="grid gap-3 sm:grid-cols-3">
      <label v-for="period in periods" :key="period" class="min-w-0">
        <span class="input-label">{{ t(`admin.groups.subscription.${period}Limit`) }}</span>
        <input v-model.number="billing[`${period}_limit_usd`]" class="input" type="number" min="0" step="0.01" :placeholder="t('admin.groups.subscription.noLimit')" />
      </label>
    </div>
    <div :data-testid="`${mode}-subscription-fallback`">
      <label :for="id" class="input-label">{{ t('admin.groups.subscription.fallbackGroup') }}</label>
      <Select :id="id" v-model="billing.subscription_fallback_group_id" :data-testid="`${mode}-subscription-fallback-select`"
        searchable :options="options" :disabled="loading || platform === 'composite'" :aria-label="t('admin.groups.subscription.fallbackGroup')" />
      <p class="input-hint">{{ t(platform === 'composite' ? 'admin.groups.subscription.fallbackCompositeUnsupported' : 'admin.groups.subscription.fallbackGroupHint') }}</p>
    </div>
    <SwitchField v-model="billing.peak_rate_enabled" :label="t('admin.groups.peakRate.enable')" />
    <div v-if="billing.peak_rate_enabled" class="grid gap-3 sm:grid-cols-3">
      <label class="min-w-0"><span class="input-label">{{ t('admin.groups.peakRate.peakStart') }}</span><input v-model="billing.peak_start" type="time" class="input" /></label>
      <label class="min-w-0"><span class="input-label">{{ t('admin.groups.peakRate.peakEnd') }}</span><input v-model="billing.peak_end" type="time" class="input" /></label>
      <label class="min-w-0">
        <span class="input-label">{{ t('admin.groups.peakRate.peakMultiplier') }}</span>
        <input v-model.number="billing.peak_rate_multiplier" class="input" type="number" step="0.001" min="0" placeholder="1" />
        <span class="input-hint">{{ t('admin.groups.peakRate.multiplierHint') }}</span>
      </label>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import type { AdminGroup, GroupPlatform, SubscriptionType } from '@/types'
import type { GroupDraft, GroupMode } from './groupFormModel'
import SwitchField from '@/components/common/SwitchField.vue'

const billing = defineModel<GroupDraft['billing']>({ required: true })
const props = defineProps<{ mode: GroupMode, platform: GroupPlatform, targets: AdminGroup[], loading: boolean }>()
const emit = defineEmits<{ type: [value: SubscriptionType] }>()
const { t } = useI18n()
const id = useId()
const periods = ['daily', 'weekly', 'monthly'] as const
const options = computed(() => [
  { value: null, label: t('admin.groups.subscription.noFallbackGroup') },
  ...props.targets.map(group => ({ value: group.id, label: `${group.name} (${group.rate_multiplier}x)` })),
])
function onTypeChange(event: Event) {
  emit('type', (event.target as HTMLSelectElement).value === 'subscription' ? 'subscription' : 'standard')
}
</script>
