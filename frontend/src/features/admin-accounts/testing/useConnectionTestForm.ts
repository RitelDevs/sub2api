import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account, ClaudeModel } from '@/types'
import { isExcelBPSEligible } from '@/utils/excelBPSEligibility'

const geminiPriority = [
  'gemini-3.1-flash-image', 'gemini-2.5-flash-image', 'gemini-3.5-flash', 'gemini-2.5-flash',
  'gemini-2.5-pro', 'gemini-3-flash-preview', 'gemini-3-pro-preview', 'gemini-2.0-flash'
]
const priority = new Map(geminiPriority.map((id, index) => [id, index]))
const rank = (model: ClaudeModel) => priority.get(model.id) ?? geminiPriority.length

function grokModelKind(model: ClaudeModel) {
  const id = model.id.toLowerCase()
  if (id === 'grok-imagine' || id === 'grok-imagine-edit' || id.startsWith('grok-imagine-image')) return 'image'
  if (id.startsWith('grok-imagine-video') || id.startsWith('grok-video')) return 'video'
  return 'text'
}

const grokModes = {
  text: 'Text', image: 'Image', video: 'Video', search: 'Search', tts: 'TTS', stt: 'STT', realtime: 'Realtime'
}
type GrokMode = keyof typeof grokModes
const messages = {
  text: { summary: 'grok.textTestMode', sending: 'sendingTestMessage' },
  image: { summary: 'imageTestMode', sending: 'sendingImageRequest', hint: 'imageTestHint', prompt: 'imagePrompt' },
  video: { summary: 'videoTestMode', sending: 'sendingVideoRequest', hint: 'videoTestHint', prompt: 'videoPrompt' },
  search: { summary: 'grok.searchTestMode', sending: 'grok.sendingSearchRequest', hint: 'grok.searchTestHint', prompt: 'grok.searchQuery' },
  tts: { summary: 'grok.ttsTestMode', sending: 'grok.sendingTTSRequest', hint: 'grok.ttsTestHint', prompt: 'grok.ttsText' },
  stt: { summary: 'grok.sttTestMode', sending: 'grok.sendingSTTRequest', hint: 'grok.sttTestHint' },
  realtime: { summary: 'grok.realtimeTestMode', sending: 'grok.sendingRealtimeRequest', hint: 'grok.realtimeTestHint' }
}

export function useConnectionTestForm(props: { account: Account | null; globalBpsEnabled: boolean }, models: Ref<ClaudeModel[]>) {
  const { t } = useI18n()
  const platform = computed(() => props.account?.platform)
  const isGrok = computed(() => platform.value === 'grok')
  const selectedModelId = ref('')
  const testMode = ref<'default' | 'compact' | 'bps_tools'>('default')
  const grokTestMode = ref<GrokMode>('text')
  const testPrompt = ref('')
  const upload = ref('')
  const reading = ref(false)
  const grokModeOptions = computed(() => Object.entries(grokModes).map(([value, key]) => ({
    value, label: t(`admin.accounts.grok.testMode${key}`)
  })))
  // Excel BPS OAuth accounts have no compact endpoint; they probe a tool roundtrip instead.
  const isBPS = computed(() => props.globalBpsEnabled && isExcelBPSEligible(props.account) &&
    props.account?.extra?.openai_excel_bps_authorization_pending !== true)
  const openAIModeOptions = computed(() => [
    { value: 'default' as const, label: t('admin.accounts.openai.testModeDefault') },
    isBPS.value
      ? { value: 'bps_tools' as const, label: t('admin.accounts.openai.testModeBPSTools') }
      : { value: 'compact' as const, label: t('admin.accounts.openai.testModeCompact') }
  ])
  const showModelSelect = computed(() => !isGrok.value || ['text', 'image', 'video'].includes(grokTestMode.value))
  const catalog = computed(() => {
    if (isGrok.value) return models.value.filter(model => grokModelKind(model) === grokTestMode.value)
    if (platform.value === 'gemini' || platform.value === 'antigravity') {
      return [...models.value].sort((a, b) => rank(a) - rank(b))
    }
    return models.value
  })
  const modelOptions = computed(() => catalog.value.map(({ id, display_name }) => ({ id, display_name: display_name || id })))
  const kind = computed(() => {
    if (isGrok.value) return grokTestMode.value
    const id = selectedModelId.value.toLowerCase()
    if (platform.value === 'openai' && id.startsWith('gpt-image-')) return 'image'
    if ((platform.value === 'gemini' || platform.value === 'antigravity') &&
        id.startsWith('gemini-') && id.includes('-image')) return 'image'
    return 'text'
  })
  const mode = computed(() => {
    const value = messages[kind.value]
    const prefix = 'prompt' in value ? `admin.accounts.${value.prompt}` : ''
    return {
      summary: t(`admin.accounts.${!isGrok.value && kind.value === 'text' ? 'testPrompt' : value.summary}`),
      sending: t(`admin.accounts.${value.sending}`),
      hint: 'hint' in value ? t(`admin.accounts.${value.hint}`) : '',
      prompt: prefix ? { label: t(`${prefix}Label`), placeholder: t(`${prefix}Placeholder`), initial: t(`${prefix}Default`) } : null
    }
  })
  const uploadKind = computed(() => {
    if (!isGrok.value) return null
    if (grokTestMode.value === 'stt') return 'audio'
    if (grokTestMode.value === 'image' || grokTestMode.value === 'video') return grokTestMode.value
    return null
  })
  const canStart = computed(() => !reading.value && (!showModelSelect.value || !!selectedModelId.value))

  function resetForm() {
    selectedModelId.value = ''
    testMode.value = 'default'
    grokTestMode.value = 'text'
    testPrompt.value = ''
    upload.value = ''
    reading.value = false
  }

  function pickGrokModel() {
    const options = modelOptions.value
    if (options.some(model => model.id === selectedModelId.value)) return
    const preferred = grokTestMode.value === 'text'
      ? options.find(model => model.id.includes('grok-4.5')) ?? options.find(model => model.id === 'grok')
      : undefined
    selectedModelId.value = preferred?.id ?? options[0]?.id ?? ''
  }

  watch(models, () => {
    const options = isGrok.value ? models.value : catalog.value
    const sonnet = platform.value === 'gemini' ? undefined : options.find(model => model.id.includes('sonnet'))
    selectedModelId.value = sonnet?.id ?? options[0]?.id ?? ''
    if (isGrok.value) {
      pickGrokModel()
      if (!testPrompt.value.trim()) testPrompt.value = mode.value.prompt?.initial ?? ''
    }
  })
  watch(grokTestMode, () => {
    if (!isGrok.value) return
    upload.value = ''
    reading.value = false
    pickGrokModel()
    testPrompt.value = mode.value.prompt?.initial ?? ''
  })

  function requestBody() {
    return {
      model_id: showModelSelect.value ? selectedModelId.value : '',
      prompt: mode.value.prompt ? testPrompt.value.trim() : '',
      ...(platform.value === 'openai' && { mode: testMode.value }),
      ...(isGrok.value && { mode: grokTestMode.value }),
      ...(upload.value && uploadKind.value === 'audio' && { audio_data_url: upload.value }),
      ...(upload.value && (uploadKind.value === 'image' || uploadKind.value === 'video') && { image_data_url: upload.value })
    }
  }

  return {
    isGrok, selectedModelId, testMode, grokTestMode, testPrompt, upload, reading, uploadKind,
    grokModeOptions, openAIModeOptions, showModelSelect, modelOptions, mode, canStart, resetForm, requestBody
  }
}
