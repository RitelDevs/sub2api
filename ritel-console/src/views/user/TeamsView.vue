<template>
  <AppLayout :title="t('teams.title')">
    <template #actions>
      <RefreshButton :spinning="loading" :disabled="loading" data-testid="teams-refresh-btn" @click="loadAll()" />
      <UButton v-if="!empty" class="entry-action" icon="i-lucide-link" :label="t('teams.invitePage.acceptAndJoin')" data-testid="join-team-btn" @click="entry = 'join'" />
      <UButton class="entry-action" color="primary" icon="i-lucide-plus" :label="t('teams.actions.createTeam')" data-testid="create-team-btn" @click="entry = 'create'" />
    </template>

    <div class="open-page">
      <div v-if="showSkeleton" class="segmented" role="status" aria-busy="true" :aria-label="t('common.loading')" data-testid="teams-skeleton">
        <div v-for="n in 3" :key="n" class="skeleton h-28"></div>
      </div>
      <div v-else-if="loading && !loaded" class="min-h-48" aria-busy="true" />
      <template v-else>
        <UAlert v-if="teamsLoadError" color="error" icon="i-lucide-circle-alert" :title="t('teams.states.loadFailed')" :description="teamsLoadError" data-testid="teams-error-alert">
          <template #actions><UButton :label="t('common.tryAgain')" data-testid="teams-retry-btn" @click="loadAll()" /></template>
        </UAlert>
        <UAlert v-if="invitesLoadError" color="error" icon="i-lucide-circle-alert" :title="t('teams.invitations.loadFailed')" :description="invitesLoadError" data-testid="teams-invitations-error-alert">
          <template #actions><UButton :label="t('common.tryAgain')" data-testid="teams-invitations-retry-btn" @click="refreshInvitations" /></template>
        </UAlert>

        <section v-if="pendingInvitations.length" class="card card-body card-tone-orange" aria-labelledby="team-inbox" data-testid="pending-invitations-section">
          <AppHeading id="team-inbox" as="h2" variant="subsection">{{ t('teams.invitationsInbox.title') }} · {{ pendingInvitations.length }}</AppHeading>
          <ul class="mt-3 grid gap-5">
            <li v-for="inv in pendingInvitations" :key="inv.id" class="team-invite" :data-testid="`pending-invite-${inv.id}`">
              <BrandShape shape="heart" tone="orange" :size="52"><Icon name="mail" size="md" aria-hidden="true" /></BrandShape>
              <div class="min-w-0 flex-1 basis-40 break-words">
                <p class="font-semibold">{{ t('teams.invitationsInbox.joinAs', { team: inv.team_name || t('teams.fallbackName', { id: inv.team_id }), role: formatTeamRole(t, inv.role, te) }) }}</p>
                <p class="text-sm">{{ t('teams.invitationsInbox.invitedBy', { name: inv.inviter_name || `#${inv.inviter_user_id}` }) }} · {{ t('teams.invitationsInbox.expiresAt', { time: formatTimestamp(inv.expires_at) }) }}</p>
                <p v-if="inv.quota_period || inv.quota_limit || inv.allowed_group_ids?.length" class="text-sm">{{ t('teams.invitePage.quota') }} · <TeamInviteQuota :invitation="inv" /></p>
              </div>
              <div class="ml-auto flex flex-wrap gap-2">
                <UButton variant="ghost" :loading="inviteBusyId === inv.id && inviteBusyAction === 'decline'" :disabled="inviteBusyId !== null"
                  :label="t('teams.invitationsInbox.decline')" :data-testid="`decline-invite-${inv.id}`" @click="respond(inv, 'decline')" />
                <UButton class="team-invite-accept" :loading="inviteBusyId === inv.id && inviteBusyAction === 'accept'" :disabled="inviteBusyId !== null"
                  :label="t('teams.invitePage.acceptAndJoin')" :data-testid="`accept-invite-${inv.id}`" @click="respond(inv, 'accept')" />
              </div>
            </li>
          </ul>
        </section>

        <EmptyState v-if="empty" class="card" data-testid="teams-empty-state"
          icon="users" shape="clover" tone="blue" :title="t('teams.empty.title')" :description="t('teams.empty.description')">
          <template #action>
            <UButton icon="i-lucide-link" :label="t('teams.join.withLink')" data-testid="join-team-btn" @click="entry = 'join'" />
          </template>
        </EmptyState>
        <section v-if="myTeams.length" aria-labelledby="my-teams">
          <AppHeading id="my-teams" as="h2" class="mb-3 mt-2 px-3">{{ destination ? t('teams.workspace.selectTeam') : t('teams.cards.title') }} · {{ myTeams.length }}</AppHeading>
          <ul class="segmented">
            <li v-for="team in myTeams" :key="team.id" class="team-row is-interactive" :data-testid="`team-card-${team.id}`">
              <router-link class="team-main" :to="teamLink(team)" :data-testid="`open-team-${team.id}`" @click="teamsStore.setActiveTeamId(team.id)">
                <UAvatar :alt="team.name" :size="52" class="text-xl" />
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <AppHeading variant="subsection" as="h3">{{ team.name }}</AppHeading>
                    <UBadge :color="teamRoleColor(team.my_role)">{{ formatTeamRole(t, team.my_role, te) }}</UBadge>
                    <UBadge v-if="team.status !== 'active'" :color="teamStatusColor(team.status)">{{ formatTeamStatus(t, team.status, te) }}</UBadge>
                  </div>
                  <p class="mt-1 truncate text-sm text-ink-muted" :title="team.description">
                    {{ t('teams.cards.memberCount', { count: team.member_count }) }}<template v-if="team.description"> · {{ team.description }}</template>
                  </p>
                </div>
                <div class="team-amount">
                  <span class="text-sm text-ink-muted">{{ t(team.balance != null ? 'teams.cards.balance' : 'teams.cards.used') }}</span>
                  <div class="flex flex-wrap items-baseline gap-x-2">
                    <span class="ritel-number-display break-all text-2xl">{{ formatTeamUsd(team.balance ?? team.my_quota_used) }}</span>
                    <span v-if="team.balance == null" class="text-sm tabular-nums text-ink-muted">/ {{ team.my_quota_limit > 0 ? formatTeamUsd(team.my_quota_limit) : t('teams.common.unlimited') }}</span>
                  </div>
                  <QuotaBar v-if="team.balance == null && team.my_quota_limit > 0" class="mt-2" :value="team.my_quota_used / team.my_quota_limit * 100"
                    :label="t('teams.cards.myQuota')" :tone="team.my_quota_used >= team.my_quota_limit * .8 ? 'orange' : 'primary'" />
                </div>
              </router-link>
              <router-link class="btn btn-ghost btn-sm team-link" :aria-label="`${team.name} · ${shortcutLabel(team)}`" :to="shortcut(team)" @click="teamsStore.setActiveTeamId(team.id)">
                {{ shortcutLabel(team) }} <Icon name="arrowRight" size="sm" aria-hidden="true" />
              </router-link>
            </li>
          </ul>
        </section>
      </template>
    </div>
    <DialogLoadError v-if="entry && retry" @retry="retry" @close="entry = null" />
    <TeamEntryDialog v-if="entry" :key="entry" :mode="entry" @created="enterTeam" @close="entry = null" />
  </AppLayout>
</template>

<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TeamInviteQuota from '@/components/teams/TeamInviteQuota.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import UAlert from '@/components/teams/Alert.vue'
import UBadge from '@/components/teams/Badge.vue'
import UButton from '@/components/teams/Button.vue'
import UAvatar from '@/components/teams/Avatar.vue'
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { useAppStore } from '@/stores/app'
import { useTeamsStore } from '@/stores/teams'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import {
  getViewCache,
  getViewCacheGeneration,
  invalidateViewCache,
  isViewCacheGenerationCurrent,
  setViewCache,
} from '@/utils/viewCache'
import { teamsAPI } from '@/api/teams'
import type { TeamInvitation, TeamSummary } from '@/types/teams'
import {
  extractTeamErrorMessage,
  formatTeamRole,
  formatTeamStatus,
  formatTeamUsd,
  teamRoleColor,
  teamStatusColor,
} from '@/utils/teamFormat'

const { t, te } = useI18n()
const router = useRouter()
const route = useRoute()
const destination = computed(() => route.query.tab === 'keys' || route.query.tab === 'usage' ? route.query.tab : null)
const appStore = useAppStore()
const teamsStore = useTeamsStore()

interface CachedTeamsList {
  teams: TeamSummary[]
  invitations: TeamInvitation[]
}

const TEAMS_LIST_CACHE_KEY = 'user:teams:list'
const cachedTeamsList = getViewCache<CachedTeamsList>(TEAMS_LIST_CACHE_KEY)
const warmTeamsSnapshot = ref<CachedTeamsList | null>(cachedTeamsList ?? null)
const storeTeamsSynced = ref(false)
const storeInvitesSynced = ref(false)
const hasWarmTeams = cachedTeamsList !== undefined || teamsStore.myTeams.length > 0

const loading = ref(!hasWarmTeams)
const loaded = ref(hasWarmTeams)
const showSkeleton = useDelayedLoading(loading, {
  delayMs: 180,
  hasData: () => loaded.value,
})
const teamsLoadError = ref('')
const invitesLoadError = ref('')

const inviteBusyId = ref<number | null>(null)
const inviteBusyAction = ref<'accept' | 'decline' | null>(null)

const entry = ref<'create' | 'join' | null>(null)
const { lazy, retry } = useTaskDialogs()
const TeamEntryDialog = lazy(() => import('@/components/teams/TeamEntryDialog.vue'))

const myTeams = computed(() =>
  storeTeamsSynced.value || teamsStore.myTeams.length > 0
    ? teamsStore.myTeams
    : (warmTeamsSnapshot.value?.teams ?? []),
)
const pendingInvitations = computed(() =>
  (storeInvitesSynced.value || teamsStore.pendingInvites.length > 0
    ? teamsStore.pendingInvites
    : (warmTeamsSnapshot.value?.invitations ?? [])
  ).filter((inv) => inv.status === 'pending'),
)

const empty = computed(() => loaded.value && !myTeams.value.length && !pendingInvitations.value.length && !teamsLoadError.value)

function teamLink(team: TeamSummary) {
  const path = `/teams/${team.id}`
  return destination.value && (destination.value !== 'keys' || team.status === 'active') ? { path, query: { tab: destination.value } } : path
}
function shortcut(team: TeamSummary) {
  if (destination.value || team.status !== 'active') return teamLink(team)
  return { path: `/teams/${team.id}`, query: { tab: team.my_role === 'member' ? 'keys' : 'members' } }
}
function shortcutLabel(team: TeamSummary) {
  if (destination.value === 'usage') return t('teams.overview.viewUsage')
  if (team.status !== 'active') return t('teams.actions.openWorkspace')
  if (destination.value === 'keys') return t('teams.tabs.keys')
  return t(team.my_role === 'member' ? 'teams.overview.myKeysTab' : 'teams.cards.manage')
}

let revision = 0
let disposed = false
onScopeDispose(() => { disposed = true; revision++ })
async function loadAll(silent = false) {
  const request = ++revision
  const cacheGen = getViewCacheGeneration()
  if (!silent) loading.value = true
  teamsLoadError.value = ''
  invitesLoadError.value = ''
  try {
    const [teamsRes, invitesRes] = await Promise.allSettled([
      teamsStore.fetchMyTeams(true),
      teamsStore.fetchMyInvitations(),
    ])
    if (request !== revision || !isViewCacheGenerationCurrent(cacheGen)) return
    if (teamsRes.status === 'rejected') {
      teamsLoadError.value = extractTeamErrorMessage(teamsRes.reason, t('teams.states.loadFailed'))
    } else {
      storeTeamsSynced.value = true
      loaded.value = true
    }
    if (invitesRes.status === 'rejected') {
      invitesLoadError.value = extractTeamErrorMessage(invitesRes.reason, t('teams.invitations.loadFailed'))
    } else {
      storeInvitesSynced.value = true
    }
    if (teamsRes.status === 'fulfilled') {
      setViewCache(TEAMS_LIST_CACHE_KEY, {
        teams: [...teamsRes.value],
        invitations: [...pendingInvitations.value],
      }, { generation: cacheGen })
      if (invitesRes.status === 'fulfilled') warmTeamsSnapshot.value = null
    }
  } finally {
    if (request === revision) loading.value = false
  }
}

function invalidateList() {
  revision++
  loading.value = false
  warmTeamsSnapshot.value = null
  invalidateViewCache('user:teams')
}

async function refreshInvitations() {
  try {
    await teamsStore.fetchMyInvitations()
    storeInvitesSynced.value = true
    invitesLoadError.value = ''
    invalidateViewCache(TEAMS_LIST_CACHE_KEY)
  } catch (err) {
    invitesLoadError.value = extractTeamErrorMessage(err, t('teams.invitations.loadFailed'))
  }
}

async function enterTeam(id: number, invitation?: TeamInvitation) {
  entry.value = null
  invalidateList()
  if (invitation) teamsStore.removeInvitation(invitation.id)
  const generation = getViewCacheGeneration()
  const [teams] = await Promise.allSettled([
    teamsStore.fetchMyTeams(true),
    invitation ? refreshInvitations() : undefined,
  ])
  if (disposed || !isViewCacheGenerationCurrent(generation)) return
  if (teams.status === 'rejected') appStore.showError(extractTeamErrorMessage(teams.reason, t('teams.states.loadFailed')))
  // A list read just after the write may not include the new membership yet.
  teamsStore.setActiveTeamId(id)
  await router.push({ path: `/teams/${id}`, query: destination.value ? { tab: destination.value } : {} })
}

async function respond(inv: TeamInvitation, action: 'accept' | 'decline') {
  if (inviteBusyId.value !== null) return
  const generation = getViewCacheGeneration()
  inviteBusyId.value = inv.id
  inviteBusyAction.value = action
  try {
    if (action === 'accept') {
      const member = await teamsAPI.acceptInvitationById(inv.id)
      if (!isViewCacheGenerationCurrent(generation)) return
      appStore.showSuccess(t('teams.invitationsInbox.accepted'))
      await enterTeam(member.team_id, inv)
    } else {
      await teamsAPI.declineInvitation(inv.id)
      if (!isViewCacheGenerationCurrent(generation)) return
      invalidateList()
      teamsStore.removeInvitation(inv.id)
      appStore.showSuccess(t('teams.invitationsInbox.declined'))
      await refreshInvitations()
    }
  } catch (err) {
    appStore.showError(extractTeamErrorMessage(err, t(`teams.invitationsInbox.${action}Failed`)))
  } finally {
    inviteBusyId.value = null
    inviteBusyAction.value = null
  }
}

onMounted(() => {
  void loadAll(hasWarmTeams)
})
</script>

<style scoped>
.team-invite { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; }
.team-invite :deep(.btn-ghost) { color: inherit; }
.team-invite .team-invite-accept { background: var(--ritel-orange-mid); color: var(--ritel-on-orange-container); }
.team-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(160px, auto); align-items: center; gap: 16px; padding-right: 18px; }
.team-main { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(180px, 28%); align-items: center; gap: 16px; padding: 20px 24px; border-radius: inherit; }
.team-link { justify-self: end; min-height: 44px; white-space: normal; }
@media (max-width: 767px) {
  .team-row { grid-template-columns: minmax(0, 1fr) 42%; gap: 0; padding: 0; }
  .team-main { grid-area: 1 / 1 / 3 / -1; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: subgrid; padding: 18px; gap: 12px; }
  .team-amount { grid-column: 1 / -1; width: 55%; }
  .team-link { grid-area: 2 / 2; margin: 6px 6px 18px 0; padding-inline: 10px; align-self: center; }
}
@media (max-width: 380px) {
  .entry-action :deep(svg) { display: none; }
  .entry-action { font-size: .9375rem; }
}
</style>
