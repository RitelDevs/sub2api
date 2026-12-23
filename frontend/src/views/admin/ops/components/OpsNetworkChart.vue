<template>
  <section class="open-section space-y-3" data-testid="ops-network-chart">
    <AppHeading as="h3" variant="subsection">{{ t('latencyObservability.networkTitle') }}</AppHeading>
    <p class="text-sm text-ink-muted">{{ t('latencyObservability.networkScope') }}</p>
    <div v-if="error" role="alert" class="flex flex-wrap items-center gap-3">
      {{ t('latencyObservability.error') }}
      <button type="button" class="btn btn-secondary" @click="load">{{ t('common.retry') }}</button>
    </div>
    <div v-else-if="!data" class="skeleton h-28" role="status" :aria-label="t('common.loading')" />
    <p v-else-if="!data?.points.length">{{ t('latencyObservability.empty') }}</p>
    <label v-if="instances.length" class="block max-w-sm text-sm">{{ t('latencyObservability.instance') }}
      <select v-model="selected" class="input mt-1"><option v-for="(id, i) in instances" :key="id" :value="id">{{ i + 1 }} · {{ id }}</option></select>
    </label>
    <div v-if="data?.points.length" class="grid gap-5 lg:grid-cols-3">
      <div v-for="series in curves" :key="series.key" class="min-w-0 [overflow-wrap:anywhere]" :data-testid="`network-${series.key}`">
        <AppHeading as="h4" variant="minor">{{ t(`latencyObservability.${series.key}`) }}</AppHeading>
        <svg viewBox="0 0 600 100" class="h-28 w-full" role="img" :aria-label="t(`latencyObservability.${series.key}`)">
          <path :d="path(series.values)" fill="none" stroke="currentColor" stroke-width="2" class="text-[var(--ritel-blue)]" />
          <circle v-for="(v, i) in series.values" :key="i" :cx="x(i, series.values)" :cy="y(v.value, series.values)" :r="v.value == null ? 0 : 3" class="fill-[var(--ritel-blue)]"><title>{{ formatTimestamp(v.at) }} · {{ v.value ?? t('latencyObservability.notCollected') }} · {{ v.status }}</title></circle>
        </svg>
        <p class="text-sm text-ink-muted">{{ series.values.at(-1)?.value ?? t('latencyObservability.notCollected') }} · {{ series.values.at(-1)?.status ?? t('latencyObservability.notCollected') }}</p>
        <p v-if="series.values.length" class="flex flex-wrap justify-between gap-1 text-sm text-ink-muted"><span>{{ formatTimestamp(series.values[0]?.at) }}</span><span>{{ formatTimestamp(series.values.at(-1)?.at) }}</span></p>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, ref, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { getNetworkSeries, type NetworkSeries } from '@/api/admin/opsNetwork'
const props = defineProps<{ refreshToken?: number }>()
const { t } = useI18n()
const data = ref<NetworkSeries | null>(null), error = ref(false), selected = ref('')
const instances = computed(() => [...new Set(data.value?.points.map(p => p.instance) ?? [])])
const points = computed(() => data.value?.points.filter(p => p.instance === selected.value) ?? [])
interface Value { at: string; value: number | null; status: string }
const curves = computed(() => [
  { key: 'egress', values: points.value.map(p => ({ at: p.at, value: p.egress_mbps, status: p.egress_status })) },
  { key: 'retrans', values: points.value.map(p => ({ at: p.at, value: p.tcp_retrans_percent, status: p.tcp_status })) },
  { key: 'qdisc', values: points.value.map(p => ({ at: p.at, value: p.qdisc_drops, status: p.qdisc_status })) },
])
const x = (i: number, values: Value[]) => {
  const start = Date.parse(values[0]?.at ?? '')
  const end = Date.parse(values.at(-1)?.at ?? '')
  const value = Date.parse(values[i]?.at ?? '')
  return Number.isFinite(start + end + value) ? 10 + (value - start) * 580 / Math.max(60000, end - start) : 10
}
const y = (value: number | null, values: Value[]) => 90 - (value ?? 0) * 80 / Math.max(1, ...values.map(v => v.value ?? 0))
const path = (values: Value[]) => {
  let result = '', connected = false
  values.forEach((v, i) => {
    if (v.value == null || (i > 0 && Date.parse(v.at) - Date.parse(values[i - 1]!.at) > 90000)) connected = false
    if (v.value != null) { result += `${connected ? 'L' : 'M'}${x(i, values)},${y(v.value, values)} `; connected = true }
  })
  return result
}
let controller: AbortController | undefined
async function load() {
  controller?.abort(); const current = new AbortController(); controller = current; error.value = false
  try {
    const result = await getNetworkSeries(current.signal)
    if (current === controller && !current.signal.aborted) {
      if (!Array.isArray(result?.points)) throw new Error('Missing network samples')
      data.value = result
      if (!instances.value.includes(selected.value)) selected.value = instances.value[0] ?? ''
    }
  } catch { if (current === controller && !current.signal.aborted) error.value = true }
}
watch(() => props.refreshToken, load, { immediate: true })
onUnmounted(() => { controller?.abort(); controller = undefined })
</script>
