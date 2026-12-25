<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :spinning="plansLoading" @click="refreshPlans" :disabled="plansLoading || updatingIds.size > 0" />
      <button type="button" @click="openPlanEdit(null)" class="btn btn-primary"><Icon name="plus" size="sm" />{{ t('payment.admin.createPlan') }}</button>
    </template>
    <div class="people-list">
      <div v-if="plansError || groupsError" role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-surface p-4">
        <span>{{ plansError || groupsError }}</span>
        <button type="button" class="btn btn-secondary" @click="refreshPlans">{{ t('common.retry') }}</button>
      </div>
      <DataTable v-if="!plansError" :primary-columns="['id', 'name', 'group_id', 'price', 'validity_days', 'for_sale', 'actions']" column-order-key="table-columns:payment-plans:v1" :columns="planColumns" :data="plans" :loading="plansLoading">
        <template #cell-name="{ value }">
          <span class="list-title font-semibold [overflow-wrap:anywhere]">{{ value }}</span>
        </template>
        <template #cell-group_id="{ value }">
          <span v-if="isGroupMissing(value)" class="text-sm">
            <span class="text-ink-muted">#{{ value }}</span>
            <span class="ml-1 badge badge-danger">{{ t('payment.admin.groupMissing') }}</span>
          </span>
          <GroupBadge
            v-else-if="getGroup(value)"
            :name="getGroup(value)!.name"
            :platform="getGroup(value)!.platform"
            :rate-multiplier="getGroup(value)!.rate_multiplier"
          />
          <span v-else class="text-sm text-ink-muted">-</span>
        </template>
        <template #cell-price="{ value, row }">
          <div class="whitespace-nowrap text-sm">
            <span class="font-medium text-ink">{{ planCurrencySymbol(row.currency) }}{{ (value ?? 0).toFixed(2) }}</span>
            <span v-if="row.currency" class="ml-1 text-xs text-ink-muted">{{ row.currency }}</span>
            <span v-if="row.original_price" class="ml-1 text-xs text-ink-muted line-through">{{ planCurrencySymbol(row.currency) }}{{ formatDisplayAmount(row.original_price, 2) }}</span>
          </div>
        </template>
        <template #cell-validity_days="{ value, row }">
          <span class="text-sm">{{ value }} {{ t('payment.admin.' + (row.validity_unit || 'days')) }}</span>
        </template>
        <template #cell-for_sale="{ value, row }">
          <Toggle :model-value="!!value" :aria-label="`${t('payment.admin.forSale')} · ${row.name}`" :disabled="updatingIds.has(row.id) || plansLoading" @update:model-value="toggleForSale(row, $event)" />
        </template>
        <template #cell-actions="{ row }">
          <div class="workspace-row-actions">
            <button :title="t('common.edit')" :aria-label="t('common.edit')" @click="openPlanEdit(row)" class="btn btn-ghost btn-icon" :disabled="updatingIds.has(row.id)">
              <Icon name="edit" size="sm" />
              <span class="sr-only">{{ t('common.edit') }}</span>
            </button>
            <button :title="t('common.delete')" :aria-label="t('common.delete')" @click="confirmDeletePlan(row)" class="btn btn-ghost btn-icon text-[var(--ritel-danger)]" :disabled="updatingIds.has(row.id)">
              <Icon name="trash" size="sm" />
              <span class="sr-only">{{ t('common.delete') }}</span>
            </button>
          </div>
        </template>
      </DataTable>
    </div>

    <!-- Plan Edit Dialog -->
    <PlanEditDialog :show="showPlanDialog" :plan="editingPlan" :groups="groups" :payment-config="paymentConfig" @close="showPlanDialog = false" @saved="loadPlans" />

    <ConfirmDialog :busy="handleDeletePlanAction.busy.value" :show="showDeletePlanDialog" :title="t('payment.admin.deletePlan')" :message="t('payment.admin.deletePlanConfirm')" :confirm-text="t('common.delete')" danger @confirm="handleDeletePlan" @cancel="showDeletePlanDialog = false" />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import Toggle from '@/components/common/Toggle.vue'
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { AdminPaymentConfig } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import adminAPI from '@/api/admin'
import type { SubscriptionPlan } from '@/types/payment'
import type { AdminGroup } from '@/types'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import PlanEditDialog from './PlanEditDialog.vue'
import { currencySymbol } from '@/components/payment/currency'
import '@/components/admin/user/peopleList.css'

const { t } = useI18n()
const appStore = useAppStore()

function planCurrencySymbol(currency?: string): string {
  return currencySymbol(currency || 'USD')
}

// ==================== Groups ====================

const groups = ref<AdminGroup[]>([])
const paymentConfig = ref<AdminPaymentConfig | null>(null)

const groupsError = ref('')
const groupsReady = ref(false)
async function loadGroups() {
  groupsReady.value = false
  groupsError.value = ''
  try {
    groups.value = await adminAPI.groups.getAll()
    groupsReady.value = true
  } catch (error) {
    groupsError.value = extractI18nErrorMessage(error, t, 'payment.errors', t('payment.admin.group'))
  }
}

async function loadPaymentConfig() {
  try {
    const res = await adminPaymentAPI.getConfig()
    paymentConfig.value = res.data
  } catch { /* preview only */ }
}

function getGroup(id: number): AdminGroup | undefined {
  return groups.value.find(g => g.id === id)
}

function isGroupMissing(id: number): boolean {
  return groupsReady.value && id > 0 && !groups.value.find(g => g.id === id)
}

const updatingIds = ref(new Set<number>())
const plansError = ref('')
const plansLoading = ref(false)
const plans = ref<SubscriptionPlan[]>([])
const showPlanDialog = ref(false)
const showDeletePlanDialog = ref(false)
const editingPlan = ref<SubscriptionPlan | null>(null)
const deletingPlanId = ref<number | null>(null)

const planColumns = computed((): Column[] => [
  { key: 'id', label: 'ID', width: 72 },
  { key: 'name', label: t('payment.admin.planName') },
  { key: 'group_id', label: t('payment.admin.group'), width: 210 },
  { key: 'price', label: t('payment.admin.price'), width: 200 },
  { key: 'validity_days', label: t('payment.admin.validity') },
  { key: 'for_sale', label: t('payment.admin.forSale') },
  { key: 'sort_order', label: t('payment.admin.sortOrder') },
  { key: 'actions', label: t('common.actions') },
])

async function loadPlans() {
  plansError.value = ''
  plansLoading.value = true
  try {
    const res = await adminPaymentAPI.getPlans()
    // Backend returns features as newline-separated string; parse to array
    plans.value = (res.data || []).map((p: Omit<SubscriptionPlan, 'features'> & { features: string | string[] }) => ({
      ...p,
      features: typeof p.features === 'string'
        ? p.features.split('\n').map((f: string) => f.trim()).filter(Boolean)
        : (p.features || []),
    }))
  }
  catch (err: unknown) { plansError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')) }
  finally { plansLoading.value = false }
}

function openPlanEdit(plan: SubscriptionPlan | null) {
  editingPlan.value = plan
  showPlanDialog.value = true
}


/** Quick toggle for_sale from the list */
async function toggleForSale(plan: SubscriptionPlan, forSale: boolean) {
  if (updatingIds.value.has(plan.id)) return
  updatingIds.value.add(plan.id)
  try {
    await adminPaymentAPI.updatePlan(plan.id, { for_sale: forSale })
    const current = plans.value.find(item => item.id === plan.id)
    if (current) current.for_sale = forSale
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    updatingIds.value.delete(plan.id)
  }
}

function confirmDeletePlan(plan: SubscriptionPlan) { deletingPlanId.value = plan.id; showDeletePlanDialog.value = true }
function handleDeletePlan() {
  return handleDeletePlanAction.run(async (isCurrent) => {
    const targetId = deletingPlanId.value
    if (targetId == null) return

    if (!targetId) return
    try { await adminPaymentAPI.deletePlan(targetId); if (!isCurrent()) return; appStore.showSuccess(t('common.deleted')); showDeletePlanDialog.value = false; loadPlans() }
    catch (err: unknown) { if (!isCurrent()) return; appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
  })
}

// ==================== Lifecycle ====================

function refreshPlans() {
  loadGroups()
  loadPaymentConfig()
  loadPlans()
}
onMounted(refreshPlans)

// Direct confirmations share one execution and stale-context contract.
const handleDeletePlanAction = useConfirmedAction(() => ({ active: showDeletePlanDialog.value, identity: deletingPlanId.value }))
watch(() => ({ active: showDeletePlanDialog.value, identity: JSON.stringify(deletingPlanId.value) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { showDeletePlanDialog.value = false } }, { flush: 'sync' })
</script>
