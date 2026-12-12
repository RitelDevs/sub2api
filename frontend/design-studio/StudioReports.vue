<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import PrismOverview from '@/design/console/prism/workspace/PrismOverview.vue'
import PrismAnalytics from '@/design/console/prism/workspace/PrismAnalytics.vue'
import type { PrismRecordFilter, PrismUsagePreset } from '@/design/console/prism/workspace/analytics'
import type { OverviewRange } from '@/design/console/prism/workspace/overview'
import type { StudioKey } from './fixtures'
import { aggregate, calendarTrend, firstDay, historyRows, sampleDay } from './usage-fixtures'
const props = defineProps<{ page: string; keys: StudioKey[]; scenario: string; params: URLSearchParams }>()
const emit = defineEmits<{ navigate: [id: string]; retry: [] }>()
const days = ref<OverviewRange>(90),
  preset = ref<PrismUsagePreset>('7days'),
  limit = ref(24)
const all = computed(() =>
  props.scenario === 'normal'
    ? historyRows.filter((row) => props.keys.some((key) => key.id === row.keyId))
    : [],
)
const series = computed(() => aggregate(all.value, preset.value)),
  calendar = computed(() => calendarTrend(all.value)),
  today = computed(() => aggregate(all.value, 'last24Hours').stats)
const state = computed(() => (props.scenario === 'error' ? ('error' as const) : ('ready' as const)))
const overviewStats = computed(() => ({
  today_actual_cost: today.value.total_actual_cost,
  today_tokens: today.value.total_tokens,
  today_requests: today.value.total_requests,
  active_api_keys: props.keys.filter((key) => key.active).length,
  total_api_keys: props.keys.length,
}))
const quotas = computed(() =>
  props.keys.map((key) => ({
    id: key.id,
    name: key.name,
    quota: key.quotaLimit ?? 0,
    quota_used: key.quotaUsed ?? 0,
    rate_limit_5h: key.active ? 2 + (key.id % 4) : 0,
    usage_5h: recentCost(key.id, 5),
    rate_limit_7d: key.active ? 20 + (key.id % 12) : 0,
    usage_7d: recentCost(key.id, 168),
  })),
)
function recentCost(id: number, hours: number) {
  const threshold = new Date(Date.parse(`${sampleDay}T23:59:59Z`) - hours * 3_600_000)
    .toISOString()
    .slice(0, 19)
  return all.value.reduce((n, row) => n + (row.keyId === id && row.time > threshold ? row.cost : 0), 0)
}
function link(options: Record<string, string> = {}) {
  const query = new URLSearchParams(options).toString()
  return '#records' + (query ? '?' + query : '')
}
function openRecords(filter: PrismRecordFilter) {
  const query: Record<string, string> = {
    from: firstDay(preset.value === '7days' ? 7 : preset.value === '30days' ? 30 : 1),
    to: sampleDay,
  }
  if (filter.date) query.date = filter.date
  if (filter.model) query.model = filter.model
  emit('navigate', link(query).slice(1))
}
const selectedKeys = computed(() => props.params.getAll('key'))
const recordRows = computed(() => {
  const keys = new Set(selectedKeys.value.map(Number))
  const model = props.params.get('model')
  const date = (props.params.get('date') || '').replace(' ', 'T').slice(0, 13)
  const from = props.params.get('from')
  const to = props.params.get('to')
  return all.value.filter((row) => {
    return (
      (!keys.size || keys.has(row.keyId)) &&
      (!model || row.model === model) &&
      row.time.startsWith(date) &&
      (!from || row.time.slice(0, 10) >= from) &&
      (!to || row.time.slice(0, 10) <= to)
    )
  })
})
function keyName(id: number) {
  return props.keys.find((key) => key.id === id)?.name || String(id)
}
function changeFilter(key: string, value: string) {
  const q = new URLSearchParams(props.params)
  if (key !== 'id') q.delete('id')
  if (value) q.set(key, value)
  else q.delete(key)
  emit('navigate', 'records' + (q.size ? '?' + q.toString() : ''))
}
const distinctModels = computed(() => [...new Set(all.value.map((row) => row.model))].sort())
const request = computed(() => recordRows.value.find((row) => row.id === props.params.get('id')))
const inspector = ref<HTMLElement>()
let detailTrigger: HTMLElement | null = null
function showRequest(id: string, event: MouseEvent) {
  detailTrigger = event.currentTarget as HTMLElement
  changeFilter('id', id)
}
watch(
  request,
  async (current) => {
    await nextTick()
    if (current && inspector.value) {
      inspector.value.focus({ preventScroll: true })
      inspector.value.scrollIntoView({ block: 'nearest' })
    } else if (detailTrigger?.isConnected) {
      detailTrigger.focus()
      detailTrigger = null
    }
  },
  { immediate: true, flush: 'post' },
)
const dateLabel = computed(
  () =>
    props.params.get('date') ||
    [props.params.get('from'), props.params.get('to')].filter(Boolean).join(' – '),
)
watch(
  () => {
    const filters = new URLSearchParams(props.params)
    filters.delete('id')
    return `${props.page}?${filters}`
  },
  () => {
    limit.value = 24
  },
)
function refreshOverview() {
  if (props.scenario === 'error') emit('retry')
  else lastRefresh.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
}
const lastRefresh = ref('')
</script>
<template>
  <PrismOverview
    v-if="page === 'overview'"
    locale="zh"
    name="Ritel"
    :days="days"
    :end-date="sampleDay"
    :trend="calendar"
    :keys="quotas"
    :balance="42.8"
    :stats="overviewStats"
    :states="{ trend: state, keys: state, stats: state, balance: state }"
    keys-href="#keys"
    records-href="#records"
    :usage-href="(date) => link({ date })"
    :key-href="(id) => link({ key: String(id) })"
    @range="days = $event"
    @refresh="refreshOverview"
  >
    <template #recent
      ><section class="report-recent">
        <header>
          <h2>最近请求</h2>
          <a href="#records">全部记录 ↗</a>
        </header>
        <p v-if="lastRefresh" role="status">样例已刷新 · {{ lastRefresh }}</p>
        <p v-if="!all.length">{{ state === 'error' ? '请求记录暂时无法读取。' : '尚无请求。' }}</p>
        <a v-for="row in all.slice(0, 3)" :key="row.id" :href="link({ id: row.id })"
          ><time>{{ row.time.slice(11, 19) }}</time
          ><code>{{ row.model }}</code
          ><span>{{ row.ms }} ms</span></a
        >
      </section></template
    >
  </PrismOverview>
  <PrismAnalytics
    v-else-if="page === 'analytics'"
    v-bind="series"
    timezone="UTC"
    :preset="preset"
    :granularity="preset === 'last24Hours' ? 'hour' : 'day'"
    :failed="scenario === 'error'"
    @range="preset = $event"
    @records="openRecords"
    @retry="emit('retry')"
  />
  <section v-else class="studio-records" aria-labelledby="report-title">
    <header class="report-title">
      <h1 id="report-title">请求记录</h1>
      <p>{{ recordRows.length.toLocaleString('zh-CN') }} 条记录 · UTC</p>
    </header>
    <div class="report-filter">
      <label
        >模型<select
          :value="params.get('model') || ''"
          @change="changeFilter('model', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">全部模型</option>
          <option v-for="name in distinctModels" :key="name">{{ name }}</option>
        </select></label
      ><label
        >密钥<select
          :value="selectedKeys.length > 1 ? 'selection' : selectedKeys[0] || ''"
          @change="changeFilter('key', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">全部密钥</option>
          <option v-if="selectedKeys.length > 1" value="selection" disabled>
            已选 {{ selectedKeys.length }} 把密钥
          </option>
          <option v-for="key in keys" :key="key.id" :value="key.id">{{ key.name }}</option>
        </select></label
      ><span v-if="dateLabel">{{ dateLabel }}</span
      ><a v-if="params.size" href="#records">清除筛选</a>
    </div>
    <section
      v-if="request"
      ref="inspector"
      id="report-inspector"
      class="report-inspector"
      tabindex="-1"
      aria-labelledby="report-detail-title"
    >
      <header>
        <h2 id="report-detail-title">请求详情</h2>
        <button type="button" @click="changeFilter('id', '')">收起</button>
      </header>
      <code>{{ request.id }}</code>
      <p>{{ request.time.replace('T', ' ') }} UTC · {{ keyName(request.keyId) }} · {{ request.model }}</p>
      <p>输入 {{ request.input }} · 输出 {{ request.output }} · 缓存 {{ request.cache }} Token</p>
      <p>实际扣费 ${{ request.cost.toFixed(5) }} · {{ request.ms }} ms</p>
    </section>
    <p v-if="scenario === 'error'" role="alert">
      数据读取失败。 <button type="button" @click="emit('retry')">重试</button>
    </p>
    <p v-else-if="!recordRows.length">当前筛选下没有请求。</p>
    <table v-else>
      <thead>
        <tr>
          <th>时间 / 模型</th>
          <th>密钥</th>
          <th>Token</th>
          <th>实际扣费</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in recordRows.slice(0, limit)" :key="row.id">
          <td>
            <button
              type="button"
              :aria-expanded="request?.id === row.id"
              :aria-controls="request?.id === row.id ? 'report-inspector' : undefined"
              @click="showRequest(row.id, $event)"
            >
              <time>{{ row.time.replace('T', ' ') }}</time
              ><code>{{ row.model }}</code>
            </button>
          </td>
          <td>{{ keyName(row.keyId) }}</td>
          <td>{{ (row.input + row.output + row.cache).toLocaleString('zh-CN') }}</td>
          <td>${{ row.cost.toFixed(4) }}</td>
        </tr>
      </tbody>
    </table>
    <button v-if="recordRows.length > limit" type="button" class="report-more" @click="limit += 24">
      显示更多
    </button>
  </section>
</template>
<style scoped>
.report-recent header,
.report-inspector header,
.report-recent > a,
.report-filter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.report-recent h2,
.report-inspector h2 {
  margin: 0;
  font: 600 14px/1.5 var(--ag-v2-font-sans);
}
.report-recent a,
.report-filter a {
  color: inherit;
}
.report-recent header a,
.report-filter,
.report-recent span,
.report-recent time {
  color: var(--console-muted);
  font-size: 12px;
}
.report-recent > a {
  text-decoration: none;
  border-top: 1px solid var(--console-line);
  min-height: 36px;
}
.report-recent header {
  margin-bottom: 8px;
}
.report-recent code {
  margin-right: auto;
  font: 12px var(--ag-v2-font-mono);
}
.report-title h1 {
  margin: 0;
  font: 550 clamp(24px, 3vw, 32px) / 1.3 var(--ag-v2-font-sans);
}
.report-title p,
.report-inspector p {
  color: var(--console-muted);
  font-size: 13px;
}
.report-filter {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin: 18px 0;
}
.report-filter label {
  display: flex;
  align-items: center;
  gap: 6px;
}
.report-filter select,
.report-inspector button,
.report-more {
  padding: 6px 8px;
  background: var(--surface-1);
  border: 1px solid var(--console-line);
  border-radius: 5px;
  color: var(--console-text);
}
.studio-records table {
  width: 100%;
  border-collapse: collapse;
  font: 13px/1.5 var(--ag-v2-font-sans);
}
.studio-records th,
.studio-records td {
  padding: 9px 6px;
  border-bottom: 1px solid var(--console-line);
  text-align: end;
}
.studio-records th:first-child,
.studio-records td:first-child {
  text-align: start;
}
.studio-records th {
  color: var(--console-muted);
  font-size: 12px;
}
.studio-records td:first-child button {
  color: inherit;
  background: transparent;
  border: 0;
  display: grid;
  gap: 3px;
  text-align: left;
  padding: 1px 0;
}
.studio-records td:first-child time {
  color: var(--console-muted);
  font: 10px var(--ag-v2-font-mono);
}
.studio-records button {
  cursor: pointer;
}
.report-inspector {
  padding: 14px;
  margin-block: 10px;
  border: 1px solid var(--console-line);
  border-radius: 8px;
  background: var(--surface-1);
}
.report-more {
  margin-top: 10px;
}
@media (max-width: 560px) {
  .studio-records :is(th, td):nth-child(2) {
    display: none;
  }
  .report-filter label {
    width: 100%;
  }
  .report-filter select {
    flex: 1;
    min-width: 0;
  }
  .studio-records td {
    padding: 8px 2px;
  }
  .studio-records td:first-child button {
    min-height: 44px;
  }
  .report-recent > a {
    min-height: 44px;
  }
}
</style>
