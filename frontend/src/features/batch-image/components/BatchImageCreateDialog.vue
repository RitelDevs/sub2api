<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { listBatchImageModels, type BatchImageSubmitRequest } from '@/api/batchImage'
import type { ApiKey } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Icon from '@/components/icons/Icon.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import BatchPromptField from './BatchPromptField.vue'
import { useBatchMessages } from '../messages'
import { formats, MAX_OUTPUTS, MAX_PER_PROMPT, useBatchImageDraft } from '../useBatchImageDraft'

const props = defineProps<{
  keys: ApiKey[]
  initialPrompt: string
  loading: boolean
  failed: boolean
  submitting: boolean
}>()
const emit = defineEmits<{
  close: []
  refresh: []
  submit: [key: ApiKey, payload: BatchImageSubmitRequest]
}>()
const keyId = defineModel<number>('keyId', { required: true })
const { t } = useI18n()
const { errorMessage } = useBatchMessages()
const formId = useId()
const taskName = ref('')
const format = ref<keyof typeof formats>('image/png')
const model = ref('')
const models = ref<string[]>([])
const loadingModels = ref(false)
const modelError = ref('')
const attempt = ref(0)
const selectedKey = computed(() => props.keys.find(key => key.id === keyId.value))
const prompt = ref<InstanceType<typeof BatchPromptField>>()
const showKeyOptions = computed(() => !selectedKey.value || (!loadingModels.value && !models.value.length))
const { rows, draft, limit, items, outputs, issue, reading, add, attach } = useBatchImageDraft(() => model.value)
draft.text = props.initialPrompt
const ready = computed(() => selectedKey.value && model.value && items.value.length && !issue.value &&
  !props.submitting && !reading.value && !props.loading && !loadingModels.value)

watch([selectedKey, attempt], async ([key], _, cleanup) => {
  model.value = ''
  models.value = []
  modelError.value = ''
  loadingModels.value = !!key
  if (!key) return
  const request = new AbortController()
  cleanup(() => request.abort())
  try {
    const result = await listBatchImageModels(key.key, request.signal)
    if (request.signal.aborted) return
    models.value = [...new Set(result.data.map(item => item.id?.trim()).filter(Boolean))]
    model.value = models.value[0] ?? ''
  } catch (error) {
    if (!request.signal.aborted) modelError.value = errorMessage(error, 'loadModelsFailed')
  } finally {
    if (!request.signal.aborted) loadingModels.value = false
  }
}, { immediate: true })

function addPrompt() {
  add()
  void nextTick(() => prompt.value?.focus())
}

function submit() {
  if (!ready.value || !selectedKey.value) return
  emit('submit', selectedKey.value, {
    model: model.value, task_name: taskName.value.trim() || formatTimestamp(Date.now()),
    image_size: '1K', response_mime_type: format.value, items: items.value,
  })
}
</script>

<template>
  <BaseDialog show :title="t('batchImage.create.title')" width="wide" :close-on-escape="!submitting"
    :show-close-button="!submitting" @close="emit('close')">
    <form :id="formId" data-testid="batch-create" @submit.prevent="submit">
      <fieldset class="min-w-0 space-y-4" :disabled="submitting">
        <BatchPromptField ref="prompt" v-model="draft.text" />
        <div class="flex flex-wrap items-end gap-2">
          <label class="min-w-0 flex-[1_1_8rem]">
            <span class="input-label">{{ t('batchImage.create.outputCountPerPrompt') }}</span>
            <select v-model.number="draft.count" class="input" :aria-label="t('batchImage.create.outputCountPerPrompt')">
              <option v-for="n in MAX_PER_PROMPT" :key="n" :value="n">{{ t('batchImage.create.outputCountOption', { n }, n) }}</option>
            </select>
          </label>
          <label v-if="limit" class="btn btn-secondary relative cursor-pointer focus-within:outline" :aria-disabled="reading || draft.references.length >= limit">
            <LoadingSpinner v-if="reading" size="sm" />
            <Icon v-else name="upload" size="sm" />
            {{ t('batchImage.create.referenceImage') }}
            <input type="file" :accept="Object.keys(formats).join(',')" multiple class="sr-only" :disabled="reading || draft.references.length >= limit" @change="attach" />
          </label>
          <button type="button" class="btn btn-tonal max-sm:w-full" :disabled="reading || !draft.text.trim() || !!issue" @click="addPrompt">
            <Icon name="plus" size="sm" />{{ t('batchImage.actions.addPrompt') }}
          </button>
        </div>
        <ul v-if="draft.references.length" class="flex flex-wrap gap-2">
          <li v-for="(file, i) in draft.references" :key="i" class="flex max-w-full items-center rounded-[18px] bg-surface-2 pl-3 text-sm">
            <span class="min-w-0 truncate">{{ file.id }}</span>
            <button type="button" class="btn btn-icon btn-ghost shrink-0" :aria-label="`${t('batchImage.create.removeReferenceImage')} ${file.id}`" @click="draft.references.splice(i, 1)">
              <Icon name="x" size="sm" />
            </button>
          </li>
        </ul>
        <p v-if="issue" role="alert" class="text-[var(--ritel-danger)]">{{ t(`batchImage.messages.${issue}`) }}</p>
        <p v-if="rows.length" class="font-semibold">{{ t('batchImage.create.promptAdded', { count: rows.length }) }}</p>
        <ol v-if="rows.length" class="segmented">
          <li v-for="(row, i) in rows" :key="row.custom_id" class="flex items-center gap-2 py-2 pl-4 pr-2">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-baseline gap-x-3 text-sm text-ink-muted">
                <span class="min-w-0 truncate font-mono" :title="row.custom_id">{{ row.custom_id }}</span>
                <span v-if="row.output_count">× {{ row.output_count }}</span>
                <span v-if="row.reference_images">{{ t('batchImage.create.referenceCount', { n: row.reference_images.length }, row.reference_images.length) }}</span>
              </div>
              <p class="truncate" :title="row.prompt">{{ row.prompt }}</p>
            </div>
            <button type="button" class="btn btn-icon btn-ghost shrink-0 text-[var(--ritel-danger)]" :aria-label="`${t('common.delete')} ${row.custom_id}`" @click="rows.splice(i, 1)">
              <Icon name="trash" size="sm" />
            </button>
          </li>
        </ol>
        <div v-if="failed || modelError" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4 [overflow-wrap:anywhere]">
          {{ failed ? t('batchImage.messages.loadKeysFailed') : modelError }}
          <button type="button" class="btn btn-secondary" :disabled="loading || loadingModels" @click="failed ? emit('refresh') : attempt++">{{ t('common.retry') }}</button>
        </div>
        <div v-if="!keys.length && !failed" class="card-tone-blue space-y-3 rounded-[22px] p-4">
          <p role="status">{{ t(loading ? 'batchImage.create.loadingKeys' : 'batchImage.create.noKeysHint') }}</p>
          <div class="flex flex-wrap items-center gap-2">
            <RouterLink to="/keys" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
              {{ t('batchImage.actions.manageKeys') }}<Icon name="externalLink" size="sm" />
            </RouterLink>
            <RefreshButton :spinning="loading" :disabled="loading" :label="t('batchImage.actions.checkKeys')" @click="emit('refresh')" />
          </div>
        </div>
        <!-- BaseDialog enumerates [tabindex] and skips display:none controls when trapping Tab. -->
        <details v-if="keys.length" class="group rounded-[18px] bg-surface-2 px-4" :open="showKeyOptions" data-testid="batch-key-options">
          <summary tabindex="0" class="flex-wrap justify-between gap-x-2 py-3 font-medium">
            {{ t('batchImage.create.keyAndModel') }}
            <span class="min-w-0 font-normal text-ink-muted group-open:hidden">{{ selectedKey?.name || (selectedKey && `#${selectedKey.id}`) }}{{ model ? ` · ${model}` : '' }}</span>
          </summary>
          <div class="hidden gap-3 pb-4 group-open:grid sm:grid-cols-2">
            <label class="min-w-0">
              <span class="input-label">{{ t('batchImage.columns.apiKey') }}</span>
              <select v-model.number="keyId" class="input" :disabled="loading || reading">
                <option :value="0">{{ t(loading ? 'batchImage.create.loadingKeys' : 'batchImage.create.selectKeyPlaceholder') }}</option>
                <option v-for="key in keys" :key="key.id" :value="key.id">{{ key.name || `#${key.id}` }} · {{ key.group?.name || 'Gemini' }}</option>
              </select>
            </label>
            <label class="min-w-0">
              <span class="input-label">{{ t('batchImage.create.model') }}</span>
              <select v-model="model" class="input" :disabled="reading || !models.length">
                <option v-if="!models.length" value="">{{ t(loadingModels ? 'batchImage.messages.loadingModels' : 'batchImage.messages.noModels') }}</option>
                <option v-for="name in models" :key="name" :value="name">{{ name }}</option>
              </select>
            </label>
            <p v-if="selectedKey && !loadingModels && !modelError && !models.length" class="sm:col-span-2">{{ t('batchImage.messages.noModelsHint') }}</p>
          </div>
        </details>
        <details data-testid="batch-options" class="group rounded-[18px] bg-surface-2 px-4">
          <summary tabindex="0" class="flex-wrap justify-between gap-x-2 py-3 font-medium">
            {{ t('batchImage.create.options') }}
            <span class="text-ink-muted">1K · {{ formats[format] }}</span>
          </summary>
          <div class="hidden gap-3 pb-4 group-open:grid sm:grid-cols-2">
            <label class="min-w-0 sm:col-span-2">
              <span class="input-label">{{ t('batchImage.create.taskName') }}</span>
              <input v-model="taskName" type="text" maxlength="255" class="input" :placeholder="t('batchImage.create.taskNamePlaceholder')" />
            </label>
            <label class="min-w-0">
              <span class="input-label">{{ t('batchImage.create.outputFormat') }}</span>
              <select v-model="format" class="input">
                <option v-for="(name, mime) in formats" :key="mime" :value="mime">{{ name }}</option>
              </select>
            </label>
            <label class="min-w-0">
              <span class="input-label">{{ t('batchImage.create.customIdPlaceholder') }}</span>
              <input v-model="draft.id" type="text" maxlength="255" class="input" placeholder="img_001" />
            </label>
            <p class="text-ink-muted sm:col-span-2">{{ t('batchImage.create.imageSizeHint') }}</p>
          </div>
        </details>
        <details class="px-2">
          <summary tabindex="0" class="font-medium">{{ t('batchImage.create.limits') }}</summary>
          <p>{{ t('batchImage.create.limitsHint', { maxPerItem: MAX_PER_PROMPT, maxPerJob: MAX_OUTPUTS, refLimit: limit }) }}</p>
          <p class="mt-2">{{ t('batchImage.create.cancelNotice') }}</p>
        </details>
        <p v-if="submitting" role="status">{{ t('batchImage.create.submittingNotice') }}</p>
      </fieldset>
    </form>
    <template #footer>
      <output class="mr-auto font-semibold tabular-nums max-sm:w-full" aria-live="polite">
        {{ t('batchImage.create.estimatedOutput') }} · {{ t('batchImage.create.estimatedOutputValue', { images: outputs, prompts: items.length }) }}
      </output>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button type="submit" :form="formId" class="btn btn-primary" :disabled="!ready">
        <LoadingSpinner v-if="submitting" size="sm" color="white" />{{ t(submitting ? 'common.submitting' : 'batchImage.actions.submitJob') }}
      </button>
    </template>
  </BaseDialog>
</template>
