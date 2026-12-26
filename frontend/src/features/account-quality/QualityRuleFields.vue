<template>
  <div v-if="editsField('test')" class="space-y-2">
    <label class="block space-y-1">
      <span>
        {{ t('qualityOps.questionKind') }}
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.ciallo" :user-id="auth.user?.id" />
      </span>
      <select
        v-model="form.pelican_config.question_kind"
        class="input"
        data-testid="quality-question-kind"
        @change="emit('question')"
      >
        <option value="candy">{{ t('qualityOps.questionCandy') }}</option>
        <option value="ciallo">{{ t('qualityOps.ciallo.title') }}</option>
        <option value="random_reasoning">{{ t('qualityOps.questionRandom') }}</option>
        <option :value="STATE_PROBE_QUESTION">{{ t('qualityOps.questionStateProbe') }}</option>
      </select>
    </label>
    <p v-if="isProbe" class="text-sm text-ink-muted" data-testid="quality-probe-hint">
      {{ t('qualityOps.probeHint') }}
    </p>
    <label v-else class="block space-y-1">
      <span>{{ t('qualityOps.testChannel') }}</span>
      <select
        v-model="form.pelican_config.test_channel"
        class="input"
        data-testid="quality-test-channel"
        @change="emit('channel')"
      >
        <option value="account">{{ t('qualityOps.accountChannel') }}</option>
        <option value="bps">{{ t('qualityOps.bpsChannel') }}</option>
      </select>
    </label>
    <p
      v-if="form.pelican_config.test_channel === 'bps'"
      class="text-sm text-ink-muted"
      data-testid="quality-bps-observation-hint"
    >
      {{ t('qualityOps.bpsObservationHint') }}
    </p>
  </div>
  <div class="grid gap-4 sm:grid-cols-2">
    <div v-if="editsField('model')" class="space-y-2 sm:col-span-2">
      <label :id="'field-' + fieldLabelScope + '-1'" class="block space-y-1">
        <span>{{ t(isProbe ? 'qualityOps.model' : 'qualityOps.models') }}</span>
        <input v-model.trim="form.model_id" required maxlength="100" class="input" placeholder="gpt-6-astra" />
      </label>
      <template v-if="!isProbe">
        <div v-for="(_, index) in form.pelican_config.model_ids" :key="index" class="flex gap-2">
          <input
            :aria-labelledby="'field-' + fieldLabelScope + '-1'"
            v-model.trim="form.pelican_config.model_ids[index]"
            required
            maxlength="100"
            class="input flex-1"
            data-testid="quality-extra-model"
            :aria-label="t('qualityOps.modelNumber', { n: index + 2 })"
            placeholder="gpt-6-sol"
          />
          <button
            type="button"
            class="btn btn-secondary"
            :aria-label="t('qualityOps.removeModelNumber', { n: index + 2 })"
            @click="form.pelican_config.model_ids.splice(index, 1)"
          >
            <Icon name="x" size="sm" />
          </button>
        </div>
      </template>
      <button
        v-if="!isProbe"
        type="button"
        class="btn btn-secondary btn-sm"
        data-testid="quality-add-model"
        :disabled="form.pelican_config.model_ids.length >= 49"
        @click="form.pelican_config.model_ids.push('')"
      >
        <Icon name="plus" size="xs" />
        {{ t('qualityOps.addModel') }}
      </button>
      <QualityModelShortcuts
        :selected-models="selectedTestModels"
        :user-id="auth.user?.id"
        :disabled="!isProbe && !canAddTestModel"
        @select="addTestModel"
      />
      <p class="text-sm text-ink-muted">
        {{ t(isProbe ? 'qualityOps.probeSingleModel' : 'qualityOps.modelsHint') }}
      </p>
    </div>
    <template v-if="editsField('schedule')">
      <QualityProbeSchedule v-if="isProbe" v-model="form.cron_expression" />
      <label v-else class="space-y-1">
        <span>{{ t('qualityOps.cron') }}</span>
        <input v-model.trim="form.cron_expression" required class="input" placeholder="*/30 * * * *" />
      </label>
    </template>
    <template v-if="editsField('test') && !isProbe">
      <label class="space-y-1">
        <span>{{ t('qualityOps.effort') }}</span>
        <select v-model="form.pelican_config.reasoning_effort" class="input">
          <option v-for="effort in ['minimal', 'low', 'medium', 'high', 'xhigh']" :key="effort">
            {{ effort }}
          </option>
        </select>
      </label>
      <label class="space-y-1">
        <span>{{ t('qualityOps.parallel') }}</span>
        <input
          v-model.number="form.pelican_config.parallel_count"
          type="number"
          min="1"
          max="8"
          required
          class="input"
        />
      </label>
    </template>
  </div>
  <template v-if="editsField('test') && !isProbe">
    <p v-if="isCiallo" class="text-sm text-ink-muted" data-testid="quality-ciallo-hint">
      {{ t('qualityOps.ciallo.ruleHint') }}
    </p>
    <p v-else-if="isRandom" class="text-sm text-ink-muted" data-testid="quality-random-hint">
      {{ t('qualityOps.randomHint') }}
    </p>
    <template v-else>
      <div>
        <div class="mb-2 flex items-center justify-between">
          <label for="quality-prompt">{{ t('qualityOps.prompt') }}</label>
          <button type="button" class="text-sm text-[var(--ritel-primary)]" @click="useCandy">
            {{ t('qualityOps.candy') }}
          </button>
        </div>
        <textarea
          id="quality-prompt"
          v-model="form.pelican_config.prompt"
          required
          maxlength="32000"
          rows="5"
          class="input text-sm"
        />
      </div>
      <label class="block space-y-1">
        <span>{{ t('qualityOps.answer') }}</span>
        <input v-model="form.pelican_config.quality.expected_answer" required maxlength="4000" class="input" />
      </label>
    </template>
    <fieldset v-if="!isCiallo" class="space-y-3 rounded-[18px] p-4 bg-surface-2">
      <legend class="px-2 font-medium">{{ t('qualityOps.judgeTitle') }}</legend>
      <label class="block space-y-1">
        <span>{{ t('qualityOps.judgeKind') }}</span>
        <select
          :value="form.pelican_config.quality.judge.kind || 'llm'"
          class="input"
          data-testid="quality-judge-kind"
          @change="selectJudgeKind"
        >
          <option value="llm">{{ t('qualityOps.judgeLLM') }}</option>
          <option value="jev">{{ t('qualityOps.judgeJev') }}</option>
        </select>
      </label>
      <p
        v-if="form.pelican_config.quality.judge.kind === 'jev'"
        class="text-sm text-ink-muted"
        data-testid="quality-jev-hint"
      >
        {{ t('qualityOps.judgeJevHint') }}
      </p>
      <div v-else class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-1">
          <span>{{ t('qualityOps.judgeGroup') }}</span>
          <select
            v-model.number="form.pelican_config.quality.judge.group_id"
            required
            class="input"
            @change="loadJudgeModels"
          >
            <option disabled :value="0">{{ t('qualityOps.selectJudgeGroup') }}</option>
            <option v-for="group in groups.filter((g) => g.status === 'active')" :key="group.id" :value="group.id">
              {{ group.name }} #{{ group.id }}
            </option>
          </select>
        </label>
        <label class="space-y-1">
          <span>{{ t('qualityOps.judgeModel') }}</span>
          <input
            v-model.trim="form.pelican_config.quality.judge.model_id"
            list="quality-judge-models"
            required
            maxlength="100"
            class="input"
            :placeholder="t('qualityOps.selectJudgeModel')"
          />
          <datalist id="quality-judge-models">
            <option v-for="model in judgeModels" :key="model" :value="model" />
          </datalist>
        </label>
      </div>
      <label class="block space-y-1">
        <span>{{ t('qualityOps.judgePrompt') }}</span>
        <textarea
          v-model="form.pelican_config.quality.judge.prompt"
          required
          maxlength="16000"
          rows="3"
          class="input text-sm"
        />
      </label>
      <p class="text-sm text-ink-muted">
        {{ t(form.pelican_config.quality.judge.kind === 'jev' ? 'qualityOps.jevGrading' : 'qualityOps.grading') }}
      </p>
    </fieldset>
  </template>
  <fieldset
    v-if="editsField('action') && form.pelican_config.test_channel !== 'bps'"
    class="space-y-3 rounded-[18px] p-4 bg-surface-2"
  >
    <legend class="px-2 font-medium">
      {{ t(isProbe ? 'qualityOps.probeFailureAction' : 'qualityOps.failureAction') }}
    </legend>
    <label class="flex items-center gap-2">
      <input
        v-model="form.pelican_config.quality.action"
        type="radio"
        value="observe_only"
        data-testid="quality-action-observe-only"
      />
      {{ t('qualityOps.observeOnly') }}
    </label>
    <label class="flex items-center gap-2">
      <input
        v-model="form.pelican_config.quality.action"
        type="radio"
        value="remove_groups"
        data-testid="quality-action-remove-groups"
      />
      {{ t('qualityOps.removeGroups') }}
    </label>
    <label v-if="!isProbe" class="flex items-center gap-2">
      <input
        v-model="form.pelican_config.quality.action"
        type="radio"
        value="isolate_models"
        data-testid="quality-action-isolate-models"
      />
      {{ t('qualityOps.isolateModels') }}
    </label>
    <p
      v-if="form.pelican_config.quality.action === 'isolate_models'"
      class="pl-6 text-sm text-ink-muted"
      data-testid="quality-isolation-help"
    >
      {{ t('qualityOps.isolationHelp') }}
    </p>
    <div
      v-if="qualityUsesGroups(form.pelican_config.quality.action)"
      class="grid max-h-40 gap-2 overflow-auto pl-6 sm:grid-cols-2"
    >
      <label v-for="group in groups" :key="group.id" class="flex items-center gap-2 text-sm">
        <input
          v-model="form.pelican_config.quality.remove_group_ids"
          type="checkbox"
          :value="group.id"
          :data-testid="`quality-target-group-${group.id}`"
        />
        {{ group.name }} #{{ group.id }}
      </label>
    </div>
    <label class="flex items-center gap-2">
      <input
        v-model="form.pelican_config.quality.action"
        type="radio"
        value="disable_scheduling"
        data-testid="quality-action-disable-scheduling"
      />
      {{ t('qualityOps.disableScheduling') }}
    </label>
    <label class="flex items-center gap-2">
      <input
        v-model="form.pelican_config.quality.action"
        type="radio"
        value="remove_models"
        data-testid="quality-action-remove-models"
      />
      {{ t('qualityOps.removeModels') }}
    </label>
    <label v-if="form.pelican_config.quality.action === 'remove_models'" class="block space-y-1 pl-6">
      <span>{{ t('qualityOps.removeModelsInput') }}</span>
      <input
        :value="removeModelsInput"
        class="input"
        data-testid="quality-remove-models-input"
        placeholder="gpt-6-astra, gpt-5.6-sol"
        @input="updateRemoveModelsInput"
      />
      <span class="block text-xs text-ink-muted">{{ t('qualityOps.cooldownRecoveryHint') }}</span>
    </label>
    <p
      v-if="form.pelican_config.quality.action === 'remove_models'"
      class="pl-6 text-sm text-ink-muted"
      data-testid="quality-model-independence"
    >
      {{ t('qualityOps.cooldownPerModelHint') }}
    </p>
    <label v-if="form.pelican_config.quality.action === 'remove_models'" class="block space-y-1 pl-6">
      <span>{{ t('qualityOps.recoveryConcurrency') }}</span>
      <input
        v-model.number="form.pelican_config.quality.recovery_concurrency"
        type="number"
        min="1"
        max="10000"
        class="input"
        data-testid="quality-recovery-concurrency"
      />
    </label>
    <div
      v-if="qualityUsesRetestRest(form.pelican_config.quality.action)"
      class="space-y-1"
      data-testid="quality-retest-rest-setting"
    >
      <div class="flex items-center gap-2">
        <label for="quality-retest-rest">{{ t('qualityOps.retestRest') }}</label>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.qualityRetestRest" :user-id="auth.user?.id" />
      </div>
      <input
        id="quality-retest-rest"
        v-model.number="form.pelican_config.quality.retest_rest_minutes"
        type="number"
        min="0"
        max="10080"
        step="1"
        required
        class="input"
        data-testid="quality-retest-rest"
      />
      <p class="text-xs text-ink-muted">{{ t('qualityOps.retestRestHint') }}</p>
    </div>
    <template v-if="isProbe">
      <label class="flex items-center gap-2">
        <input
          v-model="form.pelican_config.quality.action"
          type="radio"
          value="enable_bps"
          data-testid="quality-action-enable-bps"
        />
        {{ t('qualityOps.enableBPS') }}
      </label>
      <QualityBPSSettings
        v-if="form.pelican_config.quality.action === 'enable_bps'"
        v-model:bps="form.pelican_config.quality.bps"
        v-model:auto-restore="form.pelican_config.quality.auto_restore"
        class="pl-6"
        :target-groups="bpsTargetGroups"
        :show-auto-restore="editsField('restore')"
      />
    </template>
  </fieldset>
  <template
    v-if="editsField('restore') && !bpsSettingsShown && form.pelican_config.quality.action !== 'observe_only'"
  >
    <QualityBPSRestoreOptions
      v-if="form.pelican_config.quality.action === 'enable_bps'"
      v-model:bps="form.pelican_config.quality.bps"
      v-model:auto-restore="form.pelican_config.quality.auto_restore"
      class="text-sm"
      always-show-hold
    />
    <template v-else>
      <label class="flex items-center gap-2">
        <input
          v-model="form.pelican_config.quality.auto_restore"
          type="checkbox"
          data-testid="quality-auto-restore"
        />
        {{ t('qualityOps.autoRestore') }}
      </label>
      <p class="text-sm text-ink-muted">
        {{
          t(
            form.pelican_config.quality.action === 'isolate_models'
              ? 'qualityOps.isolationRestoreHelp'
              : 'qualityOps.restoreHelp'
          )
        }}
      </p>
    </template>
  </template>
  <div v-if="editsField('oauth401')" class="space-y-1" data-testid="quality-oauth-401-setting">
    <div class="flex items-center gap-2">
      <label for="quality-oauth-401-max-rounds">{{ t('qualityOps.oauth401MaxRounds') }}</label>
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.qualityOAuth401Cleanup" :user-id="auth.user?.id" />
    </div>
    <input
      id="quality-oauth-401-max-rounds"
      v-model.number="form.pelican_config.quality.oauth_401_max_rounds"
      type="number"
      min="0"
      max="100"
      step="1"
      required
      class="input"
      data-testid="quality-oauth-401-max-rounds"
      aria-describedby="quality-oauth-401-hint"
    />
    <p id="quality-oauth-401-hint" class="text-xs text-ink-muted">{{ t('qualityOps.oauth401MaxRoundsHint') }}</p>
  </div>
  <template v-if="editsField('trigger')">
    <label class="flex items-center gap-2">
      <input
        v-model="form.pelican_config.quality.trigger_on_upstream_5xx"
        type="checkbox"
        data-testid="quality-trigger-5xx"
      />
      {{ t('qualityOps.trigger5xx') }}
    </label>
    <p class="text-sm text-ink-muted">{{ t('qualityOps.trigger5xxHint') }}</p>
  </template>
  <label v-if="editsField('retention')" class="block space-y-1">
    <span>{{ t('qualityOps.maxResults') }}</span>
    <input
      v-model.number="form.max_results"
      type="number"
      min="1"
      max="200"
      required
      class="input"
      data-testid="quality-copy-max-results"
    />
  </label>
  <label v-if="editsField('enabled')" class="flex items-center gap-2">
    <input v-model="form.enabled" type="checkbox" data-testid="quality-rule-enabled" />
    {{ t('qualityOps.enabled') }}
  </label>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import Icon from '@/components/icons/Icon.vue'
import { storeToRefs } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import QualityProbeSchedule from '@/components/admin/operations/QualityProbeSchedule.vue'
import QualityModelShortcuts from '@/components/admin/operations/QualityModelShortcuts.vue'
import QualityBPSSettings from '@/components/admin/operations/QualityBPSSettings.vue'
import QualityBPSRestoreOptions from '@/components/admin/operations/QualityBPSRestoreOptions.vue'
import { STATE_PROBE_QUESTION } from '@/utils/intelligenceTest'
import { qualityUsesGroups, qualityUsesRetestRest, type QualityRuleField } from '@/utils/qualityRulePatch'
import type { QualityDraft } from './useQualityDraft'

const props = defineProps<{ draft: QualityDraft; fields?: QualityRuleField[] }>()
const emit = defineEmits<{ question: []; channel: [] }>()
const { t } = useI18n()
const fieldLabelScope = useId()
const auth = useAuthStore()
const { groups } = storeToRefs(useAccountQualityStore())
const {
  form,
  isProbe,
  isCiallo,
  isRandom,
  judgeModels,
  useCandy,
  selectJudgeKind,
  loadJudgeModels,
  removeModelsInput,
  updateRemoveModelsInput
} = props.draft
function editsField(field: QualityRuleField) {
  return !props.fields || props.fields.includes(field)
}
const selectedTestModels = computed(() =>
  [form.value.model_id, ...(isProbe.value ? [] : form.value.pelican_config.model_ids)]
    .map((model) => model.trim())
    .filter(Boolean)
)
const canAddTestModel = computed(
  () =>
    !form.value.model_id.trim() ||
    form.value.pelican_config.model_ids.some((model) => !model.trim()) ||
    form.value.pelican_config.model_ids.length < 49
)
function addTestModel(model: string) {
  if (selectedTestModels.value.includes(model)) return
  if (isProbe.value || !form.value.model_id.trim()) {
    form.value.model_id = model
    return
  }
  const models = form.value.pelican_config.model_ids
  const empty = models.findIndex((value) => !value.trim())
  if (empty >= 0) models[empty] = model
  else if (models.length < 49) models.push(model)
}
// BPS 设置可见时，「满血后自动关闭 BPS」放在设置里，底部的通用恢复开关不再重复出现。
const bpsSettingsShown = computed(
  () => editsField('action') && isProbe.value && form.value.pelican_config.quality.action === 'enable_bps'
)
// 与账号批量编辑的 403 目标分组候选一致：OpenAI 分组，非简易模式下另含混合分组。
const bpsTargetGroups = computed(() =>
  groups.value.filter(
    (group) => group.platform === 'openai' || (!auth.isSimpleMode && group.platform === 'composite')
  )
)
</script>

<style scoped>
label,
legend {
  @apply text-sm;
}
.input {
  @apply w-full;
}
button:disabled {
  @apply cursor-not-allowed opacity-40;
}
</style>
