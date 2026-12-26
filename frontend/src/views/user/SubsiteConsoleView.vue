<template>
  <AppLayout :title="t('companySites.title')">
    <template #actions>
      <RefreshButton :spinning="busy" :disabled="busy || opening?.submitting" @click="load" />
    </template>

    <nav class="mb-4 flex flex-wrap gap-2" aria-label="Subsite navigation">
      <RouterLink to="/my-sites" class="btn btn-secondary">{{ t('companySites.title') }}</RouterLink>
      <RouterLink to="/my-sites/pricing" class="btn btn-secondary">{{ t('companySites.groups') }}</RouterLink>
      <RouterLink to="/my-sites/customers" class="btn btn-secondary">{{ t('companySites.customers') }}</RouterLink>
    </nav>
    <div class="open-page">
      <p v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-5 py-3.5">
        {{ error }}<button v-if="!loaded" type="button" class="btn btn-secondary" :disabled="busy" @click="load">{{ t('common.retry') }}</button>
      </p>
      <LoadingRegion v-if="!loaded && busy"><div class="skeleton h-72 !rounded-[36px]"></div></LoadingRegion>

      <template v-else-if="!site && config">
        <SubsiteOpeningForm v-if="config.enabled" ref="opening" :config="config" :busy="busy" @opened="opened" />
        <div v-else class="card"><EmptyState icon="home" shape="arch" tone="orange" :title="t('common.disabled')" /></div>
      </template>

      <template v-else-if="site">
        <div class="flex flex-wrap items-center gap-4">
          <BrandShape :shape="mark.shape" :tone="mark.tone" :size="64" class="font-heading text-2xl font-semibold" aria-hidden="true">{{ [...savedName][0] }}</BrandShape>
          <div class="min-w-0">
            <AppHeading as="h2" variant="section" class="truncate">{{ savedName }}</AppHeading>
            <SubsiteStatus class="mt-1" :site="site" />
          </div>
        </div>
        <ConsoleTabs id="subsite-console" v-model="tab" :label="t('companySites.title')" :items="tabs" />

        <form v-if="tab === 'brand'" class="card card-body grid gap-5 sm:grid-cols-2" @submit.prevent="saveBrand">
          <label><span class="input-label">{{ t('companySites.name') }}</span><input v-model="site.site_name" required maxlength="100" class="input" /></label>
          <label><span class="input-label">{{ t('companySites.subtitle') }}</span><input v-model="site.site_subtitle" maxlength="200" class="input" /></label>
          <SubsiteLogoField v-model="site.logo_url" :label="t('companySites.logo')" />
          <label><span class="input-label">{{ t('companySites.contact') }}</span><input v-model="site.contact_url" type="url" class="input" placeholder="https://" /></label>
          <label class="sm:col-span-2"><span class="input-label">{{ t('companySites.footer') }}</span><input v-model="site.footer_text" maxlength="500" class="input" /></label>
          <button class="btn btn-primary justify-self-end max-sm:w-full sm:col-span-2" :disabled="busy">{{ t('common.save') }}</button>
        </form>

        <template v-else-if="tab === 'domains'">
          <form class="flex flex-wrap gap-3" @submit.prevent="addDomain">
            <input v-model="domain" required class="input min-w-0 flex-1 basis-60 sm:max-w-md" placeholder="ai.example.com" :aria-label="t('companySites.domain')" />
            <button class="btn btn-primary max-sm:w-full" :disabled="busy">{{ t('companySites.addDomain') }}</button>
          </form>
          <ul v-if="domains.length" class="segmented">
            <li v-for="item in domains" :key="item.id" class="px-5 py-4">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="min-w-0">
                  <p class="break-all font-semibold">{{ item.domain }}</p>
                  <p v-if="item.kind === 'platform' || item.kind === 'custom'" class="text-sm text-ink-muted">
                    {{ t(item.kind === 'platform' ? 'companySites.opening.domainPlatform' : 'companySites.opening.domainCustom') }}
                  </p>
                </div>
                <span class="flex items-center gap-3">
                  <StatusBadge :status="item.status" :tone="domainTone[item.status]" :label="domainStatus(item.status)" />
                  <button v-if="item.status === 'pending' || item.status === 'revoked'" type="button" class="btn btn-secondary btn-sm" :disabled="busy || item.status === 'revoked'" @click="verify(item.id)">{{ t('companySites.verify') }}</button>
                </span>
              </div>
              <div v-if="item.status === 'pending' && item.verification_token" class="mt-3 grid gap-2">
                <p class="text-ink-muted">{{ t('companySites.dnsHint') }}</p>
                <dl class="grid gap-x-4 gap-y-2 rounded-[18px] bg-surface-3 px-5 py-4 sm:grid-cols-[auto_minmax(0,1fr)]">
                  <template v-for="record in txtRecord(item)" :key="record.label">
                    <dt class="text-ink-muted">{{ record.label }}</dt>
                    <dd class="flex min-w-0 items-center gap-2"><code class="min-w-0 break-all">{{ record.value }}</code><button v-if="record.copy" type="button" class="btn btn-ghost btn-sm shrink-0" :aria-label="`${t('common.copy')} ${record.label}`" @click="copyToClipboard(record.value)"><Icon name="copy" size="sm" /></button></dd>
                  </template>
                </dl>
              </div>
              <p v-else-if="item.kind !== 'platform' && (item.status === 'verified' || item.status === 'active')" class="mt-1 text-sm text-ink-muted">{{ t('companySites.tlsHint') }}</p>
            </li>
          </ul>
          <div v-else class="card"><EmptyState icon="globe" shape="cookie9" tone="blue" :title="t('companySites.noDomains')" /></div>
        </template>

        <template v-else-if="tab === 'groups'">
          <div v-if="groups.length" class="segmented">
            <form v-for="group in groups" :key="group.group_id" class="grid items-end gap-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_90px_140px_auto]" @submit.prevent="saveGroup(group)">
              <label class="sm:max-lg:col-span-2"><span class="input-label">{{ group.group_name }}</span><input v-model="group.display_name" class="input" :placeholder="group.group_name" /></label>
              <div><span class="input-label">{{ t('companySites.purchase') }}</span><p class="flex min-h-12 items-center font-semibold tabular-nums">{{ multiplier(group.purchase_multiplier) }}×</p></div>
              <label><span class="input-label">{{ t('companySites.sale') }}</span><input v-model.number="group.sell_multiplier" type="number" :min="group.purchase_multiplier" max="100" step="0.000001" class="input" /></label>
              <div class="flex min-h-12 items-center justify-between gap-4 sm:max-lg:col-span-2">
                <Toggle v-model="group.enabled" :aria-label="`${t('companySites.enabled')} ${group.group_name}`" />
                <button class="btn btn-secondary btn-sm" :disabled="busy">{{ t('common.save') }}</button>
              </div>
            </form>
          </div>
          <div v-else class="card"><EmptyState icon="grid" shape="cookie4" tone="orange" :title="t('companySites.noGroups')" /></div>
        </template>

        <DataTable v-else-if="tab === 'customers'" :columns="customerColumns" :data="customers" row-key="id">
          <template #cell-username="{ row }"><span class="font-semibold">{{ row.username || row.email }}</span><span v-if="row.username" class="block break-all text-sm text-ink-muted">{{ row.email }}</span></template>
          <template #cell-balance="{ row }"><span class="tabular-nums">{{ formatTeamUsd(row.balance) }}</span></template>
          <template #cell-status="{ row }"><span class="badge" :class="row.status === 'active' ? 'badge-success' : 'badge-gray'">{{ row.status === 'active' ? t('common.active') : t('common.disabled') }}</span></template>
          <template #empty><EmptyState icon="users" shape="clover8" tone="violet" :title="t('companySites.noCustomers')" /></template>
        </DataTable>

        <template v-else>
          <div class="grid gap-3.5 sm:grid-cols-3">
            <div class="card card-body card-tone-primary"><p>{{ t('companySites.commission') }}</p><p class="ritel-number-display mt-2 text-4xl">{{ formatTeamUsd(ledger?.totals.commission) }}</p></div>
            <div class="card card-body"><p class="text-ink-muted">{{ t('companySites.pending') }}</p><p class="ritel-number-display mt-2 text-4xl">{{ formatTeamUsd(ledger?.totals.pending) }}</p></div>
            <div class="card card-body"><p class="text-ink-muted">{{ t('companySites.settled') }}</p><p class="ritel-number-display mt-2 text-4xl">{{ formatTeamUsd(ledger?.totals.settled) }}</p></div>
          </div>
          <DataTable :columns="ledgerColumns" :data="ledger?.entries ?? []" row-key="id">
            <template #cell-user_id="{ row }">{{ customerName(row.user_id) }}</template>
            <template #cell-actual_cost="{ row }"><span class="tabular-nums">{{ formatTeamUsd(row.actual_cost) }}</span></template>
            <template #cell-purchase_amount="{ row }"><span class="tabular-nums">{{ formatTeamUsd(row.purchase_amount) }}</span></template>
            <template #cell-commission_amount="{ row }"><span class="font-semibold tabular-nums">{{ formatTeamUsd(row.commission_amount) }}</span></template>
            <template #cell-settlement_status="{ row }"><span class="badge" :class="row.settlement_status === 'settled' ? 'badge-success' : 'badge-gray'">{{ row.settlement_status === 'settled' ? t('companySites.settled') : t('companySites.pending') }}</span></template>
            <template #cell-created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
            <template #empty><EmptyState icon="dollar" shape="sunny" tone="gold" :title="t('companySites.noLedger')" /></template>
          </DataTable>
        </template>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConsoleTabs from '@/components/common/ConsoleTabs.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import Toggle from '@/components/common/Toggle.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import SubsiteLogoField from '@/features/subsites/SubsiteLogoField.vue'
import SubsiteOpeningForm from '@/features/subsites/SubsiteOpeningForm.vue'
import SubsiteStatus from '@/features/subsites/SubsiteStatus.vue'
import Icon from '@/components/icons/Icon.vue'
import { markFor } from '@/brand/shapes'
import { useClipboard } from '@/composables/useClipboard'
import {
  subsitesAPI, type Subsite, type SubsiteDomain, type SubsiteGroup, type SubsiteCustomer,
  type SubsiteLedger, type SubsiteOpeningConfig, type SubsiteOpeningResult,
} from '@/api/subsites'
import { extractTeamErrorMessage, formatTeamUsd } from '@/utils/teamFormat'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { useAppStore } from '@/stores'

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const site = ref<Subsite | null>(null)
const savedName = ref('')
const tab = ref('brand')
const config = ref<SubsiteOpeningConfig | null>(null)
const loaded = computed(() => Boolean(site.value || config.value))
const opening = ref<InstanceType<typeof SubsiteOpeningForm> | null>(null)
const domain = ref('')
const busy = ref(false)
const error = ref('')
const domains = ref<SubsiteDomain[]>([])
const groups = ref<SubsiteGroup[]>([])
const customers = ref<SubsiteCustomer[]>([])
const ledger = ref<SubsiteLedger | null>(null)

const mark = computed(() => markFor(savedName.value))
const tabs = computed(() => ['brand', 'domains', 'groups', 'customers', 'ledger'].map(key => ({ key, label: t(`companySites.${key}`) })))
const domainTone: Record<string, BadgeTone> = { active: 'success', verified: 'info', pending: 'warning', revoked: 'neutral' }
const domainStatus = (status: string) => ['pending', 'verified', 'active', 'revoked'].includes(status) ? t(`companySites.domainStatus.${status}`) : status
const txtRecord = (item: SubsiteDomain) => [
  { label: t('companySites.recordType'), value: 'TXT', copy: false },
  { label: t('companySites.recordName'), value: `_sub2api-verification.${item.domain}`, copy: true },
  { label: t('companySites.recordValue'), value: item.verification_token ?? '', copy: true },
]
const multiplier = (value: number) => Number(value.toFixed(6))
const customerName = (id: number) => { const user = customers.value.find(item => item.id === id); return user?.username || user?.email || `#${id}` }
const customerColumns = computed(() => [
  { key: 'username', label: t('companySites.customer'), primary: true },
  { key: 'balance', label: t('companySites.balance'), primary: true },
  { key: 'status', label: t('common.status'), primary: true },
])
const ledgerColumns = computed(() => [
  { key: 'user_id', label: t('companySites.customer'), primary: true },
  { key: 'actual_cost', label: t('companySites.spend'), primary: true },
  { key: 'purchase_amount', label: t('companySites.purchase'), primary: true },
  { key: 'commission_amount', label: t('companySites.margin'), primary: true },
  { key: 'settlement_status', label: t('common.status'), primary: true },
  { key: 'created_at', label: t('companySites.time'), primary: true },
])

async function action(fn: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() } catch (cause) { error.value = extractTeamErrorMessage(cause, t('common.error')) } finally { busy.value = false }
}
// The list omits verification tokens. Only carry them forward for the same pending domain.
function updateDomains(rows: SubsiteDomain[]) {
  const pending = new Map(domains.value.map(item => [item.id, item]))
  domains.value = rows.map(item => {
    const previous = pending.get(item.id)
    if (item.status !== 'pending' || item.verification_token || previous?.domain !== item.domain) return item
    return { ...item, verification_token: previous.verification_token }
  })
}
async function loadSite(next: Subsite, initialDomains?: SubsiteDomain[]) {
  const id = next.id
  const [domainList, groupList, customerList, earnings] = await Promise.all([
    initialDomains ?? subsitesAPI.domains(id), subsitesAPI.groups(id), subsitesAPI.customers(id), subsitesAPI.ledger(id),
  ])
  if (site.value?.id !== id) domains.value = []
  updateDomains(domainList)
  groups.value = groupList
  customers.value = customerList
  ledger.value = earnings
  site.value = next
  savedName.value = next.site_name
}
const load = () => action(async () => {
  const [next] = await subsitesAPI.list()
  if (next) {
    await loadSite(next)
  } else {
    const [policy, settings] = await Promise.all([subsitesAPI.openingConfig(), appStore.fetchPublicSettings()])
    if (!Number.isFinite(policy?.opening_fee) || (!settings && !appStore.cachedPublicSettings)) {
      throw new Error(t('common.unknownError'))
    }
    config.value = policy
    site.value = null
    domains.value = []
    groups.value = []
    customers.value = []
    ledger.value = null
  }
})
const opened = (result: SubsiteOpeningResult) => action(async () => {
  // Opening has committed. Even if a follow-up read fails, keep the site and its TXT receipt.
  site.value = result.site
  savedName.value = result.site.site_name
  domains.value = result.domain ? [result.domain] : []
  tab.value = result.domain?.verification_token ? 'domains' : 'brand'
  await loadSite(result.site, domains.value)
})
const saveBrand = () => action(async () => {
  if (!site.value) return
  const { site_name, site_subtitle, logo_url, contact_url, footer_text } = site.value
  await subsitesAPI.brand(site.value.id, { site_name, site_subtitle, logo_url, contact_url, footer_text })
  savedName.value = site.value.site_name
  appStore.showSuccess(t('common.saved'))
})
const addDomain = () => action(async () => {
  if (!site.value) return
  const added = await subsitesAPI.addDomain(site.value.id, domain.value)
  domains.value.push(added)
  domain.value = ''
  updateDomains(await subsitesAPI.domains(site.value.id))
})
const verify = (id: number) => action(async () => {
  if (!site.value) return
  await subsitesAPI.verify(site.value.id, id)
  updateDomains(await subsitesAPI.domains(site.value.id))
})
const saveGroup = (group: SubsiteGroup) => action(async () => {
  if (!site.value) return
  await subsitesAPI.saveGroup(site.value.id, group)
  appStore.showSuccess(t('common.saved'))
})
onMounted(load)
</script>
