<template>
  <AppLayout>
    <template #actions>
      <button v-if="owner && tab === 'suppliers'" type="button" class="btn btn-primary" :disabled="busy" :aria-expanded="creating" @click="toggleCreate">
        {{ t(creating ? 'common.cancel' : 'supplierPortal.create') }}
      </button>
    </template>
    <div v-if="denied || (owner && interrupted)" class="open-section mb-4 flex flex-wrap items-center justify-between gap-3" role="alert">
      {{ t(denied ? 'supplierPortal.checkFailed' : 'supplierPortal.checkInterrupted') }}
      <button type="button" class="btn btn-secondary" :disabled="checking" @click="retry">{{ t('common.retry') }}</button>
    </div>
    <p v-else-if="!owner" role="alert">{{ t('supplierPortal.adminOnly') }}</p>
    <TablePageLayout v-if="owner" :key="generation" :inert="frozen" :aria-busy="checking">
      <template #filters>
        <FilterBar>
          <ConsoleTabs id="suppliers" :model-value="tab" @update:model-value="selectTab" :items="tabs" :label="t('supplierPortal.adminTitle')" />
          <template v-if="tab !== 'settings'" #tools>
            <RefreshButton :spinning="loading" :disabled="busy" :label="t('supplierPortal.refresh')" @click="load()" />
          </template>
        </FilterBar>
      </template>
      <template #table>
        <div :id="`suppliers-panel-${tab}`" role="tabpanel" :aria-labelledby="`suppliers-tab-${tab}`" class="space-y-4">
          <div v-if="error" class="open-section flex flex-wrap items-center justify-between gap-3" role="alert">
            {{ t('supplierPortal.error') }}
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="load()">{{ t('common.retry') }}</button>
          </div>
          <p v-if="failure" class="text-error" role="alert">{{ t(failure) }}</p>
          <div v-if="tab === 'suppliers' && !interrupted && ops.error.value" class="open-section flex flex-wrap items-center justify-between gap-3" role="alert">
            {{ t('supplierPortal.opsFailed') }}
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="ops.load(true)">{{ t('common.retry') }}</button>
          </div>
          <form v-if="tab === 'suppliers' && creating" class="card card-body grid gap-4 sm:grid-cols-2" @submit.prevent="create">
            <label><span class="input-label">{{ t('common.name') }}</span><input v-model.trim="form.name" class="input" required maxlength="255" :disabled="busy || !!createdId" /></label>
            <label><span class="input-label">{{ t('supplierPortal.contact') }}</span><input v-model.trim="form.contact_name" class="input" maxlength="255" :disabled="busy || !!createdId" /></label>
            <label class="sm:col-span-2"><span class="input-label">{{ t('supplierPortal.note') }}</span><textarea v-model="form.settlement_note" class="input" :disabled="busy || !!createdId" /></label>
            <label><span class="input-label">{{ t('supplierPortal.email') }}</span><input v-model.trim="form.email" type="email" autocomplete="off" required class="input" :disabled="busy" /></label>
            <label><span class="input-label">{{ t('supplierPortal.password') }}</span><input v-model="form.password" type="password" autocomplete="new-password" minlength="8" maxlength="72" required class="input" :disabled="busy" /></label>
            <button type="submit" class="btn btn-primary justify-self-start sm:col-span-2" :disabled="busy || !form.name">
              {{ t(createdId ? 'supplierPortal.createLogin' : 'supplierPortal.create') }}
            </button>
          </form>
          <template v-if="tab === 'settings' && enabled">
            <SupplierInvite v-if="!frozen && !missing.has('invite')" @unavailable="unavailable('invite')" :busy="busy" :read="read" :mutate="mutate" :confirm="confirmation.request" />
            <SupplierSettings ref="settings" @unavailable="unavailable('settings')" :busy="busy" :read="read" :mutate="mutate" :confirm="confirmation.request" />
          </template>
          <template v-else-if="tab === 'board' && enabled">
            <SupplierBoard v-if="board.data.value" :board="board.data.value" />
            <LoadingRegion v-else-if="loading"><div class="skeleton h-44" /></LoadingRegion>
          </template>
          <DataTable v-else-if="list.data.value || !error" :key="tab" :columns="columns" :data="list.data.value ?? []" :loading="loading">
            <template #cell-source="{ row }">
              {{ ['invite', 'admin', 'grant'].includes(row.source) ? t(`supplierPortal.sources.${row.source}`) : '—' }}
            </template>
            <template #cell-default_settlement_rate="{ row }">
              <span class="tabular-nums">{{ row.default_settlement_rate ?? '—' }}</span>
              <p v-if="row.default_settlement_rate != null" class="cell-note">{{ t('supplierPortal.autoApproval') }}</p>
            </template>
            <template #cell-status="{ row }"><StatusBadge :status="row.status" :label="t(row.status === 'active' ? 'common.active' : 'common.disabled')" /></template>
            <template #cell-groups="{ row }">
              <div class="choice-list">
                <label v-for="policy in groupPolicies" :key="policy.key">
                  <input type="checkbox" :checked="row[policy.key]" :disabled="busy" @change="setGroup(row, policy.key, $event)" />{{ t(policy.label) }}
                </label>
              </div>
            </template>
            <template #cell-actions="{ row }">
              <button v-if="tab === 'suppliers'" type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="toggleStatus(row)">
                {{ t(row.status === 'active' ? 'supplierPortal.disable' : 'supplierPortal.enable') }}
              </button>
              <form v-else class="flex flex-wrap items-center gap-2" @submit.prevent="review(row, 'approve')">
                <input v-model.number="rates[row.id]" type="number" min="0" step="any" class="input w-28" :disabled="busy"
                  :placeholder="String(row.declared_rate ?? '')" :aria-label="`${t('supplierPortal.rate')} · ${row.name}`" />
                <button class="btn btn-tonal btn-sm" :disabled="busy">{{ t('supplierPortal.approve') }}</button>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="review(row, 'reject')">{{ t('supplierPortal.reject') }}</button>
              </form>
            </template>
            <template #empty><EmptyState :title="t('common.noData')" /></template>
          </DataTable>
        </div>
      </template>
    </TablePageLayout>
    <ConfirmationPrompt v-if="owner" :confirmation="confirmation" />
    <TotpStepUpDialog v-if="owner && stepUp.visible.value" :key="generation" :controller="stepUp" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@/api/client'
import { getSupplierBoard, getSupplierList, supplierLists, type Supplier, type SupplierGroup } from '@/api/admin/suppliers'
import { useSupplierAccess } from '@/features/admin-supplier/useSupplierAccess'
import { useSupplierMutation } from '@/features/admin-supplier/useSupplierMutation'
import { useConfirmation } from '@/composables/useConfirmation'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import SupplierBoard from '@/components/admin/supplier/SupplierBoard.vue'
import SupplierInvite from '@/components/admin/supplier/SupplierInvite.vue'
import SupplierSettings from '@/components/admin/supplier/SupplierSettings.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import ConsoleTabs from '@/components/common/ConsoleTabs.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { useDashboardRequest } from '@/composables/useDashboardRequest'

const { t } = useI18n()
const { owner, frozen, checking, denied, interrupted, retry, ops, enabled, ensureMenu, read, deny } = useSupplierAccess()
const generation = ref(0)
type Section = keyof typeof supplierLists | 'board' | 'settings'
const tab = ref<Section>('suppliers')
const settings = ref<InstanceType<typeof SupplierSettings>>()
const context = () => ({ active: !!owner.value && !frozen.value, identity: [owner.value, tab.value] })
const confirmation = useConfirmation(context)
const { mutate: run, stepUp, busy: saving, failure } = useSupplierMutation(context, generation, deny)
const mutate: typeof run = write => run(async current => {
  if (tab.value === 'settings') {
    await ops.load()
    if (!current() || ops.error.value || !enabled.value) return
  }
  return write(current)
})
watch(enabled, active => {
  if (!active && (tab.value === 'board' || tab.value === 'settings')) tab.value = 'suppliers'
}, { flush: 'sync' })
const missing = ref(new Set<Section | 'invite'>())
function unavailable(section: Section | 'invite') {
  missing.value.add(section)
  if (tab.value === section) tab.value = 'suppliers'
}
const tabs = computed(() => {
  const sections: Section[] = ['suppliers', 'review', 'groups']
  if (enabled.value) sections.push('board', 'settings')
  return sections.filter(key => !missing.value.has(key)).map(key => ({ key, label: t(`supplierPortal.${key}`) }))
})
async function selectTab(key: string) {
  const target = tabs.value.find(item => item.key === key)
  if (!target || key === tab.value || saving.value || frozen.value) return
  if (settings.value?.dirty && !await confirmation.request({
    message: t('supplierPortal.discardWarning'), confirmText: t('supplierPortal.discard'),
  })) return
  tab.value = target.key
}
const groupPolicies = [
  { key: 'supply_distillation', label: 'supplierPortal.distillationGroup' },
  { key: 'supply_coding_annotation', label: 'supplierPortal.codingGroup' },
] as const
type Policy = typeof groupPolicies[number]['key']
const columns = computed(() => {
  const name = { key: 'name', label: t('common.name') }
  const platform = { key: 'platform', label: t('supplierPortal.platform') }
  const actions = { key: 'actions', label: t('common.actions') }
  if (tab.value === 'groups') return [name, platform, { key: 'groups', label: t('supplierPortal.groups') }]
  if (tab.value === 'review') return [
    { key: 'supplier_name', label: t('supplierPortal.suppliers') }, { key: 'name', label: t('supplierPortal.name') }, platform,
    { key: 'declared_rate', label: t('supplierPortal.declaredRate') }, { ...actions, label: t('supplierPortal.rate'), width: 330 },
  ]
  return [name, { key: 'contact_name', label: t('supplierPortal.contact') }, { key: 'settlement_note', label: t('supplierPortal.note'), primary: !enabled.value },
    ...(enabled.value ? [{ key: 'source', label: t('supplierPortal.source') }, { key: 'default_settlement_rate', label: t('supplierPortal.defaultRate') }] : []),
    { key: 'status', label: t('common.status') }, actions]
})
const board = useDashboardRequest(signal => read(signal, getSupplierBoard, () => unavailable('board')))
const list = useDashboardRequest(signal => read(signal, async signal => {
  const section = tab.value
  if (section === 'board' || section === 'settings') return []
  if (section !== 'suppliers') return getSupplierList(section, signal)
  const items = await getSupplierList<Supplier>('suppliers', signal)
  if (!signal.aborted) void ensureMenu(signal)
  return items
}))
const loading = computed(() => list.loading.value || board.loading.value)
const error = computed(() => list.error.value || board.error.value)
const busy = computed(() => loading.value || saving.value || frozen.value)
const rates = ref<Record<number, number | ''>>({})
function load(refresh = true) {
  if (!owner.value || tab.value === 'settings') return
  if (tab.value === 'board') return enabled.value && board.load(true)
  if (tab.value === 'suppliers' && refresh) {
    missing.value.clear()
    void ops.load(true)
  }
  return list.load(true)
}

async function save(write: (current: () => boolean) => Promise<unknown>) {
  if (!busy.value && await mutate(write)) await load(false)
}

const creating = ref(false)
const createdId = ref<number>()
const blank = { name: '', contact_name: '', settlement_note: '', email: '', password: '' }
const form = reactive({ ...blank })
watch(owner, () => {
  generation.value++
  missing.value.clear()
  list.reset()
  board.reset()
  tab.value = 'suppliers'
  rates.value = {}
  creating.value = false
  createdId.value = undefined
  Object.assign(form, blank)
}, { flush: 'sync' })
watch([generation, tab], () => {
  list.reset()
  board.reset()
  rates.value = {}
  void load(false)
}, { immediate: true })

function toggleCreate() {
  creating.value = !creating.value
  failure.value = ''
  if (creating.value) return
  if (createdId.value) void load()
  createdId.value = undefined
  Object.assign(form, blank)
}
function create() {
  const session = generation.value
  const { name, contact_name, settlement_note, email, password } = form
  void save(async current => {
    // The two writes are independent. Resume at the login if the second step failed.
    if (!createdId.value) {
      const response = await api.post<{ id: number }>(supplierLists.suppliers, { name, contact_name, settlement_note })
      if (session !== generation.value) return
      createdId.value = response.data.id
      if (!current()) return
    }
    await api.post(`/admin/suppliers/${createdId.value}/login`, { email, password })
    if (session !== generation.value) return
    createdId.value = undefined
    toggleCreate()
    if (!current() && tab.value === 'suppliers') void load()
  })
}
function toggleStatus(row: { id: number; status: string }) {
  void save(() => api.put(`/admin/suppliers/${row.id}`, { status: row.status === 'active' ? 'disabled' : 'active' }))
}
function setGroup(group: SupplierGroup, key: Policy, event: Event) {
  const input = event.target as HTMLInputElement
  const { supply_distillation, supply_coding_annotation } = group
  const payload = { supply_distillation, supply_coding_annotation, [key]: input.checked }
  input.checked = group[key]
  void save(() => api.put(`/admin/supplier-groups/${group.id}`, payload))
}
function review(row: { id: number; declared_rate: number | null }, action: 'approve' | 'reject') {
  const rate = rates.value[row.id]
  if (action === 'approve' && (rate === '' || rate == null) && row.declared_rate == null) return
  const payload = action === 'reject' ? { action, note: t('supplierPortal.reject') }
    : { action, rate: rate === '' || rate == null ? row.declared_rate : rate }
  void save(() => api.post(`/admin/supplier-accounts/${row.id}/review`, payload))
}
</script>
