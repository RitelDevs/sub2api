import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getModelReasoning } from '@/api/admin/accounts'
import type { Account, ClaudeModel } from '@/types'
import type { TestSession } from './useAccountTestSession'

const fallbackLevels = ['low', 'medium', 'high']
const levelLabels: Record<string, string> = {
  low: 'reasoningLow', medium: 'reasoningMedium', high: 'reasoningHigh', none: 'reasoningNone',
  minimal: 'reasoningMinimal', xhigh: 'reasoningXHigh', max: 'reasoningMax', ultra: 'reasoningUltra'
}

export function useIntelligenceModels(
  props: { account: Account | null },
  session: Ref<TestSession | null>,
  models: Ref<ClaudeModel[]>,
  loadingModels: Ref<boolean>
) {
  const { t } = useI18n()
  const defaultModel = computed(() => props.account?.platform === 'anthropic' ? 'claude-opus-5-5' : 'gpt-6-astra')
  const modelId = ref(defaultModel.value)
  const reasoningEffort = ref('medium')
  const reasoningLevels = ref([...fallbackLevels])
  const reasoningOptions = computed(() => reasoningLevels.value.map(value => ({
    value,
    label: levelLabels[value] ? t(`admin.accounts.pelicanTest.${levelLabels[value]}`) : value
  })))
  const modelOptions = computed(() => {
    const choices = new Map<string, string | undefined>(models.value.map(model => [model.id, model.display_name?.trim()]))
    // Only expose configured public names, never the upstream targets or wildcards.
    const mapping = props.account?.credentials?.model_mapping
    if (mapping && typeof mapping === 'object' && !Array.isArray(mapping)) {
      for (const id of Object.keys(mapping)) {
        if (id.trim() && !id.includes('*') && !choices.has(id)) choices.set(id, undefined)
      }
    }
    return Array.from(choices, ([value, name]) => ({ value, label: name && name !== value ? `${value} (${name})` : value }))
  })

  watch(session, current => {
    if (!current) return
    modelId.value = defaultModel.value
    reasoningLevels.value = [...fallbackLevels]
    reasoningEffort.value = 'medium'
  })
  watch(models, () => {
    if (!session.value || loadingModels.value || modelId.value !== defaultModel.value) return
    const options = modelOptions.value
    if (options.length && !options.some(option => option.value === modelId.value)) modelId.value = options[0].value
  })
  watch([session, () => modelId.value.trim()], async ([current, model], _, cleanup) => {
    if (!current || !model) return
    let stale = false
    cleanup(() => { stale = true })
    try {
      const result = await getModelReasoning(current.accountId, model)
      if (stale || current.signal.aborted) return
      const levels = [...result.supported_reasoning_levels]
      reasoningLevels.value = levels
      // An empty list delegates to the upstream default. Do not send an explicit "none".
      reasoningEffort.value = levels.includes(result.default_reasoning_level)
        ? result.default_reasoning_level : levels[0] || ''
    } catch {
      if (stale || current.signal.aborted) return
      reasoningLevels.value = [...fallbackLevels]
      if (!fallbackLevels.includes(reasoningEffort.value)) reasoningEffort.value = 'medium'
    }
  }, { immediate: true })

  return { defaultModel, modelId, modelOptions, reasoningEffort, reasoningLevels, reasoningOptions }
}
