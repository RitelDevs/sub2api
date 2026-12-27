<template>
  <AppLayout>
    <template #actions>
      <button type="button" class="btn" :class="status?.open_incidents ? 'btn-tonal' : 'btn-secondary'" data-testid="monitor-v3-incidents" @click="showIncidents = true">
        {{ t('channelMonitorV3.user.incidents') }}<strong v-if="status?.open_incidents">{{ status.open_incidents }}</strong>
      </button>
    </template>
    <div class="open-page">
      <p v-if="error" class="flex flex-wrap items-center justify-between gap-3 rounded-3xl card-tone-orange px-6 py-3" role="alert">
        {{ error }}<button type="button" class="btn btn-secondary btn-sm" :disabled="loading" @click="load">{{ t('common.retry') }}</button>
      </p>
      <UserStatusList v-if="!error || status" :items="rows" :loading="loading" @refresh="load">
        <template #default="{ row }">
          <UserServiceHistory v-if="status" :status="status" :service="row.service" :latest="row.latest" :can-page="row.canPage" />
        </template>
        <template v-if="status" #footer>
          <div class="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
            <span v-if="status.data_through" class="tabular-nums">{{ t('channelMonitorV3.page.dataThrough', { time: formatTimestamp(status.data_through) }) }}</span>
            <select v-if="rows.length > 1" v-model="sortMode" class="input native-select-pill !w-auto" :aria-label="t('channelMonitorV3.page.sortLabel')" data-testid="monitor-v3-sort">
              <option value="default">{{ t('channelMonitorV3.page.sortDefault') }}</option>
              <option value="availability">{{ t('channelMonitorV3.page.sortAvailability') }}</option>
            </select>
            <p v-if="status.footer_note" class="w-full whitespace-pre-line [overflow-wrap:anywhere]">{{ status.footer_note }}</p>
          </div>
        </template>
      </UserStatusList>
    </div>
    <template v-if="showIncidents">
      <IncidentsDialog show :admin="false" @close="showIncidents = false" />
      <DialogLoadError v-if="retry" @retry="retry" @close="showIncidents = false" />
    </template>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import UserStatusList from '@/features/channel-monitor-v2/UserStatusList.vue'
import UserServiceHistory from '@/features/channel-monitor-v3/UserServiceHistory.vue'
import { componentModels, sortMonitorV3ComponentsByAvailability } from '@/features/channel-monitor-v3/monitorV3'
import { getStatus, type MonitorV3StatusPage } from '@/api/channelMonitorV3'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const { lazy, retry } = useTaskDialogs()
const IncidentsDialog = lazy(() => import('@/features/channel-monitor-v3/IncidentsDialog.vue'))
const showIncidents = ref(false)
const sortMode = ref<'default' | 'availability'>('default')
const status = ref<MonitorV3StatusPage | null>(null)
const loading = ref(false)
const error = ref('')
let controller: AbortController | undefined
let timer: ReturnType<typeof setInterval> | undefined

const rows = computed(() => {
  if (!status.value) return []
  const { categories, featured } = status.value
  const categoryById = new Map(categories.flatMap(category => category.components.map(service => [service.id, category.name] as const)))
  const services = categories.flatMap(category => category.components)
  if (featured && !categoryById.has(featured.id)) services.push(featured)
  const ordered = sortMode.value === 'availability' ? sortMonitorV3ComponentsByAvailability(services) : services
  return ordered.map(service => {
    // A combined service has one verdict. Do not attribute that verdict to each model.
    const models = componentModels(service)
    const category = categoryById.get(service.id)
    const name = category && category !== service.name ? `${category} · ${service.name}` : service.name
    const combined = models.length > 1
    // A configured outage threshold can be reached while some calls still succeed.
    const latest = service.status === 'unknown' ? null
      : [...service.cells].reverse().find(cell => cell && cell.status !== 'insufficient') ?? null
    const state = service.status === 'down' && latest && latest.success_rate > 0 ? 'disruption' as const : service.status
    return {
      key: String(service.id), service, state, latest, modelIcon: models[0], canPage: categoryById.has(service.id),
      title: combined ? `${service.name} · ${t('channelMonitorV3.user.combined')}` : models[0] || service.name,
      channel: combined ? models.join(' · ') : models.length ? name : category === service.name ? '' : category || '',
    }
  })
})

async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  try {
    const result = await getStatus(null, false, current.signal)
    if (current.signal.aborted) return
    status.value = result
    error.value = ''
  } catch (err) {
    if (!current.signal.aborted) error.value = extractApiErrorMessage(err, t('channelMonitorV3.page.loadFailed'))
  } finally {
    if (controller === current) loading.value = false
  }
}

onMounted(() => {
  void load()
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && !loading.value) void load()
  }, 60_000)
})
onBeforeUnmount(() => {
  controller?.abort()
  clearInterval(timer)
})
</script>
