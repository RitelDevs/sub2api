<template>
  <section class="space-y-4" data-testid="persistent-panel">
    <p class="text-sm text-ink">{{ t(`${ns}.intro`) }}</p>
    <TestModelSelect id="persistent-model" v-model="modelId" :options="modelOptions" :disabled="busy"
      :label="t('admin.accounts.pelicanTest.model')" :hint="t(`${ns}.modelHint`)" />
    <code class="block break-words rounded-[18px] bg-surface-2 p-3 text-sm">reasoning.effort = "disabled"</code>
    <p class="text-sm text-ink-muted">{{ t(`${ns}.hint`) }}</p>
    <p v-if="!supported" class="text-sm text-[var(--ritel-gold-deep)]">{{ t(`${ns}.unsupported_account`) }}</p>
    <button type="button" class="btn btn-primary" data-testid="persistent-start" :disabled="!supported || busy || !modelId.trim()" @click="start">
      {{ t(`${ns}.${busy ? 'running' : 'start'}`) }}
    </button>
    <div role="status" aria-live="polite">
      <p v-if="requestFailed">{{ t(`${ns}.inconclusive`) }} · {{ t(`${ns}.requestFailed`) }}</p>
      <div v-else-if="result" class="rounded-[18px] p-3 bg-surface-2">
        <strong data-testid="persistent-verdict">{{ t(`${ns}.${result.verdict}`) }}</strong>
        <span v-if="result.http_status" class="ml-2 text-xs text-ink-muted">HTTP {{ result.http_status }}</span>
        <p v-if="result.model" class="mt-1 text-sm">{{ t(`${ns}.upstreamModel`) }}: <code>{{ result.model }}</code></p>
        <p v-if="result.reason" class="mt-1 text-sm">{{ t(`${ns}.${result.reason}`) }}</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { probePersistent, type PersistentProbeResult } from '@/api/admin/accounts'

import TestModelSelect from './TestModelSelect.vue'

const modelId = defineModel<string>('modelId', { required: true })
const props = defineProps<{ accountId: number; supported: boolean; modelOptions: Array<{ value: string; label: string }> }>()
const emit = defineEmits<{ running: [boolean] }>()
const { t } = useI18n()
const ns = 'admin.accounts.pelicanTest.persistent'
const result = ref<PersistentProbeResult | null>(null)
const requestFailed = ref(false)
const busy = ref(false)
let controller: AbortController | undefined

async function start() {
  const selected = modelId.value.trim()
  if (!props.supported || busy.value || !selected) return
  const request = new AbortController()
  controller = request
  result.value = null
  requestFailed.value = false
  busy.value = true
  emit('running', true)
  try {
    const next = await probePersistent(props.accountId, selected, request.signal)
    if (!request.signal.aborted && modelId.value.trim() === selected) result.value = next
  } catch {
    if (!request.signal.aborted) requestFailed.value = true
  } finally {
    if (!request.signal.aborted) {
      busy.value = false
      emit('running', false)
    }
  }
}

watch(modelId, () => { result.value = null; requestFailed.value = false })

onBeforeUnmount(() => {
  controller?.abort()
  if (busy.value) emit('running', false)
})
</script>
