<template>
  <section v-if="active" id="team-workspace-panel-billing" role="tabpanel" aria-labelledby="team-workspace-tab-billing" class="open-page" data-testid="team-panel-billing">
    <div class="card card-tone-primary team-balance">
      <div class="min-w-0">
        <p class="font-semibold">{{ t('teams.billing.availableBalance') }}</p>
        <p class="ritel-number-display team-balance-value" data-testid="billing-team-balance">{{ formatTeamUsd(team.balance ?? 0, 2) }}</p>
      </div>
      <dl class="team-balance-facts min-w-0 break-words tabular-nums">
        <div v-for="fact in walletFacts" :key="fact.label"><dt>{{ fact.label }}</dt><dd class="font-semibold">{{ fact.value }}</dd></div>
      </dl>
      <div v-if="team.my_role === 'owner'" class="flex flex-wrap gap-2">
        <UButton icon="i-lucide-arrow-up-from-line" :label="t('teams.billing.withdrawAction')" data-testid="open-withdraw-btn"
          :disabled="!workspaceAccess(team).withdraw" @click="emit('withdraw')" />
      </div>
    </div>

    <TablePageLayout>
      <template #filters>
        <FilterBar>
          <AppHeading variant="section" as="h2" class="px-3">{{ t('teams.billing.ledgerTitle') }}</AppHeading>
          <template v-if="data.total">
            <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamReports" :user-id="authStore.user?.id" />
            <button v-if="data.total > pagination.pageSize" class="btn btn-ghost btn-sm min-h-11 whitespace-normal" type="button" :disabled="loading || !data.items.length" @click="exportLedgerPage">{{ t('teams.billing.exportPage') }}</button>
            <button class="btn btn-secondary btn-sm min-h-11 whitespace-normal" type="button" data-testid="ledger-export" :disabled="loading || ledgerExporting" @click="exportLedger">{{ t(ledgerExporting ? 'teams.usage.exporting' : 'teams.billing.exportAll') }}</button>
          </template>
        </FilterBar>
      </template>
      <template #table>
        <TeamLoadError v-if="error" :message="error" @retry="refresh" />
        <DataTable v-else :columns="ledgerColumns" :data="data.items" :loading="loading" :sticky-actions-column="false" row-key="id">
          <template #cell-created_at="{ row }">
            <span class="tabular-nums text-muted">{{ formatTimestamp(row.created_at) }}</span>
          </template>
          <template #cell-action="{ row }">
            <UBadge :color="teamLedgerActionColor(row.action)" size="xs">
              {{ t(`teams.ledgerActions.${row.action}`) }}
            </UBadge>
          </template>
          <template #cell-actor="{ row }">
            <span class="break-all">
              {{ row.actor_username || row.actor_email || `#${row.actor_user_id}` }}
            </span>
          </template>
          <template #cell-amount="{ row }">
            <span
              :class="[
                'font-semibold tabular-nums',
                row.amount >= 0 ? 'text-ledger-in' : '',
              ]"
            >
              {{ row.amount >= 0 ? '+' : '' }}{{ formatTeamUsd(row.amount, 4) }}
            </span>
          </template>
          <template #cell-team_balance_after="{ row }">
            <span class="tabular-nums">{{ formatTeamUsd(row.team_balance_after, 4) }}</span>
          </template>
          <template #cell-note="{ row }">
            <span class="text-muted break-all">{{ row.note || row.ref_id || '—' }}</span>
          </template>
          <template #empty>
            <EmptyState icon="document" :title="t('teams.billing.emptyLedger')">
            </EmptyState>
          </template>
        </DataTable>
      </template>
      <template #pagination>
        <Pagination v-if="data.total > pagination.pageSize" v-bind="pagination" @update:page="goTo" @update:page-size="resize" />
      </template>
    </TablePageLayout>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveAs } from 'file-saver'
import { teamsAPI } from '@/api/teams'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useConfirmedAction } from '@/composables/useConfirmation'
import type { TeamDetail } from '@/types/teams'
import { formatTeamUsd, teamLedgerActionColor } from '@/utils/teamFormat'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { ledgerCSV } from '@/utils/teamUsageCSV'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import type { Column } from '@/components/common/types'
import UButton from '../Button.vue'
import UBadge from '../Badge.vue'
import TeamLoadError from '../TeamLoadError.vue'
import { workspaceAccess } from './workspaceAccess'
import { useTeamPage } from './useTeamWorkspaceResource'

const props = defineProps<{ team: TeamDetail; active: boolean }>()
const emit = defineEmits<{ withdraw: [] }>()
const { t } = useI18n()
const authStore = useAuthStore()
const app = useAppStore()
const { data, pagination, loading, error, refresh, goTo, resize } = useTeamPage(
  () => props.team.id, () => props.active && workspaceAccess(props.team).ledger,
  (id, params) => teamsAPI.listWalletLedger(id, params), 'teams.billing.loadLedgerFailed',
)
const walletFacts = computed(() => {
  const detail = props.team
  const usage = (used?: number | null, limit?: number | null) => `${formatTeamUsd(used)} / ${(limit ?? 0) > 0 ? formatTeamUsd(limit) : t('teams.common.unlimited')}`
  return [
    { label: t('teams.billing.frozenBalance'), value: formatTeamUsd(detail.frozen_balance) },
    { label: t('teams.overview.todayBudget'), value: usage(detail.daily_usage_usd, detail.daily_limit_usd) },
    { label: t('teams.overview.monthBudget'), value: usage(detail.monthly_usage_usd, detail.monthly_limit_usd) },
  ]
})

const ledgerColumns = computed<Column[]>(() => [
  { key: 'created_at', label: t('teams.billing.columns.time') },
  { key: 'action', label: t('teams.billing.columns.action') },
  { key: 'actor', label: t('teams.billing.columns.actor') },
  { key: 'amount', label: t('teams.billing.columns.amount'), class: 'text-right' },
  { key: 'team_balance_after', label: t('teams.billing.columns.balanceAfter'), class: 'text-right' },
  { key: 'note', primary: false, label: t('teams.billing.columns.note') },
])

const { busy: ledgerExporting, run } = useConfirmedAction(() => ({ active: props.active && workspaceAccess(props.team).ledger }))
async function exportLedger() {
  if (!data.value.total || loading.value) return
  const id = props.team.id
  try {
    await run(async current => {
      const csv = await teamsAPI.exportWalletLedger(id)
      if (!(csv instanceof Blob) || !csv.type.startsWith('text/csv')) throw new Error()
      if (current()) saveAs(csv, `team-${id}-wallet.csv`)
    })
  } catch {
    app.showError(t('teams.billing.exportFailed'))
  }
}
function exportLedgerPage() {
  if (!workspaceAccess(props.team).ledger || !data.value.items.length || loading.value) return
  saveAs(new Blob([ledgerCSV(data.value.items)], { type: 'text/csv;charset=utf-8' }),
    `team-${props.team.id}-wallet-p${pagination.value.page}.csv`)
}
defineExpose({ refresh })
</script>

<style scoped>
.text-ledger-in { color: var(--ritel-leaf-deep); }
.team-balance { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 24px 40px; padding: 28px 32px; }
.team-balance-value { font-size: clamp(2.5rem, 5vw, 4rem); line-height: 1.1; overflow-wrap: anywhere; }
.team-balance-facts { display: grid; gap: 6px; flex: 1 1 280px; max-width: 420px; }
.team-balance-facts > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; }
@media (max-width: 767px) { .team-balance { padding: 24px; } }
</style>
