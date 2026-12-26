<template>
  <section v-show="active" id="team-workspace-panel-members" role="tabpanel" aria-labelledby="team-workspace-tab-members" class="open-page" data-testid="team-panel-members">
    <TeamInvitations v-if="access.manager" ref="invitations" :active="active" :team="team" />
    <TablePageLayout v-if="active">
      <template #filters>
        <FilterBar :active="Number(!!memberRole) + Number(!!memberStatus)" :submittable="false" @reset="resetMemberFilters">
          <AppHeading variant="subsection" as="h2">{{ t('teams.members.title') }} <span class="text-base font-normal text-muted">{{ roster.loaded ? members.length : team.member_count }} / {{ team.max_members }}</span></AppHeading>
          <input v-if="canFilter" v-model.trim="memberSearch" class="input filter-bar-search" type="search" data-testid="member-search"
            :aria-label="t('teams.members.search')" :placeholder="t('teams.members.search')" />
          <template v-if="canFilter" #more>
            <label>{{ t('teams.members.columns.role') }}
              <select v-model="memberRole" class="input" data-testid="member-role">
                <option value="">{{ t('teams.members.allRoles') }}</option>
                <option v-for="r in ['owner', 'admin', 'member']" :key="r" :value="r">{{ t(`teams.roles.${r}`) }}</option>
              </select>
            </label>
            <label v-if="access.manager">{{ t('common.status') }}
              <select v-model="memberStatus" class="input" data-testid="member-status">
                <option value="">{{ t('teams.members.allStatuses') }}</option>
                <option v-for="s in ['active', 'suspended']" :key="s" :value="s">{{ t(`teams.memberStatus.${s}`) }}</option>
              </select>
            </label>
          </template>
        </FilterBar>
      </template>
      <template #table>
        <TeamLoadError v-if="roster.error" :message="roster.error" @retry="roster.load" />
        <DataTable v-else :columns="memberColumns" :data="visibleMembers" :loading="roster.loading" :sticky-actions-column="false" row-key="user_id">
          <template #cell-member="{ row }">
            <div class="flex min-w-0 items-center gap-2.5">
              <UAvatar :alt="row.username || String(row.user_id)" />
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button v-if="access.manager" type="button" class="theme-action-link min-h-11 break-all text-left"
                    :title="t('teams.overview.viewUsage')" @click="emit('usage', row.user_id)">{{ row.username || `#${row.user_id}` }}</button>
                  <span v-else class="break-all font-semibold">{{ row.username || `#${row.user_id}` }}</span>
                  <UBadge v-if="row.user_id === currentUserId" color="primary" size="xs">
                    {{ t('teams.members.youBadge') }}
                  </UBadge>
                </div>
                <p v-if="row.email && canSeeDetails(row)" class="cell-note break-all">{{ row.email }}</p>
              </div>
            </div>
          </template>

          <template #cell-role="{ row }">
            <UBadge :color="teamRoleColor(row.role)" size="sm">
              {{ formatTeamRole(t, row.role, te) }}
            </UBadge>
          </template>

          <template #cell-quota="{ row }">
            <div v-if="canSeeDetails(row) && (row.quota_limit != null || row.quota_used != null)" class="space-y-1.5 sm:min-w-40">
              <div class="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span class="font-semibold">{{ formatTeamUsd(row.quota_used ?? 0, 2) }}</span>
                <span class="text-muted">
                  {{ (row.quota_limit ?? 0) > 0 ? formatTeamUsd(row.quota_limit, 2) : t('teams.common.unlimited') }}
                </span>
              </div>
              <span class="block text-sm text-muted">
                {{ t(`teams.members.${row.quota_period || 'lifetime'}`) }}
                <template v-if="row.allowed_group_ids?.length"> · {{ t('teams.invitations.groupCount', { count: row.allowed_group_ids.length }) }}</template>
              </span>
              <QuotaBar v-if="(row.quota_limit ?? 0) > 0" :value="quotaPercent(row.quota_used ?? 0, row.quota_limit ?? 0)" :label="t('teams.members.columns.quota')" :tone="quotaPercent(row.quota_used ?? 0, row.quota_limit ?? 0) >= 90 ? 'danger' : 'primary'" />
            </div>
            <span v-else class="text-sm text-muted">—</span>
          </template>

          <template #cell-status="{ row }">
            <UBadge :color="teamMemberStatusColor(row.status)" size="sm">
              {{ t(`teams.memberStatus.${row.status}`) }}
            </UBadge>
          </template>

          <template #cell-joined_at="{ row }">
            <span class="tabular-nums text-muted">{{ formatTimestamp(row.joined_at) }}</span>
          </template>

          <template #cell-actions="{ row }">
            <div v-if="access.member(currentUserId, row, 'edit')" class="flex flex-wrap items-center justify-end gap-1">
              <UButton variant="ghost" icon="i-lucide-pencil" :label="t('common.edit')" :data-testid="`edit-member-${row.user_id}`" @click="editor = row" />
              <MoreActions v-if="canReset(row) || canRemove(row)">
                <UButton v-if="canReset(row)" variant="ghost" icon="i-lucide-rotate-ccw" :label="t('teams.members.resetQuota')"
                  :data-testid="`reset-member-quota-${row.user_id}`" @click="changeMember(row, 'reset')" />
                <UButton v-if="canRemove(row)" variant="ghost" icon="i-lucide-user-minus" color="error" :label="t('teams.members.remove')"
                  :data-testid="`remove-member-${row.user_id}`" @click="changeMember(row, 'remove')" />
              </MoreActions>
            </div>
            <span v-else class="text-muted">—</span>
          </template>

          <template #empty>
            <EmptyState icon="users" :title="t(members.length ? 'teams.members.noResults' : 'teams.members.empty')">
            </EmptyState>
          </template>
        </DataTable>
      </template>
      <template #pagination>
        <Pagination v-if="!roster.error && filteredMembers.length > membersPageSize"
          :page="membersPage" :page-size="membersPageSize" :total="filteredMembers.length"
          @update:page="membersPage = $event"
          @update:page-size="s => { membersPageSize = s; membersPage = 1 }" />
      </template>
    </TablePageLayout>
    <TeamMemberDialog v-if="editor" :member="editor === 'invite' ? undefined : editor" :team="team" :groups="groups" :receive="receive"
      @close="editor = null" @saved="memberChanged" @invited="editor = null; invitations?.refresh()" />
    <ConfirmationPrompt :confirmation="confirmation" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { teamsAPI } from '@/api/teams'
import type { Group } from '@/types'
import type { TeamDetail, TeamMember } from '@/types/teams'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatTeamRole, formatTeamUsd, teamMemberStatusColor, teamRoleColor } from '@/utils/teamFormat'
import type { Column } from '@/components/common/types'
import AppHeading from '@/components/common/AppHeading.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MoreActions from '@/components/common/MoreActions.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import UAvatar from '../Avatar.vue'
import UBadge from '../Badge.vue'
import UButton from '../Button.vue'
import TeamLoadError from '../TeamLoadError.vue'
import TeamMemberDialog from './TeamMemberDialog.vue'
import TeamInvitations from './TeamInvitations.vue'
import { useTeamConfirmation } from './useTeamAction'
import { workspaceAccess } from './workspaceAccess'
import type { Roster } from './useWorkspacePanels'
import type { Receive } from './useTeamReceipts'

const props = defineProps<{ team: TeamDetail; active: boolean; roster: Roster; groups: Group[]; receive: Receive }>()
const emit = defineEmits<{ changed: []; usage: [memberId: number] }>()
const { t, te } = useI18n()
const auth = useAuthStore()
const currentUserId = computed(() => auth.user?.id ?? 0)
const access = computed(() => workspaceAccess(props.team))
const members = computed(() => props.roster.data)
const canSeeDetails = (row: TeamMember) => access.value.manager || row.user_id === currentUserId.value
const canReset = (row: TeamMember) => access.value.member(currentUserId.value, row, 'reset_quota')
const canRemove = (row: TeamMember) => access.value.member(currentUserId.value, row, 'remove')
const invitations = ref<InstanceType<typeof TeamInvitations>>()
const editor = ref<TeamMember | 'invite' | null>(null)
const { confirmation, confirm } = useTeamConfirmation()

const memberSearch = ref('')
const memberRole = ref('')
const memberStatus = ref('')
const membersPage = ref(1)
const membersPageSize = ref(20)
const filteredMembers = computed(() => {
  const term = memberSearch.value.toLowerCase()
  return members.value.filter(m => {
    if (memberRole.value && memberRole.value !== m.role) return false
    if (memberStatus.value && memberStatus.value !== m.status) return false
    const email = canSeeDetails(m) ? m.email : ''
    return !term || `${m.username || ''} ${email || ''} #${m.user_id}`.toLowerCase().includes(term)
  })
})
const visibleMembers = computed(() => {
  const offset = (membersPage.value - 1) * membersPageSize.value
  return filteredMembers.value.slice(offset, offset + membersPageSize.value)
})
const canFilter = computed(() => members.value.length > 5 || !!(memberSearch.value || memberRole.value || memberStatus.value))
function resetMemberFilters() {
  memberSearch.value = ''
  memberRole.value = ''
  memberStatus.value = ''
  membersPage.value = 1
}
watch([memberSearch, memberRole, memberStatus], () => { membersPage.value = 1 })
watch(() => filteredMembers.value.length, n => {
  membersPage.value = Math.min(membersPage.value, Math.max(1, Math.ceil(n / membersPageSize.value)))
})

const memberColumns = computed<Column[]>(() => [
  { key: 'member', label: t('teams.members.columns.member') },
  { key: 'role', label: t('teams.members.columns.role') },
  ...(access.value.manager ? [{ key: 'quota', label: t('teams.members.columns.quota') }] : []),
  { key: 'status', label: t('common.status') },
  { key: 'joined_at', primary: false, label: t('teams.members.columns.joinedAt') },
  ...(access.value.manager && access.value.active
    ? [{ key: 'actions', width: 196, label: t('common.actions'), class: 'text-right' }] : []),
])

function quotaPercent(used: number, limit: number): number {
  if (!limit || limit <= 0) return 0
  return Math.round((used / limit) * 100)
}

function memberChanged() {
  editor.value = null
  void props.roster.load()
  emit('changed')
}
async function changeMember(row: TeamMember, action: 'reset' | 'remove') {
  const remove = action === 'remove'
  if (!(remove ? canRemove(row) : canReset(row))) return
  const name = row.username || `#${row.user_id}`
  const done = await confirm({
    title: t(remove ? 'teams.members.removeConfirmTitle' : 'teams.members.resetQuota'),
    message: remove ? t('teams.members.removeConfirmMessage', { name })
      : t('teams.members.resetConfirm', { name, used: formatTeamUsd(row.quota_used, 4) }),
    confirmText: t(remove ? 'teams.members.remove' : 'teams.members.resetQuota'),
  }, () => (remove ? teamsAPI.removeMember : teamsAPI.resetMemberQuota)(props.team.id, row.user_id),
  remove ? 'teams.members.removed' : 'teams.members.quotaReset',
  remove ? 'teams.members.removeFailed' : 'teams.members.resetQuotaFailed')
  if (!done) return
  if (remove) memberChanged()
  else await props.roster.load()
}
function invite() { if (access.value.invite) editor.value = 'invite' }
function refresh() { return invitations.value?.refresh() }
function showInvitations() { if (access.value.manager) invitations.value?.expand() }
defineExpose({ invite, refresh, showInvitations })
</script>
