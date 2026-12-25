<template>
  <BaseDialog :show="show" :title="t('usage.errors.detail.title')" width="wide" @close="emit('update:show', false)">
    <div v-if="loading" class="flex justify-center py-12"><LoadingSpinner /></div>

    <div v-else-if="loadError" class="grid justify-items-center gap-4 py-10 text-center" role="alert">
      {{ t('usage.errors.detail.loadFailed') }}
      <button v-if="errorId != null" type="button" class="btn btn-secondary" @click="fetchDetail(errorId)">{{ t('usage.troubleshooting.retry') }}</button>
    </div>

    <div v-else-if="detail" class="error-detail">
      <header>
        <span class="badge" :class="statusClass(detail.status_code)">{{ formatErrorStatusLabel(detail.status_code, t) }}</span>
        <p v-if="detail.message || detail.status_code === 499" class="error-detail-message">{{ formatErrorMessageForStatus(detail.status_code, userErrorMessage(detail, t), t) }}</p>
        <p v-if="detail.category === 'transport_error' && detail.status_code >= 200 && detail.status_code < 300">{{ t('usage.errors.detail.streamFailedAfterHeaders') }}</p>
      </header>
      <dl>
        <div v-for="fact in facts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
      </dl>
      <UsageTroubleshooting :key="detail.id" :detail="detail" />
      <section v-if="detail.error_body">
        <h3>{{ t(detail.category === 'transport_error' ? 'usage.errors.detail.gatewayErrorBody' : 'usage.errors.detail.responseBody') }}</h3>
        <pre tabindex="0">{{ detail.error_body }}</pre>
      </section>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { getMyErrorDetail } from '@/api/usage'
import { formatDateTime } from '@/utils/format'
import type { UserErrorRequestDetail } from '@/types'
import UsageTroubleshooting from './UsageTroubleshooting.vue'
import { formatErrorStatusLabel, formatErrorMessageForStatus } from '@/utils/errorBadges'
import { userErrorMessage } from '@/utils/userErrorMessage'

const props = defineProps<{
  show: boolean
  errorId: number | null
}>()

const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
}>()

const { t } = useI18n()

const loading = ref(false)
const loadError = ref(false)
const detail = ref<UserErrorRequestDetail | null>(null)
let request: AbortController | undefined
const facts = computed(() => {
  const item = detail.value
  if (!item) return []
  return [
    { label: t('usage.errors.time'), value: formatDateTime(item.created_at) },
    { label: t('usage.errors.model'), value: item.model || '-' },
    { label: t('usage.errors.category'), value: t('usage.errors.categories.' + item.category) },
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
    if (!signal.aborted) detail.value = result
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

function statusClass(code: number) {
  if (code >= 500) return 'badge-danger'
  if (code === 429) return 'badge-warning'
  return 'badge-gray'
}
</script>

<style scoped>
.error-detail, .error-detail header, .error-detail section { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; }
.error-detail { gap: 24px; }
.error-detail header { justify-items: start; gap: 10px; }
.error-detail-message { font-size: 1.25rem; font-weight: 600; overflow-wrap: anywhere; }
.error-detail section { gap: 10px; }
.error-detail dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr)); gap: 16px 24px; }
.error-detail dt { color: var(--ritel-muted); font-size: .875rem; }
.error-detail dd { font-weight: 600; overflow-wrap: anywhere; }
.error-detail pre { max-height: 40vh; padding: 16px 18px; overflow: auto; border-radius: 18px; background: var(--ritel-surface-3); font-size: .875rem; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
