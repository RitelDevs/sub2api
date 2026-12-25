<template>
  <section class="open-page">
    <form class="filter-controls" @submit.prevent="applyFilters">
      <input v-model="form.start_date" type="date" class="input usage-field" :aria-label="t('teams.usage.startDate') + ' UTC'" :title="t('teams.usage.startDate') + ' UTC'" />
      <input v-model="form.end_date" type="date" class="input usage-field" :aria-label="t('teams.usage.endDate') + ' UTC'" :title="t('teams.usage.endDate') + ' UTC'" />
      <select v-if="canViewTeam" v-model="form.user_id" class="input usage-field" data-testid="team-usage-member" :aria-label="t('teams.usage.memberFilter')">
        <option :value="null">{{ t('teams.usage.allMembers') }}</option>
        <option v-if="form.user_id && !members.some(m => m.user_id === form.user_id)" :value="form.user_id">#{{ form.user_id }}</option>
        <option v-for="m in members" :key="m.user_id" :value="m.user_id">{{ m.username || m.email || '#' + m.user_id }}</option>
      </select>
      <input v-model.trim="form.model" class="input usage-field" maxlength="128" :aria-label="t('teams.usage.modelFilter')" :placeholder="t('teams.usage.modelFilter')" />
      <button type="button" class="btn btn-secondary" :aria-expanded="showMore" @click="showMore = !showMore">{{ t('teams.usage.more') }}</button>
      <input v-show="showMore" v-model.number="form.api_key_id" type="number" min="1" step="1" class="input usage-field" :aria-label="t('teams.usage.keyId')" :placeholder="t('teams.usage.keyId')" />
      <input v-show="showMore" v-model.number="form.group_id" type="number" min="1" step="1" class="input usage-field" :aria-label="t('teams.usage.groupId')" :placeholder="t('teams.usage.groupId')" data-testid="team-usage-group" />
      <button class="btn btn-tonal" :disabled="loading" data-testid="apply-usage">{{ t('common.search') }}</button>
      <button type="button" class="btn btn-secondary sm:ml-auto" :disabled="loading || exporting || !result?.total" data-testid="team-usage-export" @click="download">
        {{ exporting ? t('teams.usage.exporting') : t('teams.usage.exportAll') }}
      </button>
    </form>
    <div v-if="chips.length" class="flex flex-wrap gap-2">
      <button v-for="chip in chips" :key="chip.key" type="button" class="chip" :aria-label="`${t('teams.usage.clear')} ${chip.text}`" @click="drop(chip)">{{ chip.text }} ×</button>
    </div>
    <p v-if="exportError" class="input-error-text !mt-0" role="alert">{{ exportError }}</p>
    <TeamLoadError v-if="error" :message="error" @retry="refresh" />
    <div v-else-if="loading" class="open-page" role="status" :aria-label="t('common.loading')"><div class="skeleton h-28 !rounded-[28px]"></div><div class="skeleton h-72 !rounded-[36px]"></div></div>
    <template v-else-if="result">
      <dl class="open-metric-strip">
        <div v-for="metric in metrics" :key="metric.name" class="open-metric">
          <dt class="text-sm text-muted">{{ metric.name }}</dt>
          <dd class="ritel-number-display break-all text-2xl">{{ metric.value }}</dd>
        </div>
      </dl>
      <div v-if="canViewTeam && result.summary.members.length" class="card card-body">
        <AppHeading variant="subsection" as="h2" class="mb-4">{{ t('teams.usage.breakdownTitle') }}</AppHeading>
        <DataTable :columns="memberColumns" :data="result.summary.members" row-key="user_id" :sticky-actions-column="false">
          <template #cell-member="{ row }">
            <button type="button" class="theme-action-link" @click="filterMember(row.user_id)">{{ row.username || '#' + row.user_id }}</button>
          </template>
          <template #cell-tokens="{ row }">{{ tokenCount(row) }}</template>
          <template #cell-actual_cost="{ row }">{{ formatTeamUsd(row.actual_cost, 4) }}</template>
        </DataTable>
      </div>
      <div class="card card-body">
        <AppHeading variant="subsection" as="h2" class="mb-4">{{ t('teams.usage.logsTitle') }}</AppHeading>
        <DataTable :columns="columns" :data="result.items" row-key="id" :sticky-actions-column="false">
          <template #cell-created_at="{ row }"><span class="tabular-nums">{{ new Date(row.created_at).toISOString().slice(0, 19).replace('T', ' ') }}</span></template>
          <template #cell-user="{ row }">{{ row.username || '#' + row.user_id }}</template>
          <template #cell-key="{ row }">
            <button type="button" class="theme-action-link break-all text-left" @click="filterKey(row.api_key_id)">{{ row.key_name }} #{{ row.api_key_id }}</button>
          </template>
          <template #cell-group="{ row }">
            <button v-if="row.group_id" type="button" class="theme-action-link" @click="filterGroup(row.group_id)">#{{ row.group_id }}</button>
            <span v-else>—</span>
          </template>
          <template #cell-model="{ row }"><span class="break-all">{{ row.model }}</span></template>
          <template #cell-tokens="{ row }">{{ tokenCount(row) }}</template>
          <template #cell-actual_cost="{ row }">{{ formatTeamUsd(row.actual_cost, 6) }}</template>
          <template #empty><EmptyState :title="t('teams.usage.noLogs')" icon="chart" /></template>
        </DataTable>
        <Pagination v-if="result.total > 0" :page="page" :total="result.total" :page-size="size"
          @update:page="p => { page = p; refresh() }"
          @update:page-size="s => { size = s; page = 1; refresh() }" />
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveAs } from 'file-saver'
import { teamsAPI } from '@/api/teams'
import type { TeamMember, TeamUsageQueryParams } from '@/types/teams'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import TeamLoadError from './TeamLoadError.vue'
import { extractTeamErrorMessage, formatTeamUsd } from '@/utils/teamFormat'

const props = defineProps<{
  teamId: number
  canViewTeam: boolean
  members: TeamMember[]
  initialMember: number | null
  initialKey: number | null
}>()
const { t } = useI18n()
function defaults() {
  const now = new Date()
  const end_date = now.toISOString().slice(0, 10)
  now.setUTCDate(now.getUTCDate() - 29)
  return { start_date: now.toISOString().slice(0, 10), end_date, user_id: null as number | null,
    api_key_id: null as number | null | '', group_id: null as number | null | '', model: '' }
}
const form = reactive(defaults())
const applied = ref<TeamUsageQueryParams>({})
const page = ref(1)
const size = ref(20)
const result = ref<Awaited<ReturnType<typeof teamsAPI.getTeamUsage>> | null>(null)
const error = ref('')
const loading = ref(false)
const exporting = ref(false)
const exportError = ref('')
const showMore = ref(false)
let sequence = 0
const tokenCount = (r: { input_tokens: number; output_tokens: number; cache_tokens: number }) =>
  (r.input_tokens + r.output_tokens + r.cache_tokens).toLocaleString()
const metrics = computed(() => {
  const r = result.value?.summary
  return r ? [
    { name: t('teams.usage.totalRequests'), value: r.requests.toLocaleString() },
    { name: t('teams.usage.totalTokens'), value: tokenCount(r) },
    { name: t('teams.usage.standardCost'), value: formatTeamUsd(r.total_cost, 6) },
    { name: t('teams.usage.actualCost'), value: formatTeamUsd(r.actual_cost, 6) },
  ] : []
})
const memberColumns = computed(() => [
  { key: 'member', label: t('teams.usage.columns.member') },
  { key: 'requests', label: t('teams.usage.columns.requests') },
  { key: 'tokens', label: t('teams.usage.columns.tokens') },
  { key: 'actual_cost', label: t('teams.usage.columns.actualCost') },
])
const columns = computed(() => [
  { key: 'created_at', label: t('teams.usage.columns.time') + ' (UTC)' },
  ...(props.canViewTeam ? [{ key: 'user', label: t('teams.usage.columns.member') }] : []),
  { key: 'key', label: t('teams.usage.columns.apiKey') },
  { key: 'group', label: t('teams.usage.groupId') },
  { key: 'model', label: t('teams.usage.columns.model') },
  { key: 'tokens', label: t('teams.usage.columns.tokens') },
  { key: 'actual_cost', label: t('teams.usage.columns.actualCost') },
])
async function refresh() {
  const current = ++sequence
  error.value = ''
  exportError.value = ''
  result.value = null
  loading.value = true
  try {
    const response = await teamsAPI.getTeamUsage(props.teamId, { ...applied.value, page: page.value, page_size: size.value })
    if (!response?.summary || !Array.isArray(response.items)) throw new Error(t('teams.usage.loadFailed'))
    if (current === sequence) result.value = response
  } catch (e) {
    if (current === sequence) error.value = extractTeamErrorMessage(e, t('teams.usage.loadFailed'))
  } finally {
    if (current === sequence) loading.value = false
  }
}
function applyFilters() {
  page.value = 1
  applied.value = {
    user_id: props.canViewTeam ? form.user_id || undefined : undefined,
    api_key_id: form.api_key_id || undefined, group_id: form.group_id || undefined, model: form.model || undefined,
    start_date: form.start_date || undefined, end_date: form.end_date || undefined,
  }
  void refresh()
}
function filterMember(id: number) { form.user_id = id; applyFilters() }
function filterGroup(id: number) { form.group_id = id; applyFilters() }
function filterKey(id: number) { form.api_key_id = id; applyFilters() }
const chips = computed(() => {
  const a = applied.value
  return [
    { key: 'user_id' as const, text: a.user_id && (props.members.find(m => m.user_id === a.user_id)?.username || '#' + a.user_id), empty: null },
    { key: 'api_key_id' as const, text: a.api_key_id && `${t('teams.usage.keyId')} #${a.api_key_id}`, empty: null },
    { key: 'group_id' as const, text: a.group_id && `${t('teams.usage.groupId')} #${a.group_id}`, empty: null },
    { key: 'model' as const, text: a.model, empty: '' },
  ].filter(chip => chip.text)
})
function drop(chip: { key: 'user_id' | 'api_key_id' | 'group_id' | 'model'; empty: null | string }) {
  Object.assign(form, { [chip.key]: chip.empty })
  applyFilters()
}
async function download() {
  if (!result.value?.total || exporting.value) return
  const current = sequence
  const { start_date, end_date } = result.value.summary
  const team = props.teamId
  exporting.value = true
  exportError.value = ''
  try {
    const csv = await teamsAPI.exportTeamUsage(team, { ...applied.value, start_date, end_date })
    if (!(csv instanceof Blob) || !csv.type.startsWith('text/csv')) throw new Error()
    if (current === sequence) saveAs(csv, `team-${team}-${start_date}-${end_date}.csv`)
  } catch {
    if (current === sequence) exportError.value = t('teams.usage.exportFailed')
  } finally {
    exporting.value = false
  }
}
watch(() => [props.teamId, props.canViewTeam], () => {
  Object.assign(form, defaults(), { user_id: props.canViewTeam ? props.initialMember : null, api_key_id: props.initialKey })
  applyFilters()
}, { immediate: true })
onUnmounted(() => { sequence++ })
defineExpose({ refresh })
</script>

<style scoped>
.usage-field { flex: 1 1 150px; max-width: 200px; }
@media (max-width: 639px) { .usage-field { flex-basis: calc(50% - 4px); max-width: none; } }
</style>
