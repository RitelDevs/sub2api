<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { overviewDuration, usageCharge } from '@/components/user/dashboard/overviewRequests'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatMultiplier } from '@/utils/formatters'
import { usageWords } from '@/components/user/usageAnalytics'
import { keyUsageWords } from './words'
import type { Charges } from './requests'

const props = defineProps<{ day: string; charges?: Charges; error?: string }>()
defineEmits<{ retry: [] }>()
const { t, locale } = useI18n()
const words = computed(() => keyUsageWords(locale.value))
const labels = computed(() => usageWords(locale.value))
const toolbar = ref<HTMLElement>()
const search = ref('')
const count = ref(5)
watch(search, () => { count.value = 5 })
const matches = computed(() => {
  const term = search.value.trim().toLowerCase()
  const rows = props.charges?.rows ?? []
  return term ? rows.filter(row => [row.request_id, row.model, formatTimestamp(row.created_at), usageCharge(row.actual_cost)]
    .some(value => value?.toLowerCase().includes(term))) : rows
})
const columns = computed(() => [
  { key: 'model', label: t('usage.model') },
  { key: 'created_at', label: t('usage.time'), formatter: (v: string) => formatTimestamp(v) },
  { key: 'actual_cost', label: labels.value.actual_cost },
  { key: 'request_id', label: t('usage.troubleshooting.requestId') },
  { key: 'total_cost', label: labels.value.cost, formatter: (v: number) => usageCharge(v) },
  { key: 'rate_multiplier', label: t('usage.rate'), formatter: (v: number) => v == null ? '—' : `×${formatMultiplier(v)}` },
  { key: 'input_tokens', label: t('keyUsage.inputTokens') },
  { key: 'output_tokens', label: t('keyUsage.outputTokens') },
  { key: 'cache_read_tokens', label: t('keyUsage.cacheReadTokens') },
  { key: 'cache_creation_tokens', label: t('keyUsage.cacheCreationTokens') },
  { key: 'image_count', label: t('usage.imageCount') },
  { key: 'duration_ms', label: t('usage.duration'), formatter: overviewDuration },
  { key: 'first_token_ms', label: t('usage.firstToken'), formatter: overviewDuration },
  { key: 'request_type', label: t('usage.type') },
  { key: 'billing_mode', label: t('keyUsage.billingType') },
  { key: 'inbound_endpoint', label: t('usage.inboundEndpoint') },
  { key: 'reasoning_effort', label: t('usage.reasoningEffort') },
  { key: 'upstream_response_model', label: t('usage.responseModel') },
])
</script>

<template>
  <section class="key-records open-page" :aria-busy="!charges && !error">
    <header>
      <AppHeading variant="section">{{ t('usage.costDetails') }}</AppHeading>
      <time :datetime="day">{{ day }}</time>
      <div v-if="charges?.rows.length" class="tools">
        <SearchInput v-model="search" :placeholder="words.search" :label="words.search" />
        <div ref="toolbar" />
      </div>
    </header>
    <p v-if="error" role="alert" class="key-error">{{ error }} <button type="button" class="btn btn-secondary" @click="$emit('retry')">{{ t('common.retry') }}</button></p>
    <LoadingRegion v-else-if="!charges" class="skeleton h-40" />
    <template v-else>
      <p v-if="charges.partial" role="alert">{{ words.partial }}</p>
      <DataTable v-if="matches.length" :toolbar-target="toolbar" :data="matches.slice(0, count)" :columns="columns" :primary-columns="['model', 'created_at', 'actual_cost']" row-key="id" column-order-key="public-key-charges:v1">
        <template #cell-model="{ value }"><strong>{{ value }}</strong></template>
        <template #cell-actual_cost="{ value }"><strong class="charge">{{ usageCharge(value) }}</strong></template>
      </DataTable>
      <EmptyState v-else :title="search.trim() ? words.noMatch : labels.empty" description="" />
      <button v-if="matches.length > count" type="button" class="btn btn-secondary self-center" @click="count += 20">{{ words.next }}</button>
    </template>
  </section>
</template>

<style scoped>
header { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 16px; padding-inline: 12px; }
time { color: var(--ritel-muted); font-variant-numeric: tabular-nums; }
.tools { display: flex; align-items: center; gap: 8px; width: min(100%, 396px); margin-inline-start: auto; }
.tools label { min-width: 0; }
strong { overflow-wrap: anywhere; }
.charge { color: var(--ritel-primary); font-variant-numeric: tabular-nums; }
.key-error { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; padding-inline: 12px; color: var(--ritel-danger); }
@media (max-width: 720px) { header { padding-inline: 4px; } .tools { width: 100%; } }
</style>
