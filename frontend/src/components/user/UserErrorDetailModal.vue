<template>
  <BaseDialog :show="show" :title="t('usage.personal.failures')" width="normal" close-on-click-outside @close="emit('update:show', false)">
    <div v-if="loading" class="flex justify-center py-12"><LoadingSpinner /></div>

    <div v-else-if="loadError" class="grid justify-items-center gap-4 py-10 text-center" role="alert">
      {{ t('usage.errors.detail.loadFailed') }}
      <button v-if="errorId != null" type="button" class="btn btn-secondary" @click="fetchDetail(errorId)">{{ t('usage.troubleshooting.retry') }}</button>
    </div>

    <div v-else-if="detail && failure" class="error-detail">
      <header>
        <div class="flex flex-wrap items-center gap-3">
          <StatusBadge :status="String(detail.status_code)" :tone="failure.tone" :label="`HTTP ${detail.status_code || '—'}`" />
          <AppHeading as="h3" variant="section">{{ failure.title }}</AppHeading>
        </div>
        <p class="text-sm text-ink-muted">{{ [formatTimestamp(detail.created_at), detail.model, detail.key_name].filter(Boolean).join(' · ') }}</p>
        <p v-if="failure.message" class="error-detail-message">{{ failure.message }}</p>
        <p v-if="failure.interrupted">{{ t('usage.errors.detail.streamFailedAfterHeaders') }}</p>
      </header>
      <UsageTroubleshooting :key="detail.id" :detail="detail" @compare="emit('compare', detail)" />
      <details>
        <summary>{{ t('usage.personal.technical') }}</summary>
        <dl>
          <div v-for="fact in facts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
        </dl>
      </details>
      <details v-if="detail.error_body">
        <summary>{{ t(detail.category === 'transport_error' ? 'usage.errors.detail.gatewayErrorBody' : 'usage.errors.detail.responseBody') }}</summary>
        <pre tabindex="0">{{ detail.error_body }}</pre>
      </details>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { getMyErrorDetail } from '@/api/usage'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { failurePresentation } from '@/features/user-usage/failurePresentation'
import type { UserErrorRequestDetail } from '@/types'
import UsageTroubleshooting from './UsageTroubleshooting.vue'

const props = defineProps<{
  show: boolean
  errorId: number | null
}>()

const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'compare', row: UserErrorRequestDetail): void
}>()

const { t } = useI18n()

const loading = ref(false)
const loadError = ref(false)
const detail = ref<UserErrorRequestDetail | null>(null)
let request: AbortController | undefined
const failure = computed(() => detail.value && failurePresentation(detail.value, t))
const facts = computed(() => {
  const item = detail.value
  if (!item) return []
  return [
    { label: t('usage.personal.errorId'), value: `#${item.id}` },
    { label: t('usage.errors.category'), value: failure.value?.classification },
    { label: t(item.category === 'transport_error' ? 'usage.errors.detail.clientHttpStatus' : 'usage.errors.status'), value: String(item.status_code) },
    ...(item.upstream_status_code != null ? [{ label: t('usage.errors.detail.upstreamStatus'), value: String(item.upstream_status_code) }] : []),
    { label: t('admin.usage.group'), value: item.group_name || '-' },
    { label: t('usage.errors.platform'), value: item.platform || '-' },
    { label: t('usage.errors.endpoint'), value: item.inbound_endpoint || '-' },
  ]
})

watch(
  () => [props.show, props.errorId] as const,
  ([show, id], _, onCleanup) => {
    onCleanup(() => {
      request?.abort()
      request = undefined
    })
    detail.value = null
    loadError.value = false
    loading.value = false
    if (show && id != null) void fetchDetail(id)
  },
  { immediate: true }
)

async function fetchDetail(id: number) {
  if (request || !props.show || id !== props.errorId) return
  request = new AbortController()
  const { signal } = request
  loading.value = true
  loadError.value = false
  try {
    const result = await getMyErrorDetail(id, { signal })
    if (signal.aborted) return
    if (result?.id !== id) {
      loadError.value = true
      return
    }
    detail.value = result
  } catch (e) {
    if (signal.aborted) return
    console.error('[UserErrorDetailModal] Failed to load error detail:', e)
    loadError.value = true
  } finally {
    if (!signal.aborted) {
      request = undefined
      loading.value = false
    }
  }
}

</script>

<style scoped>
.error-detail, .error-detail header { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; overflow-wrap: anywhere; }
.error-detail header { gap: 8px; }
.error-detail-message { font-weight: 600; white-space: pre-wrap; }
.error-detail summary { font-weight: 600; }
.error-detail dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(168px, 100%), 1fr)); gap: 12px; padding-block: 8px; }
.error-detail dt { color: var(--ritel-muted); font-size: .875rem; }
.error-detail dd { font-weight: 600; overflow-wrap: anywhere; }
.error-detail pre { max-height: 40vh; padding: 16px 18px; overflow: auto; border-radius: 18px; background: var(--ritel-surface-3); font-size: .875rem; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
