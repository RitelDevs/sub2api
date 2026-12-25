<template>
  <div data-testid="monitor-linked-account" class="min-w-0">
    <label :for="id" class="input-label">
      {{ t('admin.channelMonitor.form.linkedAccount') }} <span class="text-red-500" aria-hidden="true">*</span>
    </label>
    <Select
      :id="id"
      :model-value="selected"
      :options="options"
      :aria-label="t('admin.channelMonitor.form.linkedAccount')"
      :aria-describedby="`${id}-hint`"
      :placeholder="t('admin.channelMonitor.form.linkedAccountPlaceholder')"
      :loading="loading"
      :error="missing"
      remote match-trigger-width
      @update:model-value="pick"
      @search="search"
    />
    <div :id="`${id}-hint`" class="mt-1 space-y-1 text-sm text-ink-muted">
      <p>{{ t('admin.channelMonitor.form.linkedAccountHint') }}</p>
      <p v-if="provider === PROVIDER_OPENAI" class="text-[var(--ritel-orange-deep)]">
        {{ t('admin.channelMonitor.form.openAIQuotaProbeHint') }}
      </p>
      <div v-if="failed" role="alert" class="flex flex-wrap items-center gap-2">
        {{ t('admin.accounts.failedToLoad') }}
        <button type="button" class="btn btn-secondary" @click="search(query)">{{ t('common.retry') }}</button>
      </div>
      <p v-else-if="missing" role="alert" class="text-[var(--ritel-orange-deep)]">
        {{ t('admin.channelMonitor.form.linkedAccountMissing') }}
      </p>
      <p v-else-if="!options.length && !loading && !query" role="status" class="text-[var(--ritel-orange-deep)]">
        {{ t('admin.channelMonitor.form.linkedAccountEmpty') }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Provider } from '@/api/admin/channelMonitor'
import Select from '@/components/common/Select.vue'
import { PROVIDER_OPENAI } from '@/constants/channelMonitor'

const props = defineProps<{ id: string; provider: Provider }>()
const selected = defineModel<number | null>({ required: true })
const { t } = useI18n()

function option(account: { id: number; name: string }) {
  return { value: account.id, label: `${account.name} (#${account.id})` }
}

type AccountOption = ReturnType<typeof option>
const results = shallowRef<AccountOption[]>([])
const pinned = shallowRef<AccountOption>()
const options = computed(() => {
  const current = pinned.value
  return current && !results.value.some(item => item.value === current.value)
    ? [current, ...results.value] : results.value
})
const loading = ref(false)
const failed = ref(false)
const missing = ref(false)
const query = ref('')
let request: AbortController | undefined

function pick(value: number | null) {
  pinned.value = options.value.find(item => item.value === value)
  selected.value = value
  missing.value = false
}

// The bound account may be outside the first page. Pin it even if it was on that
// page, so a later search cannot lose its label or require a second lookup.
async function hydrate(signal: AbortSignal) {
  const id = selected.value
  if (id == null) return
  const current = options.value.find(item => item.value === id)
  if (current) {
    pinned.value = current
    return
  }
  const account = await adminAPI.accounts.getById(id).catch(() => null)
  if (signal.aborted || selected.value !== id) return
  if (account && String(account.platform) === props.provider) {
    pinned.value = option(account)
  } else {
    selected.value = null
    missing.value = true
  }
}

async function search(keyword = '') {
  request?.abort()
  request = new AbortController()
  const { signal } = request
  query.value = keyword
  loading.value = true
  failed.value = false
  try {
    const { items } = await adminAPI.accounts.list(1, 50, {
      platform: props.provider, ...(keyword ? { search: keyword } : {}),
    }, { signal })
    if (signal.aborted) return
    results.value = (items ?? []).map(option)
    await hydrate(signal)
  } catch {
    if (!signal.aborted) failed.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

// The dialog keys this field by provider and recreates it with each draft.
onMounted(() => { void search() })
onScopeDispose(() => request?.abort())
</script>
