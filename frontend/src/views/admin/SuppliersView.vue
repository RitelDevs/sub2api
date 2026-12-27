<template>
  <AppLayout>
    <template #actions>
      <button v-if="tab === 'suppliers'" type="button" class="btn btn-primary" :disabled="busy" :aria-expanded="creating" @click="toggleCreate">
        {{ t(creating ? 'common.cancel' : 'supplierPortal.create') }}
      </button>
    </template>
    <TablePageLayout>
      <template #filters>
        <FilterBar>
          <ConsoleTabs id="suppliers" v-model="tab" :items="tabs" :label="t('supplierPortal.adminTitle')" />
          <template #tools><RefreshButton :spinning="loading" :disabled="busy" @click="load()" /></template>
        </FilterBar>
      </template>
      <template #table>
        <div :id="`suppliers-panel-${tab}`" role="tabpanel" :aria-labelledby="`suppliers-tab-${tab}`" class="space-y-4">
          <div v-if="error" class="open-section flex flex-wrap items-center justify-between gap-3" role="alert">
            {{ t('supplierPortal.error') }}
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="load()">{{ t('common.retry') }}</button>
          </div>
          <p v-if="writeFailed" class="text-error" role="alert">{{ t('common.error') }} · {{ t('common.tryAgain') }}</p>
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
          <DataTable v-if="data || !error" :key="tab" :columns="columns" :data="data ?? []" :loading="loading">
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
                  :placeholder="String(row.declared_rate)" :aria-label="`${t('supplierPortal.rate')} · ${row.name}`" />
                <button class="btn btn-tonal btn-sm" :disabled="busy">{{ t('supplierPortal.approve') }}</button>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="review(row, 'reject')">{{ t('supplierPortal.reject') }}</button>
              </form>
            </template>
            <template #empty><EmptyState :title="t('common.noData')" /></template>
          </DataTable>
        </div>
      </template>
    </TablePageLayout>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@/api/client'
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
const endpoints = { suppliers: '/admin/suppliers', review: '/admin/supplier-accounts/pending', groups: '/admin/supplier-groups' }
const tab = ref<keyof typeof endpoints>('suppliers')
const tabs = computed(() => [
  { key: 'suppliers', label: t('supplierPortal.suppliers') },
  { key: 'review', label: t('supplierPortal.review') },
  { key: 'groups', label: t('supplierPortal.groups') },
])
const groupPolicies = [
  { key: 'supply_distillation', label: 'supplierPortal.distillationGroup' },
  { key: 'supply_coding_annotation', label: 'supplierPortal.codingGroup' },
] as const
type Policy = typeof groupPolicies[number]['key']
type Group = { id: number } & Record<Policy, boolean>
const columns = computed(() => {
  const name = { key: 'name', label: t('common.name') }
  const platform = { key: 'platform', label: t('supplierPortal.platform') }
  const actions = { key: 'actions', label: t('common.actions') }
  if (tab.value === 'groups') return [name, platform, { key: 'groups', label: t('supplierPortal.groups') }]
  if (tab.value === 'review') return [
    { key: 'supplier_name', label: t('supplierPortal.suppliers') }, { key: 'name', label: t('supplierPortal.name') }, platform,
    { key: 'declared_rate', label: t('supplierPortal.declaredRate') }, { ...actions, label: t('supplierPortal.rate'), width: 330 },
  ]
  return [name, { key: 'contact_name', label: t('supplierPortal.contact') }, { key: 'settlement_note', label: t('supplierPortal.note') },
    { key: 'status', label: t('common.status') }, actions]
})
const { data, loading, error, load } = useDashboardRequest(async signal => {
  const response = await api.get<{ items: { id: number }[] }>(endpoints[tab.value], { signal })
  return response.data.items
})
const saving = ref(false)
const busy = computed(() => loading.value || saving.value)
const writeFailed = ref(false)
const rates = ref<Record<number, number | ''>>({})
watch(tab, () => {
  rates.value = {}
  writeFailed.value = false
  void load(true)
}, { immediate: true })

async function save(write: () => Promise<unknown>) {
  if (busy.value) return
  const section = tab.value
  saving.value = true
  writeFailed.value = false
  try {
    await write()
    if (section === tab.value) await load()
  } catch {
    if (section === tab.value) writeFailed.value = true
  } finally { saving.value = false }
}

const creating = ref(false)
const createdId = ref<number>()
const blank = { name: '', contact_name: '', settlement_note: '', email: '', password: '' }
const form = reactive({ ...blank })
function toggleCreate() {
  creating.value = !creating.value
  writeFailed.value = false
  if (creating.value) return
  if (createdId.value) void load()
  createdId.value = undefined
  Object.assign(form, blank)
}
function create() {
  void save(async () => {
    // The two writes are independent. Resume at the login if the second step failed.
    if (!createdId.value) {
      const { name, contact_name, settlement_note } = form
      const response = await api.post<{ id: number }>(endpoints.suppliers, { name, contact_name, settlement_note })
      createdId.value = response.data.id
    }
    await api.post(`/admin/suppliers/${createdId.value}/login`, { email: form.email, password: form.password })
    createdId.value = undefined
    toggleCreate()
  })
}
function toggleStatus(row: { id: number; status: string }) {
  void save(() => api.put(`/admin/suppliers/${row.id}`, { status: row.status === 'active' ? 'disabled' : 'active' }))
}
function setGroup(group: Group, key: Policy, event: Event) {
  const input = event.target as HTMLInputElement
  const { supply_distillation, supply_coding_annotation } = group
  const payload = { supply_distillation, supply_coding_annotation, [key]: input.checked }
  input.checked = group[key]
  void save(() => api.put(`/admin/supplier-groups/${group.id}`, payload))
}
function review(row: { id: number; declared_rate: number }, action: 'approve' | 'reject') {
  const rate = rates.value[row.id]
  const payload = action === 'reject' ? { action, note: t('supplierPortal.reject') }
    : { action, rate: rate === '' || rate == null ? row.declared_rate : rate }
  void save(() => api.post(`/admin/supplier-accounts/${row.id}/review`, payload))
}
</script>
