<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { SupportTicketAIReviewConfig } from '@/api/supportTickets'
import Select from '@/components/common/Select.vue'
import { tickets } from './supportTicketConfig'

const review = defineModel<SupportTicketAIReviewConfig>({ required: true })
const { t } = useI18n()
const groups = ref<{ value: number; label: string }[]>([])
const models = ref<string[]>([])
const loadingGroups = ref(false)
const loadingModels = ref(false)
const groupError = ref(false)
const modelError = ref(false)
const groupRetry = ref(0)
const modelRetry = ref(0)

// Preserve a saved selection even when the list is temporarily unavailable.
const groupOptions = computed(() => {
  const id = review.value.group_id
  return id && !groups.value.some(group => group.value === id)
    ? [{ value: id, label: `#${id}` }, ...groups.value] : groups.value
})
const modelOptions = computed(() => {
  const current = review.value.model
  const names = current && !models.value.includes(current) ? [current, ...models.value] : models.value
  return names.map(name => ({ value: name, label: name }))
})

watch(groupRetry, async (_, __, onCleanup) => {
  const request = new AbortController()
  onCleanup(() => request.abort())
  loadingGroups.value = true
  groupError.value = false
  try {
    const result = await adminAPI.groups.getAll(undefined, request.signal)
    if (!request.signal.aborted) groups.value = result.filter(group => group.status === 'active')
      .map(group => ({ value: group.id, label: group.name }))
  } catch {
    if (!request.signal.aborted) groupError.value = true
  } finally {
    if (!request.signal.aborted) loadingGroups.value = false
  }
}, { immediate: true })

watch([() => review.value.group_id, modelRetry], async ([id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  models.value = []
  modelError.value = false
  loadingModels.value = !!id
  if (!id) return
  try {
    const result = await adminAPI.groups.getModelAllowlistCandidates(id)
    if (current) models.value = result ?? []
  } catch {
    if (current) modelError.value = true
  } finally {
    if (current) loadingModels.value = false
  }
}, { immediate: true })

function chooseGroup(id: number) {
  if (Number(id) === review.value.group_id) return
  review.value = { ...review.value, group_id: Number(id), model: '' }
}
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2">
    <div class="min-w-0">
      <label for="support-ticket-ai-group" class="input-label">{{ t(`${tickets}.aiReviewGroup`) }}</label>
      <Select
        id="support-ticket-ai-group" data-testid="support-ticket-ai-group" searchable
        :model-value="review.group_id || null" :options="groupOptions" :loading="loadingGroups"
        :aria-label="t(`${tickets}.aiReviewGroup`)" :placeholder="t(`${tickets}.aiReviewGroupPlaceholder`)"
        @update:model-value="chooseGroup"
      />
      <div v-if="groupError" role="alert">
        {{ t('admin.settings.failedToLoad') }}
        <button type="button" class="btn btn-secondary btn-sm" @click="groupRetry++">{{ t('common.retry') }}</button>
      </div>
    </div>
    <div class="min-w-0">
      <label for="support-ticket-ai-model" class="input-label">{{ t(`${tickets}.aiReviewModel`) }}</label>
      <Select
        id="support-ticket-ai-model" v-model="review.model" data-testid="support-ticket-ai-model" searchable
        :options="modelOptions" :loading="loadingModels" :disabled="!review.group_id || loadingModels"
        :aria-label="t(`${tickets}.aiReviewModel`)" :placeholder="t(`${tickets}.aiReviewModelPlaceholder`)"
      />
      <div v-if="modelError" role="alert">
        {{ t('admin.settings.failedToLoad') }}
        <button type="button" class="btn btn-secondary btn-sm" @click="modelRetry++">{{ t('common.retry') }}</button>
      </div>
      <p class="input-hint">{{ t(`${tickets}.aiReviewModelHint`) }}</p>
    </div>
  </div>
</template>
