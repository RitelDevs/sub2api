<template>
  <section class="card space-y-5 p-5 sm:p-6" aria-labelledby="strict-patrol-heading">
    <div class="flex flex-wrap items-center gap-2">
      <AppHeading as="h2" variant="section" id="strict-patrol-heading">{{ t('qualityOps.strictPatrol.title') }}</AppHeading>
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.strictQualityPatrol" :user-id="userId" />
    </div>
    <div v-if="loading" class="skeleton h-32" role="status" :aria-label="t('qualityOps.loading')" />
    <div v-else-if="!draft" role="alert" class="flex flex-wrap items-center gap-3 text-[var(--ritel-danger)]">
      {{ error }}
      <button type="button" class="btn btn-secondary" @click="load">{{ t('qualityOps.retry') }}</button>
    </div>
    <form v-else data-testid="strict-patrol-form" class="space-y-5" @submit.prevent="save">
      <fieldset class="min-w-0 space-y-5" :disabled="saving" @input="saved = false">
        <SwitchField v-model="draft.enabled" :label="t('qualityOps.strictPatrol.enabled')"
          :hint="t('qualityOps.strictPatrol.hint')" data-testid="strict-patrol-enabled" @update:model-value="saved = false" />
        <fieldset class="min-w-0 space-y-2">
          <legend class="font-medium">{{ t('qualityOps.strictPatrol.groups') }}</legend>
          <p class="text-sm text-ink-muted">{{ t('qualityOps.strictPatrol.groupsHint') }}</p>
          <div v-if="store.groupsError" role="alert" class="flex flex-wrap items-center gap-3 text-[var(--ritel-danger)]">
            {{ store.groupsError }}
            <button type="button" class="btn btn-secondary" @click="store.refreshGroups()">{{ t('qualityOps.retry') }}</button>
          </div>
          <div v-if="groups.length" class="choice-list sm:grid-cols-2 lg:grid-cols-3">
            <label v-for="group in groups" :key="group.id">
              <input v-model="draft.group_ids" type="checkbox" :value="group.id"
                :disabled="draft.group_ids.length >= 100 && !draft.group_ids.includes(group.id)" />
              <span>{{ group.name }} <span class="text-ink-muted">#{{ group.id }}</span></span>
            </label>
          </div>
          <p v-else-if="!store.groupsError" class="text-sm text-ink-muted">{{ t('qualityOps.strictPatrol.noGroups') }}</p>
        </fieldset>
        <div class="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label class="grid min-w-0 gap-1">{{ t('qualityOps.strictPatrol.model') }}
            <input v-model.trim="draft.model_id" class="input w-full" data-testid="strict-patrol-model" :required="draft.enabled" />
          </label>
          <label class="grid min-w-0 gap-1">{{ t('qualityOps.strictPatrol.effort') }}
            <select v-model="draft.reasoning_effort" class="input w-full">
              <option value="">—</option>
              <option v-for="effort in efforts" :key="effort" :value="effort">{{ effort }}</option>
            </select>
          </label>
          <label v-for="field in thresholds" :key="field.key" class="grid min-w-0 gap-1">
            {{ t(`qualityOps.strictPatrol.${field.label}`) }}
            <input v-model.number="draft[field.key]" type="number" :min="draft.enabled ? field.min : 0" :max="field.max"
              :data-testid="`strict-patrol-${field.key.replace(/_/g, '-')}`" class="input w-full" required />
          </label>
          <label class="grid min-w-0 gap-1">{{ t('qualityOps.strictPatrol.cron') }}
            <input v-model.trim="draft.cron_expression" class="input w-full" :required="draft.enabled" />
          </label>
        </div>
        <p class="text-sm text-ink-muted">{{ t('qualityOps.strictPatrol.confirmRoundsHint') }}</p>
      </fieldset>
      <p class="text-sm text-[var(--ritel-orange-deep)]">{{ t('qualityOps.strictPatrol.actionNote') }}</p>
      <p v-if="error" role="alert" class="text-[var(--ritel-danger)]">{{ error }}</p>
      <p v-if="saved" role="status" class="text-[var(--ritel-leaf-deep)]">{{ t('qualityOps.strictPatrol.saved') }}</p>
      <button type="submit" class="btn btn-primary" data-testid="strict-patrol-save" :disabled="saving || (draft.enabled && !draft.group_ids.length)">
        {{ t(saving ? 'qualityOps.submitting' : 'qualityOps.strictPatrol.save') }}
      </button>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { getStrictQualityPatrol, updateStrictQualityPatrol, type StrictQualityPatrolConfig } from '@/api/admin/accountQuality'
import { useAccountQualityStore } from '@/stores/accountQuality'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { QualitySession } from './useQualitySession'

const props = defineProps<{ userId: number; session: QualitySession }>()
const { t } = useI18n()
const store = useAccountQualityStore()
const efforts = ['minimal', 'low', 'medium', 'high', 'xhigh']
const draft = ref<StrictQualityPatrolConfig>()
const loading = ref(false)
const saving = ref(false)
const saved = ref(false)
const error = ref('')
const groups = computed(() => {
  const known = new Set(store.groups.map(group => group.id))
  const missing = (draft.value?.group_ids ?? []).filter(id => !known.has(id))
  return [...store.groups, ...missing.map(id => ({ id, name: '' }))]
})
const thresholds = computed(() => [
  { key: 'parallel_count', label: 'parallelCount', min: 1, max: 64 },
  { key: 'min_correct', label: 'minCorrect', min: 1, max: draft.value?.enabled ? draft.value.parallel_count : 1000 },
  { key: 'min_reasoning_tokens', label: 'minReasoningTokens', min: 0, max: 100000000 },
  { key: 'confirm_rounds', label: 'confirmRounds', min: 1, max: 10 },
  { key: 'max_results', label: 'maxResults', min: draft.value?.parallel_count || 1, max: 200 },
] as const)

function copy(config: StrictQualityPatrolConfig) {
  return { ...config, group_ids: [...(config.group_ids ?? [])] }
}
async function load() {
  if (loading.value || saving.value) return
  const current = props.session.capture()
  loading.value = true
  error.value = ''
  try {
    const config = await getStrictQualityPatrol()
    if (current()) draft.value = copy(config)
  } catch (cause) {
    if (current()) error.value = extractApiErrorMessage(cause, t('qualityOps.error'))
  } finally {
    if (current()) loading.value = false
  }
}
async function save() {
  if (!draft.value || saving.value || !props.session.isAdmin.value) return
  const current = props.session.capture()
  saving.value = true
  saved.value = false
  error.value = ''
  try {
    const config = await updateStrictQualityPatrol(copy(draft.value))
    if (!current()) return
    draft.value = copy(config)
    saved.value = true
    void store.refreshRules(true)
  } catch (cause) {
    if (current()) error.value = extractApiErrorMessage(cause, t('qualityOps.error'))
  } finally {
    if (current()) saving.value = false
  }
}
onMounted(() => {
  if (!store.groups.length && !store.groupsError) void store.refreshGroups()
  void load()
})
</script>
