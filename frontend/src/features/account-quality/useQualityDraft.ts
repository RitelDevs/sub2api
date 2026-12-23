import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import * as groupsAPI from '@/api/admin/groups'
import { CANDY_PROMPT, STATE_PROBE_QUESTION } from '@/utils/intelligenceTest'
import {
  defaultQualityBPS,
  qualityBPSForm,
  copyQualityRuleConfig,
  qualityActionPayload,
  qualityJudgeConfigured,
  qualityBPSError
} from '@/utils/qualityRulePatch'
import type { QualityJudgeConfig, QualityPolicy, ScheduledTestPlan } from '@/types'

export function useQualityDraft(error: Ref<string>) {
  const { t } = useI18n()
  const judgeModels = ref<string[]>([])
  let judgeModelsRequest = 0
  function cancelJudgeModels() {
    judgeModelsRequest++
    judgeModels.value = []
  }
  onScopeDispose(cancelJudgeModels)
  function defaults() {
    return {
      model_id: 'gpt-6-astra',
      cron_expression: '*/30 * * * *',
      enabled: true,
      max_results: 100,
      auto_recover: false,
      pelican_config: {
        rule_name: '',
        question_kind: 'candy' as 'candy' | 'ciallo' | 'random_reasoning' | typeof STATE_PROBE_QUESTION,
        test_channel: 'account' as 'account' | 'bps',
        prompt: CANDY_PROMPT,
        reasoning_effort: 'high',
        parallel_count: 1,
        model_ids: [] as string[],
        quality: {
          trigger_on_upstream_5xx: false,
          oauth_401_max_rounds: 6,
          expected_answer: '21',
          action: 'remove_groups' as QualityPolicy['action'],
          remove_group_ids: [] as number[],
          remove_models: [] as string[],
          recovery_concurrency: 5,
          retest_rest_minutes: 0,
          auto_restore: false,
          judge: { group_id: 0, model_id: '', prompt: t('qualityOps.defaultJudgePrompt') } as QualityJudgeConfig,
          bps: defaultQualityBPS()
        }
      }
    }
  }
  const form = ref(defaults())
  const removeModelsInput = ref('')
  // Keep imported/edit drafts in sync, but render the raw text while typing so
  // trailing delimiters and whitespace survive normalization of the model array.
  watch(
    () => form.value.pelican_config.quality.remove_models,
    (models) => {
      removeModelsInput.value = (models || []).join(', ')
    },
    { immediate: true, deep: true, flush: 'sync' }
  )
  function updateRemoveModelsInput(event: Event) {
    const text = (event.target as HTMLInputElement).value
    form.value.pelican_config.quality.remove_models = [
      ...new Set(
        text
          .split(/[,，\r\n]+/)
          .map((model) => model.trim())
          .filter(Boolean)
      )
    ]
    removeModelsInput.value = text
  }
  const isProbe = computed(() => form.value.pelican_config.question_kind === STATE_PROBE_QUESTION)
  const isCiallo = computed(() => form.value.pelican_config.question_kind === 'ciallo')
  const isRandom = computed(() => form.value.pelican_config.question_kind === 'random_reasoning')
  const bps = computed(() => form.value.pelican_config.quality.bps)
  function useCandy() {
    form.value.pelican_config.prompt = CANDY_PROMPT
    form.value.pelican_config.quality.expected_answer = '21'
  }
  function ownedModelRemoved(model: string) {
    form.value.pelican_config.model_ids = form.value.pelican_config.model_ids.filter((value) => value !== model)
    if (form.value.model_id === model) form.value.model_id = form.value.pelican_config.model_ids[0] || ''
  }
  function reusedForm(
    rule: Pick<ScheduledTestPlan, 'model_id' | 'cron_expression' | 'enabled' | 'max_results' | 'pelican_config'>
  ): ReturnType<typeof defaults> {
    if (!rule.pelican_config) throw new Error('qualityOps.copyUnsupported')
    const config = copyQualityRuleConfig(rule.pelican_config),
      draft = defaults()
    return {
      ...draft,
      model_id: rule.model_id,
      cron_expression: rule.cron_expression,
      enabled: rule.enabled,
      max_results: rule.max_results,
      pelican_config: {
        ...draft.pelican_config,
        ...config,
        rule_name: config.rule_name || '',
        question_kind:
          config.question_kind === 'state_probe' ||
          config.question_kind === 'random_reasoning' ||
          config.question_kind === 'ciallo'
            ? config.question_kind
            : 'candy',
        test_channel: config.test_channel || 'account',
        model_ids: (config.model_ids || []).filter((model) => model !== rule.model_id),
        quality: {
          ...draft.pelican_config.quality,
          ...config.quality,
          oauth_401_max_rounds: config.quality.oauth_401_max_rounds ?? 0,
          judge: config.quality.judge || draft.pelican_config.quality.judge,
          bps: qualityBPSForm(config.quality.bps)
        }
      }
    }
  }

  function loadPlan(plan: ScheduledTestPlan) {
    form.value = {
      ...defaults(),
      model_id: plan.model_id,
      cron_expression: plan.cron_expression,
      enabled: plan.enabled,
      max_results: plan.max_results,
      pelican_config: { ...defaults().pelican_config, ...JSON.parse(JSON.stringify(plan.pelican_config || {})) }
    }
    form.value.pelican_config.model_ids = (form.value.pelican_config.model_ids || []).filter(
      (model) => model !== form.value.model_id
    )
    form.value.pelican_config.quality.trigger_on_upstream_5xx ??= false
    form.value.pelican_config.quality.oauth_401_max_rounds ??= 0
    form.value.pelican_config.quality.retest_rest_minutes ??= 0
    form.value.pelican_config.quality.judge ||= defaults().pelican_config.quality.judge
    form.value.pelican_config.quality.bps = qualityBPSForm(form.value.pelican_config.quality.bps)
  }
  function selectJudgeKind(event: Event) {
    const judge = form.value.pelican_config.quality.judge
    judge.kind = (event.target as HTMLSelectElement).value === 'jev' ? 'jev' : 'llm'
    if (judge.kind === 'jev') {
      judge.group_id = 0
      judge.model_id = ''
    }
    void loadJudgeModels()
  }
  async function loadJudgeModels() {
    const request = ++judgeModelsRequest
    const id = form.value.pelican_config.quality.judge.group_id
    judgeModels.value = []
    if (!id || form.value.pelican_config.quality.judge.kind === 'jev') return
    try {
      const models = await groupsAPI.getModelAllowlistCandidates(id)
      if (request === judgeModelsRequest) judgeModels.value = models
    } catch {
      if (request === judgeModelsRequest) error.value = t('qualityOps.judgeModelsUnavailable')
    }
  }
  // 探针规则不发题目、不走判题模型：提交前去掉题目、参考答案和判题配置，并行固定为 1。
  // BPS 设置只随「开启 BPS」提交。
  function payload() {
    const judge = form.value.pelican_config.quality.judge
    if (!isProbe.value && !isCiallo.value && !qualityJudgeConfigured(judge))
      throw new Error(t('qualityOps.configureJudge'))
    if (form.value.pelican_config.quality.action === 'enable_bps') {
      if (!isProbe.value) throw new Error(t('qualityOps.bpsRequiresProbe'))
      const invalid = qualityBPSError(bps.value)
      if (invalid) throw new Error(t(invalid))
    }
    const model_ids = isProbe.value
      ? [form.value.model_id]
      : [...new Set([form.value.model_id, ...form.value.pelican_config.model_ids].map((model) => model.trim()))]
    if (model_ids.some((model) => !model || model.length > 100)) throw new Error(t('qualityOps.modelRequired'))
    if (model_ids.length > 50 || model_ids.length * form.value.pelican_config.parallel_count > 100)
      throw new Error(t('qualityOps.tooManyModelSamples'))
    const max_results = Math.max(
      form.value.max_results,
      model_ids.length * form.value.pelican_config.parallel_count
    )
    const quality = form.value.pelican_config.quality
    let nextQuality: QualityPolicy
    try {
      nextQuality = qualityActionPayload(quality)
    } catch (cause) {
      throw new Error(t(cause instanceof Error ? cause.message : 'qualityOps.error'))
    }
    if (nextQuality.action === 'isolate_models' && isProbe.value)
      throw new Error(t('qualityOps.isolationRequiresCandy'))
    if (isCiallo.value) {
      nextQuality.expected_answer = ''
      delete nextQuality.judge
      return {
        ...form.value,
        max_results,
        pelican_config: { ...form.value.pelican_config, model_ids, prompt: 'ciallo', quality: nextQuality }
      }
    }
    if (isRandom.value) {
      nextQuality.expected_answer = ''
      return {
        ...form.value,
        max_results,
        pelican_config: {
          ...form.value.pelican_config,
          model_ids,
          prompt: '',
          random_question: undefined,
          quality_batch: undefined,
          quality: nextQuality
        }
      }
    }
    if (!isProbe.value)
      return {
        ...form.value,
        max_results,
        pelican_config: { ...form.value.pelican_config, model_ids, quality: nextQuality }
      }
    nextQuality.expected_answer = ''
    delete nextQuality.judge
    return {
      ...form.value,
      pelican_config: {
        ...form.value.pelican_config,
        model_ids,
        prompt: '',
        parallel_count: 1,
        quality: nextQuality
      }
    }
  }

  return {
    form,
    defaults,
    useCandy,
    loadPlan,
    reusedForm,
    isProbe,
    isCiallo,
    isRandom,
    payload,
    ownedModelRemoved,
    removeModelsInput,
    updateRemoveModelsInput,
    judgeModels,
    selectJudgeKind,
    loadJudgeModels,
    cancelJudgeModels
  }
}
export type QualityDraft = ReturnType<typeof useQualityDraft>
export type RuleForm = QualityDraft['form']['value']
