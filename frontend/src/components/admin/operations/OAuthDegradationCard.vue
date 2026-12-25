<template>
 <section class="card min-w-0 space-y-4 p-5" data-testid="degradation-action">
  <header class="flex flex-wrap items-center justify-between gap-3">
   <div class="flex items-center gap-2"><AppHeading as="h2" variant="section" class="text-lg font-semibold">{{ t('autoConfig.degradation.title') }}</AppHeading><NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauthDegradationActions" :user-id="userId" /></div>
   <label class="flex items-center gap-2 text-sm"><input v-model="config.enabled" data-testid="degradation-enabled" type="checkbox" role="switch" />{{ t('autoConfig.enable') }}</label>
  </header>
  <p class="text-sm leading-6 text-muted">{{ t('autoConfig.degradation.hint') }}</p>
  <fieldset class="space-y-3 rounded-2xl p-4 bg-surface-2">
   <legend class="px-1 text-sm font-medium">{{ t('autoConfig.degradation.conditions') }}</legend>
   <label class="flex items-center gap-2 text-sm"><input :checked="config.probe_enabled !== false" data-testid="degradation-probe-enabled" type="checkbox" @change="config.probe_enabled = ($event.target as HTMLInputElement).checked" />{{ t('autoConfig.degradation.threshold') }}</label>
   <label v-if="config.probe_enabled !== false" class="block text-sm font-medium sm:max-w-xs"><span class="sr-only">{{ t('autoConfig.degradation.threshold') }}</span><input :value="config.threshold_percent ?? ''" data-testid="degradation-threshold" type="number" min="0" max="100" step="any" :required="config.enabled" class="input w-full" @input="setThreshold" /></label>
   <p v-if="config.probe_enabled !== false && config.threshold_percent == null" class="text-xs leading-5 text-muted">{{ t('autoConfig.degradation.thresholdRequired') }}</p>
   <div v-if="config.probe_enabled !== false" class="flex flex-wrap items-center gap-2" data-testid="candy-retest-setting">
    <label class="flex items-center gap-2 text-sm"><input :checked="config.candy_retest_enabled !== false" data-testid="degradation-candy-retest" type="checkbox" @change="config.candy_retest_enabled = ($event.target as HTMLInputElement).checked" />{{ t('autoConfig.degradation.candyRetest') }}</label>
    <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauthDegradationCandyRetest" :user-id="userId" />
   </div>
   <div class="flex flex-wrap items-center gap-2"><label class="flex items-center gap-2 text-sm"><input :checked="config.upstream_429_enabled !== false" data-testid="degradation-429-enabled" type="checkbox" @change="config.upstream_429_enabled = ($event.target as HTMLInputElement).checked" />{{ t('autoConfig.degradation.upstream429') }}</label><NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauthDegradation429" :user-id="userId" /></div>
   <div v-if="config.upstream_429_enabled !== false" class="grid gap-3 sm:grid-cols-2">
    <label class="block text-sm">{{ t('autoConfig.degradation.upstreamErrorThreshold') }}<input v-model.number="config.upstream_error_threshold_percent" data-testid="degradation-error-threshold" type="number" min="0.01" max="100" step="any" required class="input mt-2 w-full" /></label>
    <label class="block text-sm">{{ t('autoConfig.degradation.upstream429ShareThreshold') }}<input v-model.number="config.upstream_429_share_threshold_percent" data-testid="degradation-429-threshold" type="number" min="0.01" max="100" step="any" required class="input mt-2 w-full" /></label>
   </div>
   <p class="text-xs leading-5 text-muted">{{ t('autoConfig.degradation.upstream429Hint') }}</p>
   <div v-if="config.upstream_429_enabled !== false" class="space-y-3 rounded-2xl p-3 bg-surface-2" data-testid="independent-429">
    <div class="flex flex-wrap items-center gap-2"><label class="flex items-center gap-2 text-sm"><input v-model="independent.enabled" type="checkbox" data-testid="independent-429-enabled" />{{ t('autoConfig.degradation.independentEnable') }}</label><NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauth429IndependentTests" :user-id="userId" /></div>
    <p class="text-xs leading-5 text-muted">{{ t('autoConfig.degradation.independentHint') }}</p>
    <div class="grid gap-3 sm:grid-cols-2">
     <label class="block text-sm">{{ t('autoConfig.degradation.independentSamples') }}<input v-model.number="independent.min_samples" data-testid="independent-429-samples" :disabled="!independent.enabled" type="number" min="20" max="200" step="1" :required="independent.enabled" class="input mt-2 w-full" /></label>
    </div>
    <p class="text-xs leading-5 text-muted">{{ t('autoConfig.degradation.independentScope') }}</p>
   </div>
   <p v-if="missingDegradationConfirmation(config)" role="status" class="text-xs text-muted">{{ t('autoConfig.degradation.conditionsRequired') }}</p>
  </fieldset>
  <fieldset class="space-y-2">
   <legend class="mb-2 text-sm font-medium">{{ t('autoConfig.degradation.actions') }}</legend>
   <div class="flex flex-wrap gap-x-6 gap-y-3">
    <label class="flex items-center gap-2 text-sm"><input :checked="config.limit_concurrency !== false" data-testid="degradation-limit-concurrency" type="checkbox" @change="config.limit_concurrency = ($event.target as HTMLInputElement).checked" />{{ t('autoConfig.degradation.limitConcurrency') }}</label>
    <label class="flex items-center gap-2 text-sm"><input :checked="config.limit_models !== false" data-testid="degradation-limit-models" type="checkbox" @change="config.limit_models = ($event.target as HTMLInputElement).checked" />{{ t('autoConfig.degradation.limitModels') }}</label>
    <label class="flex items-center gap-2 text-sm"><input v-model="config.limit_groups" data-testid="degradation-limit-groups" type="checkbox" />{{ t('autoConfig.degradation.limitGroups') }}</label>
   </div>
   <p v-if="config.limit_concurrency === false && config.limit_models === false && !config.limit_groups" role="status" class="text-xs text-muted">{{ t('autoConfig.degradation.actionsRequired') }}</p>
  </fieldset>
  <label v-if="config.limit_concurrency !== false" class="block text-sm font-medium sm:max-w-xs">{{ t('autoConfig.degradation.concurrency') }}<input v-model.number="config.target_concurrency" data-testid="degradation-concurrency" type="number" min="1" max="10000" step="1" required class="input mt-2 w-full" /></label>
  <fieldset v-if="config.limit_models !== false" class="space-y-2"><legend class="mb-2 text-sm font-medium">{{ t('autoConfig.degradation.models') }}</legend>
   <div data-testid="degradation-models"><ModelWhitelistSelector v-model="config.models" :platforms="['openai', 'anthropic', 'gemini', 'antigravity', 'grok']" :show-sync-button="false" /></div>
   <p v-if="!config.models.length" role="status" class="text-sm text-muted">{{ t('autoConfig.degradation.empty') }}</p>
  </fieldset>
  <fieldset v-if="config.limit_groups" class="space-y-2" data-testid="degradation-groups"><legend class="mb-2 text-sm font-medium">{{ t('autoConfig.degradation.groups') }}</legend>
   <p class="text-xs leading-5 text-muted">{{ t('autoConfig.degradation.groupsHint') }}</p>
   <div class="grid max-h-48 gap-2 overflow-y-auto rounded-2xl p-3 sm:grid-cols-2 bg-surface-2">
    <label v-for="group in groups" :key="group.id" class="flex min-w-0 items-center gap-2 text-sm"><input v-model="config.group_ids" :value="group.id" :data-testid="'degradation-group-' + group.id" type="checkbox" /><span class="break-words">{{ group.name }} <small class="text-muted">{{ group.platform }} · #{{ group.id }}</small></span></label>
    <label v-for="id in unavailableGroups" :key="id" class="flex items-center gap-2 text-sm text-muted"><input v-model="config.group_ids" :value="id" :data-testid="'degradation-group-' + id" type="checkbox" /><span>#{{ id }} · {{ t('autoConfig.degradation.unavailableGroup') }}</span></label>
    <p v-if="!groups.length && !unavailableGroups.length" class="text-sm text-muted sm:col-span-2">{{ t('autoConfig.noGroups') }}</p>
   </div>
   <p v-if="!config.group_ids?.length" role="status" class="text-xs text-muted">{{ t('autoConfig.degradation.groupsRequired') }}</p>
  </fieldset>
  <p class="text-xs leading-5 text-muted">{{ t('autoConfig.degradation.scope') }}</p>
 </section>
</template>
<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import ModelWhitelistSelector from '@/components/account/ModelWhitelistSelector.vue'
import type { Group } from '@/types'
import type { OAuthDegradationConfig } from '@/utils/oauthDegradation'
import { missingDegradationConfirmation } from '@/utils/oauthDegradation'
const props = withDefaults(defineProps<{ modelValue: OAuthDegradationConfig; groups?: Group[]; userId?: number }>(), { groups: () => [] })
const { t } = useI18n()
const config = computed(() => props.modelValue)
watch(() => props.modelValue, value => {
 if (!value.independent_429) value.independent_429 = { enabled: false, min_samples: 20 }
}, { immediate: true })
const independent = computed(() => config.value.independent_429!)
const unavailableGroups = computed(() => (config.value.group_ids ?? []).filter(id => !props.groups.some(group => group.id === id)))
function setThreshold(event: Event) { const text = (event.target as HTMLInputElement).value; config.value.threshold_percent = text === '' ? null : Number(text) }
</script>
