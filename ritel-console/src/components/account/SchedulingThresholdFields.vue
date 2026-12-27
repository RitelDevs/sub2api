<template>
  <div :data-testid="creating ? 'create-account-scheduling-threshold' : 'account-scheduling-threshold-section'">
    <div class="flex items-center gap-3">
      <label class="flex min-w-0 flex-1 items-center gap-3 font-medium" :for="id">
        <input :id="id" v-model="enabled" type="checkbox" :aria-describedby="`${id}-hint`" :data-testid="`${prefix}-enabled`" />
        {{ t('admin.accounts.accountSchedulingThresholdOverride') }}
      </label>
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.accountSchedulingThresholds" :user-id="userId" />
    </div>
    <p :id="`${id}-hint`" class="text-sm text-ink-muted">
      {{ creating ? t('admin.accounts.cnProviders.schedulingThresholdCreateHint') : t('admin.accounts.accountSchedulingThresholdOverrideHint') }}
    </p>
    <div v-if="enabled" class="mt-3">
      <label class="input-label" :for="`${id}-value`">{{ t('admin.accounts.accountSchedulingThresholdOverrideValue') }}</label>
      <input :id="`${id}-value`" v-model.number="threshold" type="number" :min="MIN_THRESHOLD" :max="MAX_THRESHOLD"
        class="input" :data-testid="`${prefix}-value`" :aria-describedby="`${id}-value-hint`" />
      <p :id="`${id}-value-hint`" class="input-hint">{{ t('admin.accounts.accountSchedulingThresholdOverrideDisabledHint') }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { MAX_THRESHOLD, MIN_THRESHOLD } from './schedulingThreshold'

const props = defineProps<{ creating?: boolean; userId?: number }>()
const enabled = defineModel<boolean>('enabled', { required: true })
const threshold = defineModel<number>('threshold', { required: true })
const id = useId()
const prefix = computed(() => props.creating ? 'create-account-scheduling-threshold' : 'account-scheduling-threshold-override')
const { t } = useI18n()
</script>
