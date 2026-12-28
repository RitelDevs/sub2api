<template>
  <TablePageLayout class="min-w-0" data-testid="user-recharge-table">
    <template #actions>
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <AppHeading>{{ t('accountOps.desk.payments') }}</AppHeading>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.userRechargeRecords" :user-id="auth.user?.id" />
        </div>
        <SwitchField v-model="automatic" :label="t('userRecharges.autoRefresh')" data-testid="user-recharge-auto" />
      </header>
    </template>
    <template #filters>
      <FilterBar :active="[applied.source, applied.method, applied.days].filter(Boolean).length" :submittable="false" @submit="apply" @reset="reset">
        <input v-model="draft.search" autocomplete="off" spellcheck="false" autocapitalize="none" class="input filter-bar-search" :aria-label="t('userRecharges.account')" :placeholder="t('userRecharges.search')" maxlength="200" data-testid="user-recharge-search" />
        <button type="submit" class="btn btn-tonal">{{ t('userRecharges.query') }}</button>
        <template #more>
          <label>{{ t('userRecharges.source') }}
            <select v-model="draft.source" class="input" data-testid="user-recharge-source" @change="apply">
              <option value="">{{ t('userRecharges.allSources') }}</option>
              <option v-for="source in USER_RECHARGE_SOURCES" :key="source" :value="source">{{ t(`userRecharges.sources.${source}`) }}</option>
            </select>
          </label>
          <label>{{ t('userRecharges.method') }}
            <select v-model="draft.method" class="input" data-testid="user-recharge-method" @change="apply">
              <option value="">{{ t('userRecharges.allMethods') }}</option>
              <option v-for="method in USER_RECHARGE_METHODS" :key="method" :value="method">{{ t(`userRecharges.methods.${method}`) }}</option>
            </select>
          </label>
          <label>{{ t('userRecharges.period') }}
            <select v-model.number="draft.days" class="input" data-testid="user-recharge-period" @change="apply">
              <option :value="0">{{ t('userRecharges.allTime') }}</option>
              <option :value="30">{{ t('userRecharges.last30') }}</option>
              <option :value="7">{{ t('userRecharges.last7') }}</option>
            </select>
          </label>
        </template>
        <template #tools>
          <RefreshButton :spinning="loading" :label="t('userRecharges.refresh')" :disabled="loading" @click="refresh" />
        </template>
      </FilterBar>
    </template>
    <template #table>
      <div class="space-y-3">
        <div v-if="result" class="flex flex-wrap gap-2 text-sm text-ink-muted">
          <span>{{ t('userRecharges.updated', { time: formatTimestamp(result.queried_at) }) }} · {{ timezone }}</span>
          <span v-if="result.page > 1">{{ t('userRecharges.historyPage') }}</span>
        </div>
        <div v-if="failedPage" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
          {{ t(result ? 'userRecharges.failed' : 'accountOps.desk.loadFailed') }}
          <button type="button" class="btn btn-secondary" :disabled="loading" @click="load(failedPage)">{{ t('common.retry') }}</button>
        </div>
        <p v-if="result?.unlinked_legacy_card_orders" class="text-sm text-[var(--ritel-orange-deep)]">
          {{ t('userRecharges.legacyCards', { count: result.unlinked_legacy_card_orders }) }}
        </p>
        <UserRechargeRecords v-if="result || loading" @inspect="emit('inspect', $event)" :rows="result?.items ?? []" :loading="loading" />
      </div>
    </template>
    <template #pagination>
      <RechargePagination v-if="result" :data="result" label="userRecharges.pagination" :loading="loading" @page="load" />
      <details class="mt-2 text-sm text-ink-muted"><summary>{{ t('profitOps.method') }}</summary>{{ t('userRecharges.description') }}</details>
    </template>
  </TablePageLayout>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { USER_RECHARGE_METHODS, USER_RECHARGE_SOURCES, listUserRecharges, type UserRechargePage } from '@/api/admin/userRecharges'
import AppHeading from '@/components/common/AppHeading.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { browserTimezone, formatTimestamp } from '@/utils/consoleDisplay'
import type { Entry } from './reconciliation'
import RechargePagination from './RechargePagination.vue'
import UserRechargeRecords from './UserRechargeRecords.vue'

const emit = defineEmits<{ inspect: [entry: Entry] }>()
const props = withDefaults(defineProps<{ active?: boolean; paused?: boolean }>(), { active: true })
const { t } = useI18n()
const auth = useAuthStore()
const timezone = browserTimezone()
const automatic = ref(true)
const loading = ref(false)
const failedPage = ref<number | null>(null)
const defaults = () => ({ search: '', source: '', method: '', days: 0 })
const draft = ref(defaults())
const applied = shallowRef(defaults())
const result = shallowRef<UserRechargePage | null>(null)
let windowRange: { from: string; until: string } | undefined
let controller: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined

function visible() { return props.active && !props.paused && document.visibilityState === 'visible' }
function livePage() { return automatic.value && (result.value?.page ?? 1) === 1 && (failedPage.value ?? 1) === 1 }
function cancel() {
  controller?.abort()
  clearTimeout(timer)
  loading.value = false
}
function schedule() {
  clearTimeout(timer)
  if (visible() && livePage() && !loading.value) timer = setTimeout(refresh, 5000)
}
function currentRange() {
  const now = Date.now()
  return {
    until: new Date(now).toISOString(),
    from: applied.value.days ? new Date(now - applied.value.days * 86_400_000).toISOString() : '1970-01-01T00:00:00Z',
  }
}
async function load(page: number) {
  if (!visible()) return
  cancel()
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  // History follows the last successful first page, even after a failed poll.
  const range = page === 1 || !windowRange ? currentRange() : windowRange
  const { search, source, method } = applied.value
  try {
    const next = await listUserRecharges({ ...range, search, source, method, page, page_size: 20 }, signal)
    if (signal.aborted) return
    windowRange = range
    result.value = next
    failedPage.value = null
  } catch {
    if (!signal.aborted) failedPage.value = page
  } finally {
    if (!signal.aborted) {
      loading.value = false
      schedule()
    }
  }
}
function apply() {
  const next = { ...draft.value, search: draft.value.search.trim() }
  if (loading.value && next.search === applied.value.search && next.source === applied.value.source &&
    next.method === applied.value.method && next.days === applied.value.days && !result.value) return
  applied.value = next
  result.value = null
  failedPage.value = null
  void load(1)
}
function reset() { draft.value = defaults(); apply() }
function refresh() { return load(failedPage.value ?? result.value?.page ?? 1) }
function visibility() {
  if (!visible()) cancel()
  else if (!loading.value && (!result.value || livePage())) void refresh()
}
watch(() => props.active, active => { if (active) void refresh(); else cancel() })
watch(() => props.paused, paused => {
  if (paused) cancel()
  else schedule()
})
watch(automatic, schedule)
onMounted(() => {
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('focus', visibility)
  void refresh()
})
onBeforeUnmount(() => {
  cancel()
  document.removeEventListener('visibilitychange', visibility)
  window.removeEventListener('focus', visibility)
})
defineExpose({ refresh })
</script>
