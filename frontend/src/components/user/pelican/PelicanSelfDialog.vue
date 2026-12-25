<template>
  <BaseDialog
    show :title="t(source ? 'pelicanTests.self.repeat' : 'pelicanTests.self.start')"
    :show-close-button="!busy" :close-on-escape="!busy" @close="!busy && emit('close')"
  >
    <div class="space-y-4 text-sm text-ink">
      <p v-if="source" class="card-tone-blue rounded-[22px] px-4 py-3 [overflow-wrap:anywhere]">
        <strong>{{ source.group }} · {{ source.item.model_id }}</strong>
        <span class="mt-1 block text-xs">{{ t('pelicanTests.self.locked', { effort: source.item.reasoning_effort }) }}</span>
      </p>
      <fieldset v-else class="space-y-3" :disabled="busy">
        <SegmentedControl v-model="mode" :options="modes" :label="t('pelicanTests.self.question')" :disabled="busy" test-id-prefix="self-mode" />
        <template v-if="mode === 'myBank'">
          <select v-if="bank?.questions.length" v-model="selected" class="input w-full" data-testid="self-question" :aria-label="t('pelicanTests.self.question')">
            <option :value="-1">{{ t('pelicanTests.self.randomMine', { count: bank.questions.length }) }}</option>
            <option v-for="(text, i) in bank.questions" :key="i" :value="i">{{ text.slice(0, 55) }}</option>
          </select>
          <p v-else-if="bank" class="text-sm text-ink-muted">{{ t('pelicanTests.self.noQuestions') }}</p>
          <p v-else-if="!bankError" role="status" aria-busy="true">{{ t('common.loading') }}</p>
        </template>
        <template v-if="mode === 'write' || selected >= 0">
          <textarea v-model="draft" rows="3" class="input w-full resize-y" data-testid="self-prompt"
            :aria-label="t('pelicanTests.bank.prompt')" :placeholder="t('pelicanTests.self.placeholder')" />
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="text-ink-muted">{{ t('pelicanTests.self.bankHint') }}</span>
            <div class="flex flex-wrap gap-2">
              <button v-if="mode === 'myBank'" type="button" class="btn btn-danger btn-sm" data-testid="self-delete-question" @click="deletePrompt">{{ t('common.delete') }}</button>
              <button type="button" class="btn btn-ghost btn-sm" data-testid="self-save-question"
                :disabled="!bank || !draft.trim() || (mode === 'myBank' && draft.trim() === bank.questions[selected])" @click="savePrompt(false)">
                {{ t(mode === 'write' ? 'pelicanTests.self.addQuestion' : 'common.save') }}
              </button>
            </div>
          </div>
        </template>
        <p v-if="bankError" role="alert" class="flex flex-wrap items-center gap-2 text-[var(--ritel-danger)]">
          {{ bankError }}
          <button v-if="!bank" type="button" class="btn btn-secondary" @click="loadBank">{{ t('common.retry') }}</button>
        </p>
      </fieldset>
      <p v-if="!options && !error" role="status" aria-busy="true">{{ t('common.loading') }}</p>
      <p v-else-if="options && !options.groups.length">{{ t('pelicanTests.self.noGroups') }}</p>
      <fieldset v-if="options && group" :disabled="submitting" class="space-y-4">
        <div class="grid gap-3 min-[375px]:grid-cols-2 sm:gap-4">
          <label class="min-w-0">{{ t('pelicanTests.self.group') }}
            <select v-model="input.group_id" class="input mt-1.5 w-full" data-testid="self-group">
              <option v-for="g in options.groups" :key="g.id" :value="g.id">{{ g.name }}</option>
            </select>
          </label>
          <label class="min-w-0">{{ t('pelicanTests.self.model') }}
            <select v-model="input.model_id" class="input mt-1.5 w-full" data-testid="self-model">
              <option v-for="id in Object.keys(group.models)" :key="id" :value="id">{{ id }}</option>
            </select>
          </label>
          <label>{{ t('pelicanTests.self.effort') }}
            <select v-model="input.reasoning_effort" class="input mt-1.5 w-full" :disabled="!!source" data-testid="self-effort">
              <option v-for="value in source ? [source.item.reasoning_effort] : efforts" :key="value" :value="value">{{ value }}</option>
            </select>
          </label>
          <label>{{ t('pelicanTests.self.count') }}
            <select v-model="input.count" class="input mt-1.5 w-full" data-testid="self-count">
              <option v-for="n in options.max_count" :key="n" :value="n">{{ n }}</option>
            </select>
          </label>
        </div>
        <div class="rounded-[22px] bg-surface-2 p-4 [overflow-wrap:anywhere]">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>{{ t('pelicanTests.self.estimate') }}</span>
            <strong class="text-base tabular-nums">{{ quote?.estimated != null ? '$' + quote.estimated.toFixed(5) : '—' }}</strong>
          </div>
          <p v-if="quote?.question && quote.question !== '—'" class="mt-1">{{ quote.question }}</p>
          <p class="mt-1 text-xs leading-5 text-ink-muted">{{ t('pelicanTests.self.estimateHint') }}</p>
          <p v-if="retentionDays" class="mt-1 text-xs">{{ t('pelicanTests.self.retention', { days: retentionDays }) }}</p>
        </div>
        <SwitchField v-model="isPublic" data-testid="self-public" :disabled="busy" :label="t('pelicanTests.self.publish')"
          :hint="t(isPublic ? 'pelicanTests.self.shareHint' : 'pelicanTests.self.privateHint')" />
      </fieldset>
      <p v-if="error" role="alert" class="flex flex-wrap items-center gap-2 text-[var(--ritel-danger)]">
        {{ error }}
        <button v-if="!options || (!quote && efforts.includes(input.reasoning_effort))" type="button" class="btn btn-secondary"
          @click="options ? requestQuote() : loadOptions()">{{ t('common.retry') }}</button>
      </p>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-primary" :disabled="!canSubmit" data-testid="self-submit" @click="submit">
        {{ t(submitting ? 'pelicanTests.self.submitting' : 'pelicanTests.self.confirm') }}
      </button>
    </template>
  </BaseDialog>
  <ConfirmationPrompt :confirmation="deletion" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { pelicanSelf, type PersonalBank, type SelfInput, type SelfOptions, type SelfQuote, type SelfSource } from '@/api/pelicanSelf'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { extractApiErrorCode, extractApiErrorMessage } from '@/utils/apiError'

const props = defineProps<{ source?: SelfSource; retentionDays?: number }>()
const emit = defineEmits<{ close: []; submitted: [] }>()
const { t, te } = useI18n()
const input = reactive<SelfInput>({
  group_id: 0, model_id: '', count: 1, reasoning_effort: 'high',
  source_kind: props.source?.kind, source_id: props.source?.item.id,
})
const options = ref<SelfOptions>()
const group = computed(() => options.value?.groups.find(g => g.id === input.group_id))
const efforts = computed(() => group.value?.models[input.model_id] ?? [])
const quote = ref<SelfQuote>()
const isPublic = ref(false)
const submitting = ref(false)
const error = ref('')
let batchId = ''
let revision = 0

const modes = computed(() => (['write', 'myBank'] as const).map(value => ({ value, label: t(`pelicanTests.self.${value}`) })))
const mode = ref<'write' | 'myBank'>('write')
const bank = ref<PersonalBank>()
const bankError = ref('')
const saving = ref(false)
const busy = computed(() => saving.value || submitting.value)
const selected = ref(-1)
const custom = ref('')
const edited = ref('')
const draft = computed({
  get: () => mode.value === 'write' ? custom.value : edited.value,
  set: (s: string) => {
    if (mode.value === 'write') custom.value = s
    else edited.value = s
  },
})
const randomMine = computed(() => mode.value === 'myBank' && selected.value < 0)
const ready = computed(() => !!props.source || (randomMine.value ? !!bank.value?.questions.length : !!draft.value.trim()))
const canSubmit = computed(() => ready.value && !!quote.value && !busy.value)

async function loadBank() {
  bankError.value = ''
  try { bank.value = await pelicanSelf.questions() }
  catch (e) { bankError.value = message(e) }
}

const deletion = useConfirmation(() => ({
  active: mode.value === 'myBank' && selected.value >= 0,
  identity: [bank.value?.revision, selected.value],
}))
function deletePrompt() {
  return deletion.run({
    title: t('pelicanTests.bank.delete'), message: t('pelicanTests.bank.deleteHint'),
    confirmText: t('common.delete'), danger: true,
  }, () => savePrompt(true))
}
watch(selected, i => { edited.value = bank.value?.questions[i] ?? '' })
watch([mode, selected, draft, isPublic], () => { batchId = '' })

async function savePrompt(remove: boolean) {
  if (!bank.value || busy.value) return
  const questions = bank.value.questions.slice()
  const i = mode.value === 'write' ? questions.length : selected.value
  if (remove) questions.splice(i, 1)
  else questions[i] = draft.value.trim()
  saving.value = true
  bankError.value = ''
  try {
    bank.value = await pelicanSelf.saveQuestions({ revision: bank.value.revision, questions })
    if (mode.value === 'write') custom.value = ''
    mode.value = 'myBank'
    selected.value = remove ? -1 : i
    edited.value = bank.value.questions[selected.value] ?? ''
    batchId = ''
  } catch (e) { bankError.value = message(e) }
  finally { saving.value = false }
}

function message(err: unknown) {
  const key = 'pelicanTests.self.errors.' + extractApiErrorCode(err)
  return te(key) ? t(key) : extractApiErrorMessage(err, t('pelicanShowcase.loadError'))
}

onMounted(() => {
  if (!props.source) void loadBank()
  void loadOptions()
})

async function loadOptions() {
  error.value = ''
  try {
    const data = await pelicanSelf.options()
    options.value = data
    const alternative = data.groups.find(g => g.id !== props.source?.item.group_id && (!props.source || g.models[props.source.item.model_id]?.includes(props.source.item.reasoning_effort)))
    input.group_id = (alternative || data.groups[0])?.id ?? 0
  } catch (err) { error.value = message(err) }
}

watch(group, g => {
  if (!g) return
  const preferred = props.source?.item.model_id || input.model_id
  input.model_id = g.models[preferred] ? preferred : Object.keys(g.models)[0]
}, { flush: 'sync' })
watch(efforts, levels => {
  if (props.source) input.reasoning_effort = props.source.item.reasoning_effort
  else if (!levels.includes(input.reasoning_effort)) input.reasoning_effort = levels[0] || ''
}, { flush: 'sync' })

watch(input, requestQuote)
async function requestQuote() {
  const current = ++revision
  quote.value = undefined
  batchId = ''
  error.value = ''
  if (!group.value) return
  if (!efforts.value.includes(input.reasoning_effort)) {
    error.value = t('pelicanTests.self.errors.PELICAN_PARAMETERS')
    return
  }
  try {
    const result = await pelicanSelf.quote({ ...input })
    if (current === revision) quote.value = result
  } catch (err) { if (current === revision) error.value = message(err) }
}
onBeforeUnmount(() => { revision++ })

async function submit() {
  if (!canSubmit.value) return
  submitting.value = true
  error.value = ''
  try {
    // Keep this ID across transport failures. Retrying the same submission is safe.
    batchId ||= crypto.randomUUID()
    const data = { ...input, public: isPublic.value }
    if (!props.source) {
      if (randomMine.value) data.personal_random = true
      else data.prompt = draft.value.trim()
    }
    await pelicanSelf.start(data, batchId)
    emit('submitted')
  } catch (err) { error.value = message(err) }
  finally { submitting.value = false }
}
</script>
