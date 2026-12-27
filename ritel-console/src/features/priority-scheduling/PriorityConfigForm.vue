<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { advancedFields, parseGroups, presets, thresholds, weightKeys, type SchedulingDraft } from './usePriorityConfig'

const draft = defineModel<SchedulingDraft>({ required: true })
const props = defineProps<{
  saving: boolean
  userId: number
  groupNames: Map<number, string>
}>()
defineEmits<{ save: [] }>()
const { t } = useI18n()
const scopeId = useId()
const modes = [...Object.keys(presets), 'custom']
const parsed = computed(() => parseGroups(draft.value.groups))
const groupIds = computed({
  get: () => parsed.value ?? [],
  set: (ids: number[]) => { draft.value.groups = ids.join(', ') },
})
const scopeOptions = computed(() => [...new Set([...props.groupNames.keys(), ...groupIds.value])])
</script>

<template>
  <form class="open-section" data-testid="priority-config" @submit.prevent="$emit('save')">
    <fieldset class="min-w-0 space-y-5" :disabled="saving">
      <SwitchField v-model="draft.enabled" data-testid="enabled" :label="t('priorityScheduling.enabled')"
        :hint="t('priorityScheduling.scopeNote')" />
      <div class="grid gap-5 sm:grid-cols-2">
        <div class="min-w-0 space-y-2">
          <label>
            {{ t('priorityScheduling.groupIds') }}
            <input v-model="draft.groups" data-testid="groups" class="input" :aria-invalid="!parsed" />
          </label>
          <details>
            <summary>{{ t('priorityScheduling.dashboard.scope') }} · {{ !parsed ? '—' : groupIds.length || t('priorityScheduling.dashboard.all') }}</summary>
            <div class="choice-list">
              <label v-for="id in scopeOptions" :key="id">
                <input v-model="groupIds" type="checkbox" :value="id" :disabled="!parsed" />
                <span>{{ groupNames.get(id) ?? `#${id}` }}</span>
              </label>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" @click="draft.groups = ''">{{ t('priorityScheduling.groupHint') }}</button>
          </details>
        </div>
        <label>
          {{ t('priorityScheduling.models') }}
          <textarea v-model="draft.modelsText" data-testid="models" class="input" rows="3" />
          <span class="cell-note">{{ t('priorityScheduling.modelHint') }}</span>
        </label>
      </div>
      <SwitchField v-model="draft.balance_protocols" data-testid="balance-protocols"
        :label="t('priorityScheduling.balanceProtocols')" :hint="t('priorityScheduling.balanceProtocolsHint')" />
      <SwitchField v-model="draft.oauth_quota_priority" data-testid="oauth-quota-priority"
        :label="t('priorityScheduling.oauthQuotaPriority')" :hint="t('priorityScheduling.oauthQuotaHint')" />
      <label v-if="draft.oauth_quota_priority" class="max-w-sm">
        {{ t('priorityScheduling.oauthQuotaThreshold') }}
        <input v-model.number="draft.oauth_quota_threshold" class="input" data-testid="oauth-quota-threshold"
          type="number" min="1" max="100" required />
      </label>

      <div class="grid gap-6 lg:grid-cols-2">
        <section class="min-w-0 space-y-4">
          <AppHeading variant="subsection">{{ t('priorityScheduling.weights') }}</AppHeading>
          <label>
            {{ t('priorityScheduling.strategy') }}
            <select v-model="draft.mode" class="input" data-testid="mode">
              <option v-for="mode in modes" :key="mode" :value="mode">{{ t(`priorityScheduling.modes.${mode}`) }}</option>
            </select>
          </label>
          <div v-if="draft.performance_scope" class="space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <label :for="scopeId">{{ t('priorityScheduling.performanceScope.title') }}</label>
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.priorityPerformanceScope" :user-id="userId" />
            </div>
            <select :id="scopeId" v-model="draft.performance_scope" class="input" data-testid="performance-scope" aria-describedby="priority-scope-hint">
              <option value="model">{{ t('priorityScheduling.performanceScope.model') }}</option>
              <option value="account">{{ t('priorityScheduling.performanceScope.account') }}</option>
            </select>
            <p id="priority-scope-hint" class="text-sm leading-6 text-muted">{{ t(`priorityScheduling.performanceScope.${draft.performance_scope}Hint`) }}</p>
          </div>
          <div class="grid grid-cols-2 items-end gap-3">
            <label v-for="(weight, index) in weightKeys" :key="weight">
              {{ t(`priorityScheduling.${weight}`) }}
              <input v-if="draft.mode === 'custom'" v-model.number="draft[weight]" :data-testid="weight"
                class="input" type="number" min="0" max="100" step="any" required />
              <output v-else class="block rounded-2xl bg-surface-2 px-4 py-3 tabular-nums">{{ presets[draft.mode][index] }}%</output>
            </label>
            <label>
              <span>{{ t('priorityScheduling.cache_weight') }}
                <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.priorityCacheWeight" :user-id="userId" />
              </span>
              <input v-model.number="draft.cache_weight" data-testid="cache-weight" class="input"
                type="number" min="0" max="100" step="any" required />
            </label>
            <label>
              {{ t('priorityScheduling.error_rate_weight') }}
              <input v-model.number="draft.error_rate_weight" data-testid="error-rate-weight" class="input"
                type="number" min="0" max="100" step="any" required />
            </label>
          </div>
          <details class="space-y-3 text-sm leading-6 text-muted">
            <summary>{{ t('priorityScheduling.reading.diagnostics') }}</summary>
            <p data-testid="cache-weight-hint">{{ t(draft.performance_scope === 'model' ? 'priorityScheduling.performanceScope.modelCache' : 'priorityScheduling.cacheWeightHint') }}</p>
            <p>{{ t('priorityScheduling.rule') }}</p>
            <p>{{ t('priorityScheduling.costHint') }}</p>
            <p>{{ t('priorityScheduling.errorRateHint') }}</p>
          </details>
        </section>
        <section class="min-w-0 space-y-4">
          <AppHeading variant="subsection">{{ t('priorityScheduling.thresholds') }}</AppHeading>
          <label>
            {{ t('priorityScheduling.latencyPenaltyMode') }}
            <select v-model="draft.latency_penalty_mode" class="input" data-testid="latency-penalty-mode">
              <option v-for="mode in ['deprioritize', 'stop']" :key="mode" :value="mode">
                {{ t(`priorityScheduling.latencyPenaltyModes.${mode}`) }}
              </option>
            </select>
          </label>
          <div class="grid items-end gap-3 sm:grid-cols-2">
            <label v-for="field in thresholds" :key="field.key">
              <span>{{ t(`priorityScheduling.${field.key}`) }}
                <NewFeatureBadge v-if="field.key === 'target_tps'" :notice-id="NEW_FEATURE_NOTICES.priorityAccountPerformance" :user-id="userId" />
              </span>
              <input v-model.number="draft[field.key]" :data-testid="field.key" type="number" class="input"
                :min="field.min" :max="field.max" :step="field.key === 'target_tps' ? 'any' : 1" required />
            </label>
          </div>
          <p class="text-sm leading-6 text-muted">{{ t(draft.performance_scope === 'model' ? 'priorityScheduling.performanceScope.modelLatency' : 'priorityScheduling.latencyPenaltyModeHint') }}</p>
        </section>
      </div>

      <details data-testid="advanced-settings">
        <summary class="font-medium">{{ t('priorityScheduling.dashboard.advanced') }}</summary>
        <div class="my-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label>
            {{ t('priorityScheduling.latencyPercentile') }}
            <select v-model.number="draft.latency_percentile" class="input" data-testid="latency-percentile">
              <option v-for="value in [50, 70, 90, 95]" :key="value" :value="value">P{{ value }}</option>
            </select>
          </label>
          <label>
            {{ t('priorityScheduling.latencyMeasurement') }}
            <select v-model="draft.latency_measurement" class="input" data-testid="latency-measurement">
              <option value="legacy_forward">{{ t('priorityScheduling.legacyForward') }}</option>
              <option value="attributed_v1">{{ t('priorityScheduling.attributedV1') }}</option>
            </select>
          </label>
          <label v-for="field in advancedFields" :key="field.key">
            {{ t(`priorityScheduling.${field.key}`) }}
            <input v-model.number="draft[field.key]" :data-testid="field.key" type="number" class="input"
              :min="field.min" :max="field.max" required />
          </label>
        </div>
        <p v-if="draft.performance_scope" class="mb-2 text-sm leading-6 text-muted">
          {{ t(`priorityScheduling.performanceScope.${draft.performance_scope}Errors`) }}
        </p>
        <p class="text-sm leading-6 text-muted">{{ t('priorityScheduling.measurementHint') }}</p>
        <p class="mt-2 text-sm leading-6 text-muted">{{ t('priorityScheduling.latencyPenaltyHint') }}</p>
      </details>
      <div class="flex flex-wrap items-center gap-3">
        <slot name="actions" />
      </div>
    </fieldset>
  </form>
</template>

<style scoped>
label:not(.choice-list > label) { display: grid; min-width: 0; gap: 6px; font-size: var(--ritel-text-sm); }
</style>
