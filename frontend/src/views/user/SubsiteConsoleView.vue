<template>
  <AppLayout :title="t('companySites.title')">
    <template #actions>
      <RefreshButton :spinning="busy" :disabled="busy" @click="load" />
    </template>

    <div class="open-page">
      <p v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-5 py-3.5">
        {{ error }}<button v-if="!loaded" type="button" class="btn btn-secondary" :disabled="busy" @click="load">{{ t('common.retry') }}</button>
      </p>
      <LoadingRegion v-if="!loaded && busy"><div class="skeleton h-72 !rounded-[36px]"></div></LoadingRegion>

      <form v-else-if="loaded && !site" class="card card-body grid max-w-xl gap-6" @submit.prevent="create">
        <BrandShape shape="arch" tone="orange" :size="88"><Icon name="home" size="xl" aria-hidden="true" /></BrandShape>
        <label><span class="input-label">{{ t('companySites.name') }}</span><input v-model="name" required maxlength="100" class="input" /></label>
        <button class="btn btn-primary justify-self-start max-sm:w-full" :disabled="busy">{{ t('companySites.apply') }}</button>
      </form>

      <template v-else-if="site">
        <div class="flex flex-wrap items-center gap-4">
          <BrandShape :shape="mark.shape" :tone="mark.tone" :size="64" class="font-heading text-2xl font-semibold" aria-hidden="true">{{ [...savedName][0] }}</BrandShape>
          <div class="min-w-0">
            <AppHeading as="h2" variant="section" class="truncate">{{ savedName }}</AppHeading>
            <span class="badge mt-1" :class="siteBadge[site.status] ?? 'badge-gray'">{{ t(`companySites.status.${site.status}`) }}</span>
          </div>
        </div>
        <ConsoleTabs id="subsite-console" v-model="tab" :label="t('companySites.title')" :items="tabs" />

        <form v-if="tab === 'brand'" class="card card-body grid gap-5 sm:grid-cols-2" @submit.prevent="saveBrand">
          <label><span class="input-label">{{ t('companySites.name') }}</span><input v-model="site.site_name" required maxlength="100" class="input" /></label>
          <label><span class="input-label">{{ t('companySites.subtitle') }}</span><input v-model="site.site_subtitle" maxlength="200" class="input" /></label>
          <label><span class="input-label">{{ t('companySites.logo') }}</span><input v-model="site.logo_url" type="url" class="input" placeholder="https://" /></label>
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
                <span class="min-w-0 break-all font-semibold">{{ item.domain }}</span>
                <span class="flex items-center gap-3">
                  <span class="badge" :class="domainBadge[item.status] ?? 'badge-gray'">{{ domainStatus(item.status) }}</span>
                  <button v-if="item.status === 'pending' || item.status === 'revoked'" type="button" class="btn btn-secondary btn-sm" :disabled="busy || item.status === 'revoked'" @click="verify(item.id)">{{ t('companySites.verify') }}</button>
                </span>
              </div>
              <div v-if="item.status === 'pending' && tokenOf(item)" class="mt-3 grid gap-2">
                <p class="text-ink-muted">{{ t('companySites.dnsHint') }}</p>
                <dl class="grid gap-x-4 gap-y-2 rounded-[18px] bg-surface-3 px-5 py-4 sm:grid-cols-[auto_minmax(0,1fr)]">
                  <template v-for="record in txtRecord(item)" :key="record.label">
                    <dt class="text-ink-muted">{{ record.label }}</dt>
                    <dd class="flex min-w-0 items-center gap-2"><code class="min-w-0 break-all">{{ record.value }}</code><button v-if="record.copy" type="button" class="btn btn-ghost btn-sm shrink-0" :aria-label="`${t('common.copy')} ${record.label}`" @click="copyToClipboard(record.value)"><Icon name="copy" size="sm" /></button></dd>
                  </template>
                </dl>
              </div>
              <p v-else-if="item.status === 'verified' || item.status === 'active'" class="mt-1 text-sm text-ink-muted">{{ t('companySites.tlsHint') }}</p>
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
            <template #cell-created_at="{ row }">{{ formatDateTimeToMinute(row.created_at) }}</template>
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
import Icon from '@/components/icons/Icon.vue'
import { markFor } from '@/brand/shapes'
import { useClipboard } from '@/composables/useClipboard'
import { subsitesAPI, type Subsite, type SubsiteDomain, type SubsiteGroup, type SubsiteCustomer, type SubsiteLedger } from '@/api/subsites'
import { extractTeamErrorMessage, formatTeamUsd } from '@/utils/teamFormat'
import { formatDateTimeToMinute } from '@/utils/format'
import { useAppStore } from '@/stores'

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const site = ref<Subsite | null>(null)
const savedName = ref('')
const loaded = ref(false)
const tab = ref('brand')
const name = ref('')
const domain = ref('')
const busy = ref(false)
const error = ref('')
const domains = ref<SubsiteDomain[]>([])
const groups = ref<SubsiteGroup[]>([])
const customers = ref<SubsiteCustomer[]>([])
const ledger = ref<SubsiteLedger | null>(null)
const receipt = ref<SubsiteDomain | null>(null)

const mark = computed(() => markFor(savedName.value))
const tabs = computed(() => ['brand', 'domains', 'groups', 'customers', 'ledger'].map(key => ({ key, label: t(`companySites.${key}`) })))
const siteBadge: Record<string, string> = { active: 'badge-success', pending: 'badge-warning', suspended: 'badge-danger' }
const domainBadge: Record<string, string> = { active: 'badge-success', verified: 'badge-info', pending: 'badge-warning' }
const domainStatus = (status: string) => ['pending', 'verified', 'active', 'revoked'].includes(status) ? t(`companySites.domainStatus.${status}`) : status
const tokenOf = (item: SubsiteDomain) => item.verification_token || (receipt.value?.domain === item.domain ? receipt.value.verification_token : '')
const txtRecord = (item: SubsiteDomain) => [
  { label: t('companySites.recordType'), value: 'TXT', copy: false },
  { label: t('companySites.recordName'), value: `_sub2api-verification.${item.domain}`, copy: true },
  { label: t('companySites.recordValue'), value: tokenOf(item) ?? '', copy: true },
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
async function refresh() {
  const rows = await subsitesAPI.list()
  const next = rows[0] ?? null
  if (next) {
    const id = next.id
    const results = await Promise.all([subsitesAPI.domains(id), subsitesAPI.groups(id), subsitesAPI.customers(id), subsitesAPI.ledger(id)])
    if (site.value?.id !== id) receipt.value = null
    ;[domains.value, groups.value, customers.value, ledger.value] = results
  }
  site.value = next
  savedName.value = next?.site_name ?? ''
  loaded.value = true
}
const load = () => action(refresh)
const create = () => action(async () => { await subsitesAPI.create(name.value); await refresh() })
const saveBrand = () => action(async () => {
  if (!site.value) return
  await subsitesAPI.brand(site.value.id, site.value)
  savedName.value = site.value.site_name
  appStore.showSuccess(t('common.saved'))
})
const addDomain = () => action(async () => {
  if (!site.value) return
  receipt.value = await subsitesAPI.addDomain(site.value.id, domain.value)
  domains.value = await subsitesAPI.domains(site.value.id)
  domain.value = ''
})
const verify = (id: number) => action(async () => {
  if (!site.value) return
  await subsitesAPI.verify(site.value.id, id)
  domains.value = await subsitesAPI.domains(site.value.id)
})
const saveGroup = (group: SubsiteGroup) => action(async () => {
  if (!site.value) return
  await subsitesAPI.saveGroup(site.value.id, group)
  appStore.showSuccess(t('common.saved'))
})
onMounted(load)
</script>
