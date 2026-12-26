<template>
  <AppLayout :title="team?.name || t('teams.workspace.title')">
    <template #actions>
      <UButton variant="ghost" icon="i-lucide-arrow-left" to="/teams" class="workspace-back" :title="t('teams.workspace.backToList')"
        :aria-label="t('teams.workspace.backToList')" data-testid="workspace-back-btn">
        <span class="hidden sm:inline">{{ t('teams.workspace.backToList') }}</span>
      </UButton>
      <RefreshButton :disabled="loading || refreshing || locked" :spinning="loading || refreshing" data-testid="workspace-refresh-btn" @click="refresh" />
      <template v-if="access">
        <UButton v-if="(tab === 'overview' || tab === 'members') && access.invite" color="primary" icon="i-lucide-user-plus"
          :label="t('teams.invitations.createAction')" data-testid="create-invite-btn" @click="openEditor('members')" />
        <template v-if="tab === 'keys'">
          <UButton v-if="metrics?.ready_to_claim" color="primary" data-testid="go-claim-key" :label="t('teams.access.claim')" @click="navigate('requests')" />
          <UButton v-if="access.create" :color="metrics?.ready_to_claim ? 'neutral' : 'primary'" icon="i-lucide-plus"
            :label="t('teams.keys.createAction')" data-testid="create-team-key-btn" @click="keys?.create()" />
          <UButton v-else-if="!metrics?.ready_to_claim && access.request" color="primary" icon="i-lucide-plus"
            :label="t('teams.access.key')" @click="request('key')" />
        </template>
        <UButton v-if="tab === 'billing'" color="primary" icon="i-lucide-arrow-down-to-line" :disabled="!access.deposit"
          :label="t('teams.billing.depositAction')" data-testid="open-deposit-btn" @click="fundsAction = 'deposit'" />
        <UButton v-if="tab === 'settings' && access.settings" type="submit" form="team-settings-form" color="primary"
          :loading="settings?.busy" :disabled="!settings?.dirty" :label="t('common.save')" data-testid="save-team-settings-btn" />
      </template>
    </template>

    <div class="open-page">
      <div v-if="showSkeleton" class="open-page" role="status" aria-busy="true" :aria-label="t('common.loading')" data-testid="team-workspace-skeleton">
        <div class="skeleton h-11 max-w-xl"></div>
        <div class="open-main-aside"><div class="skeleton h-72"></div><div class="skeleton h-72"></div></div>
      </div>
      <div v-else-if="loading && !team" class="min-h-64" aria-busy="true" />
      <TeamLoadError v-if="error" :message="error" data-testid="team-workspace-error" @retry="loadDetail" />
      <div v-if="team && access" :key="team.id" class="open-page">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <Select v-if="options.length > 1" class="team-switcher max-w-full" :model-value="teamId" :disabled="locked" :options="options"
            :searchable="options.length > 5" :aria-label="t('teams.workspace.switchTeam')" data-testid="workspace-team-switcher" @update:model-value="switchTeam">
            <template #selected>{{ t('teams.workspace.switchTeam') }}</template>
            <template #option="{ option, selected }">
              <Avatar :alt="String(option.label)" :size="32" /><span class="min-w-0 flex-1 break-words">{{ option.label }}</span>
              <Icon v-if="selected" name="check" size="sm" />
            </template>
          </Select>
          <UBadge :color="teamRoleColor(team.my_role)" data-testid="workspace-role-badge">{{ formatTeamRole(t, team.my_role, te) }}</UBadge>
          <UBadge :color="teamStatusColor(team.status)" data-testid="workspace-status-badge">{{ formatTeamStatus(t, team.status, te) }}</UBadge>
          <NewFeatureBadge v-if="auth.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamWorkspace" :user-id="auth.user?.id" />
          <template v-if="team.description && tab === 'overview'">
            <details v-if="team.description.length > 60" class="min-w-0 flex-1 basis-40">
              <summary class="text-sm text-muted">{{ t('teams.fields.description') }}</summary>
              <p class="break-words">{{ team.description }}</p>
            </details>
            <span v-else class="min-w-0 flex-1 basis-24 break-words text-balance text-sm text-muted">{{ team.description }}</span>
          </template>
        </div>
        <UAlert v-if="!access.active" color="warning" icon="i-lucide-triangle-alert" data-testid="workspace-disabled-alert"
          :title="t(team.paused_by_owner ? 'teams.overview.pauseTitle' : 'teams.workspace.disabledNotice')" />
        <TeamLoadError v-if="auxiliaryError" :message="auxiliaryError" @retry="loadOptions" />
        <div class="flex min-w-0 items-center gap-2 md:hidden">
          <select ref="viewPicker" class="input min-w-0 flex-1" data-testid="workspace-view-picker" :value="tab"
            :aria-label="t('teams.workspace.tabsLabel')" :aria-controls="`team-workspace-panel-${tab}`"
            @change="navigate(($event.target as HTMLSelectElement).value)">
            <option v-for="item in tabs" :key="item.key" :value="item.key">
              {{ item.key === 'requests' && taskCount ? requestLabel : item.label }}
            </option>
          </select>
          <button v-if="requestLabel && taskCount && tab !== 'requests'" type="button" class="btn btn-tonal btn-md tabular-nums"
            :aria-label="requestLabel" :title="requestLabel" data-testid="workspace-tasks" @click="openTasks">
            <Icon name="inbox" size="sm" aria-hidden="true" />{{ taskCount }}
          </button>
        </div>
        <ConsoleTabs id="team-workspace" class="workspace-tabs" data-testid="workspace-tabs-bar" :label="t('teams.workspace.tabsLabel')"
          :model-value="tab" :items="tabs" @update:model-value="navigate">
          <template #after-tab="{ item }">
            <span v-if="item.key === 'requests' && taskCount" class="tabular-nums">({{ taskCount }})</span>
            <NewFeatureBadge v-if="auth.isAdmin && notices[item.key]" :notice-id="notices[item.key]" :user-id="auth.user?.id" />
          </template>
        </ConsoleTabs>

        <TeamOverviewPanel v-if="tab === 'overview'" id="team-workspace-panel-overview" role="tabpanel" aria-labelledby="team-workspace-tab-overview"
          :team="team" :groups="mine" :metrics="metrics" :summary="overview.data?.summary ?? null" :key-count="overview.data?.keyCount ?? null"
          :attention="overview.data?.attention ?? null" :attention-error="overview.data?.attentionError" :loading="overview.loading" :error="overview.error || overview.data?.error || ''"
          @navigate="navigate" @usage="usage" @retry="overview.load" @request="request" @deposit="fundsAction = 'deposit'"
          @invitations="showInvitations" @create="openEditor('keys')" />
        <TeamRequestsPanel v-if="access.active" v-show="tab === 'requests'" ref="requests" :key="team.my_role"
          id="team-workspace-panel-requests" role="tabpanel" aria-labelledby="team-workspace-tab-requests"
          :active="tab === 'requests'" :team="team" :groups="mine" :factors="factors" :claim="claim"
          @metrics="metrics = $event" @changed="requestChanged" />
        <TeamWorkspaceKeysPanel v-if="access.active" ref="keys" :key="`keys-${team.my_role}`" :active="tab === 'keys'"
          :team="team" :roster="roster" :groups="bindable" :factors="factors" :receive="receive"
          @usage="usage(null, $event)" @configure="receipts?.template($event)" />
        <TeamWorkspaceMembersPanel ref="members" :key="`members-${team.my_role}`" :active="tab === 'members'"
          :team="team" :roster="roster" :groups="bindable" :receive="receive" @usage="usage" @changed="reload" />
        <TeamUsagePanel v-if="tab === 'usage'" ref="usagePanel" id="team-workspace-panel-usage" role="tabpanel"
          aria-labelledby="team-workspace-tab-usage" data-testid="team-panel-usage" :team-id="team.id"
          :can-view-team="access.manager" :members="roster.data" :initial-member="drill?.member ?? null" :initial-key="drill?.key ?? null" />
        <TeamBillingPanel v-if="access.ledger" ref="billing" :active="tab === 'billing'" :team="team" @withdraw="fundsAction = 'withdraw'" />
        <TeamActivityPanel v-if="tab === 'activity'" ref="activity" id="team-workspace-panel-activity" role="tabpanel"
          aria-labelledby="team-workspace-tab-activity" :team-id="team.id" />
        <TeamSettingsPanel v-show="tab === 'settings'" ref="settings" :team="team" :roster="roster" :factors="factors" @changed="reload" />
        <TeamFundsDialog v-if="fundsAction && access[fundsAction]" ref="funds" :key="fundsAction" :action="fundsAction"
          :team="team" :factors="factors" @close="fundsAction = null" @changed="fundsChanged" />
      </div>
    </div>
    <TeamReceipts ref="receipts" :team-id="teamId" :receipt="receipt" :groups="groups" @dismiss="dismiss" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { formatTeamRole, formatTeamStatus, teamRoleColor, teamStatusColor } from '@/utils/teamFormat'
import type { TeamRequestKind } from '@/types/teams'
import AppLayout from '@/components/layout/AppLayout.vue'
import ConsoleTabs from '@/components/common/ConsoleTabs.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Avatar from '@/components/teams/Avatar.vue'
import Icon from '@/components/icons/Icon.vue'
import Select from '@/components/common/Select.vue'
import UAlert from '@/components/teams/Alert.vue'
import UBadge from '@/components/teams/Badge.vue'
import UButton from '@/components/teams/Button.vue'
import TeamLoadError from '@/components/teams/TeamLoadError.vue'
import TeamOverviewPanel from '@/components/teams/TeamOverviewPanel.vue'
import TeamRequestsPanel from '@/components/teams/TeamRequestsPanel.vue'
import TeamActivityPanel from '@/components/teams/TeamActivityPanel.vue'
import TeamUsagePanel from '@/components/teams/TeamUsagePanel.vue'
import TeamBillingPanel from '@/components/teams/workspace/TeamBillingPanel.vue'
import TeamFundsDialog from '@/components/teams/workspace/TeamFundsDialog.vue'
import TeamReceipts from '@/components/teams/workspace/TeamReceipts.vue'
import TeamSettingsPanel from '@/components/teams/workspace/TeamSettingsPanel.vue'
import TeamWorkspaceKeysPanel from '@/components/teams/workspace/TeamWorkspaceKeysPanel.vue'
import TeamWorkspaceMembersPanel from '@/components/teams/workspace/TeamWorkspaceMembersPanel.vue'
import { useTeamReceipts } from '@/components/teams/workspace/useTeamReceipts'
import { useWorkspacePanels } from '@/components/teams/workspace/useWorkspacePanels'
import { useWorkspaceTabs } from '@/components/teams/workspace/useWorkspaceTabs'
import { useWorkspaceTeam } from '@/components/teams/workspace/useWorkspaceTeam'

const { t, te } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const teamId = computed(() => {
  const raw = route.params.id
  return typeof raw === 'string' && /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : 0
})
const { team, access, loading, error, options, showSkeleton, loadDetail, reload, loadOptions, auxiliaryError,
  groups, bindable, mine, factors } = useWorkspaceTeam(() => teamId.value)
const { tabs, tab, navigate, usage, drill, metrics } = useWorkspaceTabs(team)
const { roster, overview, refreshPanels } = useWorkspacePanels(team, tab)
const { receipt, receive, dismiss, claim, claimPending } = useTeamReceipts(team)
const taskCount = computed(() => (access.value?.manager ? metrics.value?.pending_review ?? 0 : 0) + (metrics.value?.ready_to_claim ?? 0))
const viewPicker = ref<HTMLSelectElement>()
const requestLabel = computed(() => {
  const requestsTab = tabs.value.find(item => item.key === 'requests')
  return requestsTab ? `${requestsTab.label} (${taskCount.value})` : ''
})
const notices: Record<string, string> = {
  requests: NEW_FEATURE_NOTICES.teamRequests, activity: NEW_FEATURE_NOTICES.teamActivity, usage: NEW_FEATURE_NOTICES.teamReports,
}
const members = ref<InstanceType<typeof TeamWorkspaceMembersPanel>>()
const keys = ref<InstanceType<typeof TeamWorkspaceKeysPanel>>()
const billing = ref<InstanceType<typeof TeamBillingPanel>>()
const requests = ref<InstanceType<typeof TeamRequestsPanel>>()
const usagePanel = ref<InstanceType<typeof TeamUsagePanel>>()
const activity = ref<InstanceType<typeof TeamActivityPanel>>()
const receipts = ref<InstanceType<typeof TeamReceipts>>()
const settings = ref<InstanceType<typeof TeamSettingsPanel>>()
const funds = ref<InstanceType<typeof TeamFundsDialog>>()
const fundsAction = ref<'deposit' | 'withdraw' | null>(null)
const refreshing = ref(false)
const locked = computed(() => claimPending.value || !!funds.value?.depositing)
watch(teamId, () => { fundsAction.value = null; refreshing.value = false }, { flush: 'sync' })

function confirmExit() {
  if (!locked.value) return settings.value?.confirmExit() ?? true
  app.showWarning(t(claimPending.value ? 'teams.access.claimInProgress' : 'teams.billing.depositFunds.submitting'))
  return false
}
onBeforeRouteLeave(confirmExit)
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || confirmExit())

function switchTeam(next: unknown) {
  const id = Number(next)
  if (locked.value || id === teamId.value || !options.value.some(option => option.value === id)) return
  void router.push({ path: `/teams/${id}`, query: { tab: tab.value } })
}
async function openEditor(target: 'keys' | 'members') {
  const id = teamId.value
  await navigate(target)
  if (id !== teamId.value || tab.value !== target) return
  if (target === 'keys') keys.value?.create()
  else members.value?.invite()
}
async function openTasks() {
  const picker = viewPicker.value
  await navigate('requests')
  if (tab.value === 'requests' && picker === viewPicker.value) picker?.focus({ preventScroll: true })
}
async function showInvitations() {
  const panel = members.value
  await navigate('members')
  if (tab.value === 'members' && panel === members.value) panel?.showInvitations()
}
async function request(kind: TeamRequestKind) {
  const panel = requests.value
  await navigate('requests')
  if (panel === requests.value && tab.value === 'requests') panel?.request(kind)
}
function requestChanged() {
  roster.reset()
  void reload()
}
function fundsChanged() {
  fundsAction.value = null
  void reload()
  void billing.value?.refresh()
}
async function refresh() {
  if (refreshing.value || loading.value) return
  const id = teamId.value
  const currentTab = tab.value
  const before = team.value
  refreshing.value = true
  try {
    if (!await loadDetail()) return
    await nextTick()
    if (id !== teamId.value || currentTab !== tab.value || before?.my_role !== team.value?.my_role || before?.status !== team.value?.status) return
    const panels = { members, keys, billing, usage: usagePanel, activity }
    const panel = currentTab === 'overview' || currentTab === 'settings' || currentTab === 'requests' ? null : panels[currentTab].value
    await Promise.all([refreshPanels(), panel?.refresh(), requests.value?.refresh()])
  } finally {
    if (id === teamId.value) refreshing.value = false
  }
}
</script>

<style scoped>
.team-switcher { width: 10.5rem; }
@media (max-width: 639px) {
  .workspace-back { width: 48px; }
  .team-switcher:not(:lang(en)) { width: 8rem; }
}
@media (min-width: 1101px) {
  .workspace-tabs :deep(#team-workspace-tab-activity),
  .workspace-tabs:not(:has(#team-workspace-tab-activity)) :deep(#team-workspace-tab-settings) { margin-left: auto; }
}
@media (max-width: 767px) {
  .workspace-tabs { display: none; }
}
@media (min-width: 768px) and (max-width: 1100px) {
  .workspace-tabs { flex-wrap: wrap; }
  .workspace-tabs:lang(en) :deep(button[role=tab]) { padding-inline: 7px; }
  .workspace-tabs :deep(button[role=tab]) { flex: 1 0 auto; padding-inline: 10px; font-size: .9375rem; }
}
</style>
