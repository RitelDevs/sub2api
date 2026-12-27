<template>
  <section v-show="active" id="team-workspace-panel-keys" role="tabpanel" aria-labelledby="team-workspace-tab-keys" class="card card-body" data-testid="team-panel-keys">
    <template v-if="active">
      <div class="filter-controls mb-4">
        <SearchInput v-model="search" class="min-w-0 flex-1 basis-48 sm:max-w-80" :placeholder="t('teams.keys.searchPlaceholder')" @search="onSearch" />
        <select v-model="status" class="input min-w-0 flex-1 basis-24 sm:max-w-44" :aria-label="t('common.status')" @change="goTo()">
          <option v-for="option in keyStatusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <Select v-model="groupId" class="min-w-0 flex-1 basis-24 sm:max-w-48" :options="groupOptions" searchable
          :aria-label="t('teams.keys.columns.group')" @update:model-value="goTo()" />
        <button v-if="filtered" class="btn btn-ghost" type="button" @click="clear">{{ t('teams.usage.clear') }}</button>
        <div ref="toolbar" class="table-header-tools sm:ml-auto" />
      </div>
      <TeamLoadError v-if="roster.error && access.manager" class="mb-4" :message="roster.error" @retry="roster.load" />
      <TeamLoadError v-if="error" :message="error" @retry="refresh" />
      <DataTable v-else :toolbar-target="toolbar" :columns="keyColumns" :data="data.items" :loading="loading" :sticky-actions-column="false" row-key="id">
        <template #cell-name="{ row }">
          <div class="space-y-1">
            <div class="flex items-center gap-1.5">
              <button type="button" class="theme-action-link min-h-11 break-all text-left" @click="emit('usage', row.id)">{{ row.name }}</button>
              <UIcon
                v-if="row.ip_whitelist?.length > 0 || row.ip_blacklist?.length > 0"
                name="i-lucide-shield"
                class="shrink-0 text-muted"
              />
            </div>
            <UBadge v-if="row.risk_disabled" color="error" size="xs">
              {{ t('teams.keys.riskDisabled') }}
            </UBadge>
          </div>
        </template>

        <template #cell-key="{ row }">
          <span class="code">#{{ row.id }}</span>
        </template>

        <template #cell-group="{ row }">
          <GroupBadge
            v-if="row.group"
            :name="row.group.name"
            :platform="row.group.platform"
            :subscription-type="row.group.subscription_type"
            :rate-multiplier="row.group.rate_multiplier"
          />
          <span v-else class="text-sm text-muted">—</span>
        </template>

        <template #cell-creator="{ row }">
          <span class="break-all">
            {{ row.user?.username || row.user?.email || `#${row.user_id}` }}
          </span>
        </template>

        <template #cell-quota="{ row }">
          <div class="tabular-nums">
            <span class="font-semibold">{{ formatTeamUsd(row.quota_used, 2) }}</span>
            <span class="text-muted">
              / {{ row.quota > 0 ? formatTeamUsd(row.quota, 2) : t('teams.common.unlimited') }}
            </span>
          </div>
        </template>

        <template #cell-status="{ row }">
          <UBadge :color="teamKeyStatusColor(row.status)" size="sm">
            {{ statusLabel(row.status) }}
          </UBadge>
        </template>

        <template #cell-actions="{ row }">
          <div class="flex flex-wrap items-center justify-end gap-1">
            <UButton variant="ghost" icon="i-lucide-square-terminal" :label="t('teams.keys.configTemplate')"
              :data-testid="`use-team-key-${row.id}`" @click="emit('configure', row)" />
            <MoreActions v-if="access.key(row, 'edit') || access.key(row, 'rotate') || access.key(row, 'delete')">
              <UButton v-if="access.key(row, 'edit')" variant="ghost" icon="i-lucide-pencil" :label="t('common.edit')"
                :data-testid="`edit-team-key-${row.id}`" @click="editor = { action: 'edit', row }" />
              <UButton v-if="access.key(row, 'rotate')" variant="ghost" icon="i-lucide-refresh-cw" :label="t('teams.keys.regenerateAction')"
                :data-testid="`regenerate-team-key-${row.id}`" @click="editor = { action: 'rotate', row }" />
              <UButton v-if="access.key(row, 'delete')" variant="ghost" icon="i-lucide-trash-2" color="error" :label="t('common.delete')"
                :data-testid="`delete-team-key-${row.id}`" @click="remove(row)" />
            </MoreActions>
          </div>
        </template>
        <template #empty>
          <EmptyState icon="key" :title="t(filtered ? 'teams.keys.noResults' : 'teams.keys.emptyTitle')"
            :description="filtered ? undefined : access.create ? t('teams.keys.emptyDescription') : access.request ? t('teams.keys.requestHint') : undefined" />
        </template>
      </DataTable>
      <Pagination v-if="data.total > pagination.pageSize" v-bind="pagination" @update:page="goTo" @update:page-size="resize" />
    </template>
    <TeamKeyDialog v-if="editor" :team="team" :editor="editor" :groups="holderGroups" :factors="factors" :receive="receive"
      @close="editor = null" @saved="editor = null; refresh()" />
    <ConfirmationPrompt :confirmation="confirmation" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { teamsAPI } from '@/api/teams'
import type { ApiKeyVerificationFactors } from '@/api/teamKeyVerification'
import type { TeamDetail, TeamAPIKey } from '@/types/teams'
import type { Group } from '@/types'
import { formatTeamUsd, teamKeyStatusColor } from '@/utils/teamFormat'
import type { Column } from '@/components/common/types'
import GroupBadge from '@/components/common/GroupBadge.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MoreActions from '@/components/common/MoreActions.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useListSearch } from '@/composables/useListSearch'
import Select from '@/components/common/Select.vue'
import UIcon from '../Icon.vue'
import UBadge from '../Badge.vue'
import UButton from '../Button.vue'
import TeamLoadError from '../TeamLoadError.vue'
import TeamKeyDialog from './TeamKeyDialog.vue'
import { useTeamPage } from './useTeamWorkspaceResource'
import { useTeamConfirmation } from './useTeamAction'
import { allowedGroups, workspaceAccess } from './workspaceAccess'
import type { KeyEditor } from './keyForm'
import type { Roster } from './useWorkspacePanels'
import type { Receive } from './useTeamReceipts'

const props = defineProps<{
  team: TeamDetail; active: boolean; roster: Roster; groups: Group[]; factors: ApiKeyVerificationFactors | null; receive: Receive
}>()
const emit = defineEmits<{ usage: [keyId: number]; configure: [row: TeamAPIKey] }>()
const { t } = useI18n()
const auth = useAuthStore()
const access = computed(() => workspaceAccess(props.team))
const toolbar = ref<HTMLElement>()
const editor = ref<KeyEditor | null>(null)
const { confirmation, confirm } = useTeamConfirmation()
const { search, appliedSearch, applySearch, onSearch } = useListSearch(() => goTo())
const status = ref('')
const groupId = ref<string | number>('')
const filtered = computed(() => !!(search.value || status.value || groupId.value))
const { data, loading, error, pagination, refresh, goTo, resize } = useTeamPage(
  () => props.team.id, () => props.active,
  (id, params) => teamsAPI.listTeamAPIKeys(id, {
    ...params, search: appliedSearch.value || undefined, status: status.value || undefined, group_id: groupId.value || undefined,
  }), 'teams.keys.loadFailed',
)
function clear() {
  search.value = status.value = groupId.value = ''
  applySearch()
}
const holderGroups = computed(() => {
  const id = editor.value?.action === 'edit' ? editor.value.row.user_id : null
  if (!id || id === auth.user?.id) return allowedGroups(props.groups, props.team.my_allowed_group_ids)
  const holder = props.roster.data.find(member => member.user_id === id)
  return holder ? allowedGroups(props.groups, holder.allowed_group_ids) : []
})
const groupOptions = computed(() => [
  { value: '', label: t('teams.keys.allGroups') },
  ...props.groups.map(group => ({ value: group.id, label: group.name })),
])
const keyStatusOptions = computed(() => [
  { value: '', label: t('teams.keys.allStatus') },
  { value: 'active', label: t('common.active') },
  { value: 'inactive', label: t('common.inactive') },
  { value: 'quota_exhausted', label: t('keys.status.quota_exhausted') },
  { value: 'expired', label: t('keys.status.expired') },
])

function statusLabel(status: string) {
  return keyStatusOptions.value.find(item => item.value === status)?.label || status
}

const keyColumns = computed<Column[]>(() => [
  { key: 'name', label: t('common.name') },
  { key: 'key', primary: false, label: t('teams.keys.columns.key') },
  { key: 'group', label: t('teams.keys.columns.group') },
  { key: 'creator', primary: false, label: t('teams.keys.columns.creator') },
  { key: 'quota', label: t('teams.keys.columns.quota') },
  { key: 'status', label: t('common.status') },
  { key: 'actions', width: 232, label: t('common.actions'), class: 'text-right' },
])

async function remove(row: TeamAPIKey) {
  if (!access.value.key(row, 'delete')) return
  const done = await confirm({ title: t('teams.keys.deleteConfirmTitle'), confirmText: t('common.delete'),
    message: t('teams.keys.deleteConfirmMessage', { name: row.name }) },
    () => teamsAPI.deleteTeamAPIKey(props.team.id, row.id), 'teams.keys.deleted', 'teams.keys.deleteFailed')
  if (done) await refresh()
}
function create() { if (access.value.create) editor.value = { action: 'create' } }
defineExpose({ create, refresh })
</script>
