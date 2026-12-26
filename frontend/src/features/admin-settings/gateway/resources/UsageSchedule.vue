<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import ResourceNumber from './ResourceNumber.vue'
import ResourceSection from './ResourceSection.vue'
import type { GatewaySources } from './useGatewayResources'

const props = defineProps<{
  id: string
  source: GatewaySources['upstreamBillingProbe' | 'ollamaCloudUsage' | 'opencodeGoUsage']
  minInterval: number
}>()
const { t } = useI18n()
const authStore = useAuthStore()
const { form, prefix } = props.source
const fieldId = props.id.replace('settings-section-', '')
const testId = 'debounce_minutes' in form ? `${fieldId}-global` : fieldId

function saveOnEnter(event: KeyboardEvent) {
  if (!event.repeat && !event.isComposing) void props.source.saveOnly()
}
</script>

<template>
  <ResourceSection
    :id="id"
    :source="source"
    :data-testid="`${testId}-settings`"
    :toggle-test-id="`${testId}-enabled`"
  >
    <template v-if="!('debounce_minutes' in form)" #badge>
      <NewFeatureBadge
        :notice-id="NEW_FEATURE_NOTICES.upstreamBalanceRecovery"
        :user-id="authStore.user?.id"
        class="ml-2 align-middle"
      />
    </template>
    <template v-if="!('debounce_minutes' in form)" #hint>
      <p class="mt-2 text-sm text-ink-muted" data-testid="upstream-balance-recovery-hint">
        {{ t('admin.settings.upstreamBillingProbe.balanceRecoveryHint') }}
      </p>
    </template>
    <div class="space-y-4" @keydown.enter.prevent="saveOnEnter">
      <ResourceNumber
        v-if="'debounce_minutes' in form"
        :id="`${fieldId}-debounce`"
        v-model="form.debounce_minutes"
        :test-id="`${testId}-debounce`"
        :label="`${prefix}.debounceMinutes`"
        :hint="`${prefix}.debounceHint`"
        :max="60"
      />
      <ResourceNumber
        :id="`${fieldId}-interval`"
        v-model="form.interval_minutes"
        :test-id="`${testId}-interval`"
        :label="`${prefix}.intervalMinutes`"
        :hint="`${prefix}.intervalHint`"
        :min="minInterval"
        :max="1440"
      />
    </div>
  </ResourceSection>
</template>
