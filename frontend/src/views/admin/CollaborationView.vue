<template>
  <AppLayout :title="t('companySites.adminTitle')">
    <template #actions>
      <button v-if="loaded" type="submit" form="collaboration-settings" class="btn btn-primary" :disabled="busy">{{ t('common.save') }}</button>
    </template>
    <div class="open-page">
      <p v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] py-3 pl-5 pr-3">
        {{ error }}<button v-if="!loaded" type="button" class="btn btn-secondary btn-sm" @click="action(load)">{{ t('common.retry') }}</button>
      </p>
      <LoadingRegion v-if="!loaded && busy" class="grid gap-3.5"><div v-for="index in 2" :key="index" class="skeleton h-40 !rounded-[36px]"></div></LoadingRegion>
      <template v-if="loaded">
        <form id="collaboration-settings" class="card card-body flex flex-wrap items-center gap-x-10 gap-y-4" @submit.prevent="saveSettings">
          <div v-for="item in switches" :key="item.key" class="flex min-h-11 items-center gap-4 max-sm:w-full max-sm:justify-between">
            <span class="font-semibold">{{ item.label }}</span><Toggle v-model="settings[item.key]" :disabled="busy" :aria-label="item.label" />
          </div>
        </form>

        <AppHeading as="h2" variant="section" class="mt-4">{{ t('companySites.sites') }}</AppHeading>
        <ul v-if="sites.length" class="segmented">
          <li v-for="site in sites" :key="site.id" class="segmented-row flex-wrap justify-between">
            <div class="flex min-w-0 items-center gap-4">
              <BrandShape v-bind="markFor(site.site_name)" :size="44" class="font-heading text-lg font-semibold" aria-hidden="true">{{ [...site.site_name][0] }}</BrandShape>
              <div class="min-w-0"><p class="truncate font-semibold">{{ site.site_name }}</p><p class="text-sm text-ink-muted">{{ t('companySites.owner') }} #{{ site.owner_user_id }}</p></div>
              <span class="badge" :class="siteBadge[site.status] ?? 'badge-gray'">{{ t(`companySites.status.${site.status}`) }}</span>
            </div>
            <div class="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
              <button v-if="site.status === 'active'" type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="status(site, 'suspended')">{{ t('companySites.suspend') }}</button>
              <button v-if="site.status !== 'active' && site.status !== 'closed'" type="button" class="btn btn-tonal btn-sm" :disabled="busy" @click="status(site, 'active')">{{ t('companySites.approve') }}</button>
              <button type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="selectSite(site)">{{ t('companySites.pricing') }}</button>
            </div>
          </li>
        </ul>
        <div v-else class="card"><EmptyState icon="globe" shape="arch" tone="orange" :title="t('companySites.noSites')" /></div>
      </template>
    </div>

    <BaseDialog :show="selected !== null" :title="selected?.site_name ?? ''" width="wide" @close="closeSite">
      <div class="grid gap-6">
        <SegmentedControl v-model="panel" :options="panels" :label="selected?.site_name ?? ''" class="justify-self-start" />
        <p v-if="error" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3.5">{{ error }}</p>
        <form v-if="panel === 'pricing'" id="subsite-admin-form" class="grid gap-5 sm:grid-cols-2" @submit.prevent="saveRate">
          <label class="sm:col-span-2"><span class="input-label">{{ t('companySites.group') }}</span><Select v-model="rate.group_id" :options="groupOptions" @change="fillRate" :aria-label="t('companySites.group')" /></label>
          <label><span class="input-label">{{ t('companySites.purchaseRate') }}</span><input v-model.number="rate.purchase_multiplier" type="number" min="0" max="100" step="0.000001" required class="input" /></label>
          <label><span class="input-label">{{ t('companySites.sale') }}</span><input v-model.number="rate.sell_multiplier" type="number" :min="rate.purchase_multiplier" max="100" step="0.000001" required class="input" /></label>
          <ul v-if="prices.length" class="segmented sm:col-span-2">
            <li v-for="price in prices" :key="price.group_id" class="flex items-center justify-between gap-3 px-5 py-3"><span class="min-w-0 truncate">{{ price.group_name }}</span><span class="shrink-0 font-semibold tabular-nums">{{ price.purchase_multiplier }}× → {{ price.sell_multiplier }}×</span></li>
          </ul>
        </form>
        <form v-else id="subsite-admin-form" class="grid gap-5 sm:grid-cols-2" @submit.prevent="settle">
          <label class="sm:col-span-2"><span class="input-label">{{ t('companySites.operation') }}</span><input v-model="operation" minlength="8" maxlength="128" required class="input" /></label>
          <label><span class="input-label">{{ t('companySites.settleStart') }}</span><input v-model="start" type="datetime-local" required class="input" /></label>
          <label><span class="input-label">{{ t('companySites.settleEnd') }}</span><input v-model="end" type="datetime-local" required class="input" /></label>
          <p v-if="invalidRange" role="alert" class="input-error-text sm:col-span-2">{{ t('dates.invalidRange') }}</p>
          <p class="input-hint !mt-0 sm:col-span-2">{{ t('companySites.settleHint') }}</p>
        </form>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeSite">{{ t('common.close') }}</button>
        <button type="submit" form="subsite-admin-form" class="btn btn-primary" :disabled="busy || (panel === 'pricing' ? !rate.group_id : invalidRange)">{{ panel === 'pricing' ? t('common.save') : t('companySites.settle') }}</button>
      </template>
    </BaseDialog>
    <TotpStepUpDialog :controller="stepUp" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import { markFor } from '@/brand/shapes'
import { apiClient } from '@/api/client'
import type { Subsite, SubsiteGroup } from '@/api/subsites'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import { useAppStore } from '@/stores'
import { extractTeamErrorMessage } from '@/utils/teamFormat'

const { t } = useI18n()
const app = useAppStore()
const stepUp = useStepUp()
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
const sites = ref<Subsite[]>([])
const selected = ref<Subsite | null>(null)
const panel = ref<'pricing' | 'settle'>('pricing')
const groups = ref<{ id: number; name: string }[]>([])
const prices = ref<SubsiteGroup[]>([])
const settings = reactive({ teams_enabled: false, subsites_enabled: false })
const rate = reactive({ group_id: 0, purchase_multiplier: 1, sell_multiplier: 1, enabled: true, display_name: '' })
const operation = ref('')
const start = ref('')
const end = ref('')

const siteBadge: Record<string, string> = { active: 'badge-success', pending: 'badge-warning', suspended: 'badge-danger' }
const switches = computed(() => [
  { key: 'teams_enabled' as const, label: t('companySites.teamsEnabled') },
  { key: 'subsites_enabled' as const, label: t('companySites.subsitesEnabled') },
])
const panels = computed(() => [
  { value: 'pricing' as const, label: t('companySites.pricing') },
  { value: 'settle' as const, label: t('companySites.settle') },
])
const groupOptions = computed(() => groups.value.map(group => ({ value: group.id, label: group.name })))

async function action(fn: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() } catch (cause) { if (!isStepUpCancelled(cause)) error.value = extractTeamErrorMessage(cause, t('common.error')) } finally { busy.value = false }
}
async function load() {
  const [config, siteList, groupList] = await Promise.all([
    apiClient.get('/admin/collaboration/settings'),
    apiClient.get<Subsite[]>('/admin/subsites'),
    apiClient.get<{ items: { id: number; name: string }[] }>('/admin/groups', { params: { page_size: 100 } }),
  ])
  Object.assign(settings, config.data)
  sites.value = siteList.data
  groups.value = groupList.data.items || []
  loaded.value = true
}
const saveSettings = () => action(async () => {
  await stepUp.run(() => apiClient.put('/admin/collaboration/settings', settings))
  await app.fetchPublicSettings(true)
  app.showSuccess(t('common.saved'))
})
const status = (site: Subsite, value: string) => action(async () => {
  await stepUp.run(() => apiClient.put(`/admin/subsites/${site.id}/status`, { status: value }))
  await load()
})
const loadPrices = async (id: number) => (await apiClient.get<SubsiteGroup[]>(`/admin/subsites/${id}/groups`)).data
const selectSite = (site: Subsite) => action(async () => {
  prices.value = await loadPrices(site.id)
  Object.assign(rate, { group_id: 0, purchase_multiplier: 1, sell_multiplier: 1 })
  operation.value = ''
  start.value = ''
  end.value = ''
  panel.value = 'pricing'
  selected.value = site
})
function closeSite() { selected.value = null; error.value = '' }
function fillRate() {
  const price = prices.value.find(item => item.group_id === rate.group_id)
  rate.purchase_multiplier = price?.purchase_multiplier ?? 1
  rate.sell_multiplier = price?.sell_multiplier ?? 1
  rate.enabled = price?.enabled ?? true
  rate.display_name = price?.display_name ?? ''
}
const saveRate = () => action(async () => {
  if (!selected.value) return
  const id = selected.value.id
  await stepUp.run(() => apiClient.put(`/admin/subsites/${id}/groups`, rate))
  prices.value = await loadPrices(id)
  app.showSuccess(t('common.saved'))
})
const invalidRange = computed(() => !!start.value && !!end.value && new Date(end.value) <= new Date(start.value))
const settle = () => action(async () => {
  if (!selected.value || invalidRange.value) return
  const id = selected.value.id
  await stepUp.run(() => apiClient.post(`/admin/subsites/${id}/settle`, { operation_id: operation.value, start: new Date(start.value).toISOString(), end: new Date(end.value).toISOString() }))
  app.showSuccess(t('common.success'))
})
onMounted(() => action(load))
</script>
