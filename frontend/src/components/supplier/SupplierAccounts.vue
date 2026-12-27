<template>
  <TablePageLayout>
    <template #filters>
      <FilterBar>
        <button type="button" class="btn btn-primary" :aria-expanded="adding" :disabled="busy" @click="toggleForm">
          {{ t(adding ? 'common.cancel' : 'supplierPortal.import') }}
        </button>
        <template #tools><RefreshButton :spinning="loading" :disabled="busy" @click="load()" /></template>
      </FilterBar>
    </template>
    <template #table>
      <div class="space-y-4">
        <div v-if="error" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
          {{ t('supplierPortal.error') }}
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="load()">{{ t('common.retry') }}</button>
        </div>
        <p v-if="writeFailed" role="alert" class="text-error">{{ t('common.error') }} · {{ t('common.tryAgain') }}</p>
        <form v-if="adding" @submit.prevent="createAccount">
          <fieldset class="card card-body grid min-w-0 gap-4 sm:grid-cols-2" :disabled="busy">
            <label><span class="input-label">{{ t('supplierPortal.name') }}</span><input v-model.trim="form.name" class="input" required maxlength="100" /></label>
            <label><span class="input-label">{{ t('supplierPortal.platform') }}</span>
              <select v-model="form.platform" class="input">
                <option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option>
              </select>
            </label>
            <label><span class="input-label">{{ t('supplierPortal.key') }}</span><input v-model.trim="form.key" type="password" class="input" autocomplete="off" required /></label>
            <label><span class="input-label">{{ t('supplierPortal.base') }}</span><input v-model.trim="form.base" type="url" class="input" /></label>
            <label><span class="input-label">{{ t('supplierPortal.declaredRate') }}</span><input v-model.number="form.rate" type="number" min="0" step="any" required class="input" /></label>
            <div class="choice-list sm:col-span-2">
              <label v-for="policy in policies" :key="policy.key">
                <input type="checkbox" v-model="form[policy.key]" />
                <span>{{ t(policy.label) }}<span class="block text-sm text-ink-muted">{{ t(policy.hint) }}</span></span>
              </label>
            </div>
            <button class="btn btn-primary justify-self-start" :disabled="!form.key || !form.name">{{ t('supplierPortal.import') }}</button>
          </fieldset>
        </form>
        <DataTable v-if="accounts || !error" :columns="columns" :data="accounts ?? []" :loading="loading">
          <template #cell-name="{ row }">
            {{ row.name }}<span class="cell-note">{{ row.platform }} · {{ row.status }}</span>
          </template>
          <template #cell-review_status="{ row }">
            <StatusBadge :status="row.review_status" :label="t(`supplierPortal.${row.review_status}`)"
              :tone="row.review_status === 'approved' ? 'success' : row.review_status === 'rejected' ? 'danger' : 'warning'" />
            <p v-if="row.review_note" class="cell-note">{{ row.review_note }}</p>
          </template>
          <template #cell-settlement_rate="{ row }">{{ row.settlement_rate ?? '—' }}</template>
          <template #cell-actions="{ row }">
            <button v-if="row.review_status === 'approved'" class="btn btn-ghost btn-sm" type="button" :disabled="busy" @click="update(row, { schedulable: !row.schedulable })">
              {{ t(row.schedulable ? 'supplierPortal.stop' : 'supplierPortal.start') }}
            </button>
          </template>
          <template #cell-policies="{ row }">
            <div class="choice-list">
              <label v-for="policy in policies" :key="policy.key">
                <input type="checkbox" :checked="row[policy.key]" :disabled="busy" @change="editPolicy(row, policy.key, $event)" />{{ t(policy.label) }}
              </label>
            </div>
          </template>
          <template #empty><EmptyState :title="t('supplierPortal.empty')" /></template>
        </DataTable>
      </div>
    </template>
  </TablePageLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@/api/client'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { useDashboardRequest } from '@/composables/useDashboardRequest'

const { t } = useI18n()
const policies = [
  { key: 'supply_allow_distillation_group', label: 'supplierPortal.allowDistillation', hint: 'supplierPortal.allowHint' },
  { key: 'supply_forbid_distillation', label: 'supplierPortal.forbidDistillation', hint: 'supplierPortal.forbidDistillationHint' },
  { key: 'supply_forbid_coding_annotation', label: 'supplierPortal.forbidCoding', hint: 'supplierPortal.forbidCodingHint' },
] as const
type Policy = typeof policies[number]['key']
type Account = { id: number; schedulable: boolean } & Record<Policy, boolean>
const columns = computed(() => [
  { key: 'name', label: t('supplierPortal.name') }, { key: 'review_status', label: t('common.status') },
  { key: 'settlement_rate', label: t('supplierPortal.settlementRate') },
  { key: 'policies', label: t('supplierPortal.groups'), primary: false },
  { key: 'actions', label: t('common.actions') },
])
const { data: accounts, loading, error, load } = useDashboardRequest(async signal => {
  const response = await api.get<{ items: Account[] }>('/supplier/accounts', { signal })
  return response.data.items
})
onMounted(() => load())
const saving = ref(false)
const busy = computed(() => saving.value || loading.value)
const writeFailed = ref(false)
const adding = ref(false)
const blank = {
  name: '', platform: 'openai', key: '', base: '', rate: 1,
  supply_allow_distillation_group: false, supply_forbid_distillation: false, supply_forbid_coding_annotation: false,
}
const form = reactive({ ...blank })
function toggleForm() {
  adding.value = !adding.value
  writeFailed.value = false
  Object.assign(form, blank)
}
async function save(write: () => Promise<unknown>) {
  if (busy.value) return
  saving.value = true
  writeFailed.value = false
  try {
    await write()
    await load()
  } catch { writeFailed.value = true }
  finally { saving.value = false }
}
function createAccount() {
  const { name, platform, key, base, rate, ...policy } = form
  void save(async () => {
    await api.post('/supplier/accounts', {
      name, platform, type: 'apikey', credentials: { api_key: key, base_url: base }, declared_rate: rate, ...policy,
    })
    toggleForm()
  })
}
function editPolicy(account: Account, key: Policy, event: Event) {
  const input = event.target as HTMLInputElement
  update(account, { [key]: input.checked })
  input.checked = account[key]
}
function update(account: Account, patch: Partial<Pick<Account, Policy | 'schedulable'>>) {
  void save(() => api.put(`/supplier/accounts/${account.id}`, patch))
}
</script>
