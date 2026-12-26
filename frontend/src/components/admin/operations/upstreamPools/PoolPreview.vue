<template>
  <details class="mt-3" data-testid="pool-preview">
    <summary class="py-2 font-medium">{{ t('upstreamPools.configurationPreview') }}</summary>
    <div class="grid min-w-0 items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label>{{ t('upstreamPools.groupId') }}<input v-model.number="query.group_id" type="number" min="1" class="input w-full" /></label>
      <label>{{ t('upstreamPools.model') }}<input v-model.trim="query.model" class="input w-full" /></label>
      <label>{{ t('upstreamPools.upstreamProtocol') }}
        <select v-model="query.endpoint" class="input w-full">
          <option value="/v1/responses">Responses</option>
          <option value="/v1/chat/completions">Chat Completions</option>
        </select>
      </label>
      <label>{{ t('upstreamPools.targetEffort') }}<input v-model.trim="query.effort" class="input w-full" /></label>
      <label>{{ t('upstreamPools.inputTokens') }}<input v-model.number="query.input_tokens" data-testid="preview-input-tokens" type="number" min="0" step="1" class="input w-full" /></label>
      <label>{{ t('upstreamPools.outputTokens') }}<input v-model.number="query.output_tokens" data-testid="preview-output-tokens" type="number" min="0" step="1" class="input w-full" /></label>
    </div>
    <button type="button" class="btn btn-secondary my-3" :disabled="busy || loading || !Number.isSafeInteger(query.group_id) || query.group_id < 1" @click="preview">
      {{ t('upstreamPools.configurationPreview') }}
    </button>
    <p v-if="error" role="alert" class="text-[var(--ritel-danger)]">{{ error }}</p>
    <template v-if="items">
      <p class="text-sm text-ink-muted">{{ t('upstreamPools.configurationPreviewOnlyNotA') }}</p>
      <p v-if="items.filter(item => item.eligible).length < 2" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('upstreamPools.backupWarning') }}</p>
      <ul class="segmented mt-3 text-sm">
        <li v-for="item in items" :key="item.account_id" class="space-y-2 bg-surface-2 p-4">
          <strong>#{{ item.account_id }} {{ item.name }}</strong>
          <StatusBadge class="ml-2" :status="item.eligible ? 'success' : 'warning'" :label="t(item.eligible ? 'upstreamPools.eligible' : 'upstreamPools.excluded')" />
          {{ item.reason }} · {{ item.cost ?? '—' }} {{ item.evidence?.cost_unit || '—' }}
          <p v-if="item.evidence" class="text-ink-muted">
            {{ item.evidence.model }} · {{ item.evidence.effort || '—' }} · {{ item.evidence.cost_source }}
            · {{ t('upstreamPools.successSamples') }} {{ item.evidence.successes }}/{{ item.evidence.samples }}
            · TTFT {{ item.evidence.mean_ttft_ms?.toFixed(0) ?? '—' }} ms
            · TPS {{ item.evidence.mean_tps?.toFixed(1) ?? '—' }}
            · {{ t('upstreamPools.upstreamProtocol') }} {{ item.evidence.upstream_protocol || '—' }}
            · {{ t('upstreamPools.estimatedTokens') }} {{ item.evidence.estimated_input_tokens ?? '—' }} / {{ item.evidence.estimated_output_tokens ?? '—' }}
          </p>
        </li>
      </ul>
    </template>
  </details>
</template>
<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { extractApiErrorMessage } from '@/utils/apiError'
import { client, endpoint, type Pool } from './poolDraft'

interface PreviewItem {
  account_id: number
  name: string
  reason: string
  cost?: number
  eligible: boolean
  evidence?: {
    model: string; effort: string; cost_source: string; samples: number; successes: number
    mean_ttft_ms?: number; mean_tps?: number; cost_unit?: 'multiplier' | 'USD' | 'CNY'
    estimated_input_tokens?: number; estimated_output_tokens?: number; upstream_protocol?: string
  }
}
const props = defineProps<{ pool: Pool; busy: boolean }>()
const { t } = useI18n()
const query = reactive({ group_id: 0, model: 'gpt-6.3-astra', effort: 'disabled', endpoint: '/v1/responses', input_tokens: 1000, output_tokens: 0 })
const items = ref<PreviewItem[]>()
const error = ref('')
const loading = ref(false)
let revision = 0
function reset() {
  revision++
  items.value = undefined
  error.value = ''
  loading.value = false
}
watch([query, () => props.pool], reset, { flush: 'sync' })
onBeforeUnmount(reset)
async function preview() {
  if (loading.value || props.busy) return
  if (![query.input_tokens, query.output_tokens].every(value => Number.isSafeInteger(value) && value >= 0)) {
    error.value = t('upstreamPools.invalidPreviewTokens')
    return
  }
  reset()
  const request = revision
  loading.value = true
  try {
    const api = await client()
    if (request !== revision) return
    const { data } = await api.post(`${endpoint}/${props.pool.id}/preview`, { ...query })
    if (request === revision) items.value = data.items ?? []
  } catch (e) {
    if (request === revision) error.value = extractApiErrorMessage(e, t('common.error'))
  } finally {
    if (request === revision) loading.value = false
  }
}
</script>
