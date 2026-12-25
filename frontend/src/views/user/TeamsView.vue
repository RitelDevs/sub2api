<template>
  <AppLayout :title="t('teams.title')">
    <template #actions>
      <UButton icon="i-lucide-refresh-cw" :loading="loading" :title="t('common.refresh')" :aria-label="t('common.refresh')" data-testid="teams-refresh-btn" @click="loadAll(true)" />
      <UButton color="primary" icon="i-lucide-plus" :label="t('teams.actions.createTeam')" data-testid="create-team-btn" @click="openCreateDialog" />
    </template>

    <div class="open-page">
      <div v-if="showSkeleton" class="teams-grid" role="status" aria-busy="true" :aria-label="t('common.loading')" data-testid="teams-skeleton">
        <div v-for="n in 3" :key="n" class="skeleton h-60 !rounded-[36px]"></div>
      </div>
      <div v-else-if="loading && !loaded" class="min-h-48" aria-busy="true" />

      <template v-else>
        <UAlert v-if="teamsLoadError" color="error" icon="i-lucide-circle-alert" :title="t('teams.states.loadFailed')" :description="teamsLoadError" data-testid="teams-error-alert">
          <template #actions>
            <UButton size="sm" :label="t('common.tryAgain')" data-testid="teams-retry-btn" @click="loadAll(true)" />
          </template>
        </UAlert>
        <UAlert v-if="invitesLoadError" color="error" icon="i-lucide-circle-alert" :title="t('teams.invitations.loadFailed')" :description="invitesLoadError" data-testid="teams-invitations-error-alert">
          <template #actions>
            <UButton size="sm" :label="t('common.tryAgain')" data-testid="teams-invitations-retry-btn" @click="retryInvitations" />
          </template>
        </UAlert>

        <ul v-if="pendingInvitations.length" class="grid gap-1" :aria-label="t('teams.invitationsInbox.title')" data-testid="pending-invitations-section">
          <li v-for="inv in pendingInvitations" :key="inv.id" class="team-invite card-tone-orange" :data-testid="`pending-invite-${inv.id}`">
            <BrandShape shape="heart" tone="orange" :size="52"><Icon name="mail" size="md" aria-hidden="true" /></BrandShape>
            <div class="min-w-0 flex-1 basis-52">
              <p class="break-words font-semibold">
                {{ t('teams.invitationsInbox.joinAs', { team: inv.team_name || t('teams.fallbackName', { id: inv.team_id }), role: formatTeamRole(t, inv.role, te) }) }}
              </p>
              <p class="break-words text-sm">
                {{ t('teams.invitationsInbox.invitedBy', { name: inv.inviter_name || `#${inv.inviter_user_id}` }) }} · {{ t('teams.invitationsInbox.expiresAt', { time: formatTeamDateTime(inv.expires_at) }) }}
              </p>
            </div>
            <div class="flex shrink-0 flex-wrap gap-2">
              <UButton variant="ghost" :loading="inviteBusyId === inv.id && inviteBusyAction === 'decline'" :disabled="inviteBusyId === inv.id"
                :label="t('teams.invitationsInbox.decline')" :data-testid="`decline-invite-${inv.id}`" @click="handleDeclineInvitation(inv)" />
              <UButton class="team-invite-accept" :loading="inviteBusyId === inv.id && inviteBusyAction === 'accept'" :disabled="inviteBusyId === inv.id"
                :label="t('teams.invitationsInbox.accept')" :data-testid="`accept-invite-${inv.id}`" @click="handleAcceptInvitation(inv)" />
            </div>
          </li>
        </ul>

        <div v-if="!myTeams.length && !teamsLoadError" class="card" data-testid="teams-empty-state">
          <EmptyState icon="users" shape="clover" tone="blue" :title="t('teams.empty.title')" :description="t('teams.empty.description')"
            :action-text="t('teams.actions.createTeam')" @action="openCreateDialog" />
        </div>

        <template v-else-if="myTeams.length">
          <p v-if="destination" class="px-1 text-ink-muted">{{ t('teams.workspace.selectTeam') }}</p>
          <div class="teams-grid">
            <article v-for="team in myTeams" :key="team.id" class="min-w-0" :data-testid="`team-card-${team.id}`">
              <router-link class="team-card" :to="teamLink(team)" :data-testid="`open-team-${team.id}`" @click="teamsStore.setActiveTeamId(team.id)">
                <span class="flex min-w-0 items-center gap-4">
                  <UAvatar :alt="team.name" :size="56" class="text-xl" />
                  <span class="min-w-0 flex-1">
                    <AppHeading variant="section" as="h2" class="truncate" :title="team.name">{{ team.name }}</AppHeading>
                    <span v-if="team.description" class="block truncate text-ink-muted">{{ team.description }}</span>
                  </span>
                </span>
                <span class="mt-auto block pt-7">
                  <span class="block text-ink-muted">{{ t(hasBalance(team) ? 'teams.cards.balance' : 'teams.cards.myQuota') }}</span>
                  <span class="ritel-number-display block truncate text-4xl">{{ formatTeamUsd(hasBalance(team) ? team.balance : team.my_quota_used, 2) }}</span>
                  <span v-if="!hasBalance(team)" class="mt-3 grid gap-2">
                    <QuotaBar v-if="team.my_quota_limit > 0" :value="team.my_quota_used / team.my_quota_limit * 100" :label="t('teams.cards.myQuota')"
                      :tone="team.my_quota_used >= team.my_quota_limit * .8 ? 'orange' : 'primary'" />
                    <span class="text-sm tabular-nums text-ink-muted">/ {{ team.my_quota_limit > 0 ? formatTeamUsd(team.my_quota_limit, 2) : t('teams.common.unlimited') }}</span>
                  </span>
                </span>
                <span class="mt-5 flex flex-wrap items-center gap-2">
                  <UBadge :color="teamRoleColor(team.my_role)">{{ formatTeamRole(t, team.my_role, te) }}</UBadge>
                  <UBadge v-if="team.status !== 'active'" :color="teamStatusColor(team.status)">{{ formatTeamStatus(t, team.status, te) }}</UBadge>
                  <span class="ml-auto inline-flex items-center gap-1.5 tabular-nums" :title="t('teams.cards.members')">
                    <span class="sr-only">{{ t('teams.cards.members') }}</span><Icon name="users" size="sm" aria-hidden="true" />{{ team.member_count }}
                  </span>
                </span>
              </router-link>
            </article>
          </div>
        </template>
      </template>
    </div>

    <BaseDialog :show="createDialogOpen" :title="t('teams.createDialog.title')" @close="closeCreateDialog">
      <form id="create-team-form" class="space-y-5" data-testid="create-team-form" @submit.prevent="handleCreateTeam">
        <UFormField :label="t('teams.fields.name')" required :error="createNameError">
          <UInput v-model.trim="createForm.name" maxlength="100" required :placeholder="t('teams.createDialog.namePlaceholder')" data-testid="create-team-name-input" />
        </UFormField>
        <UFormField :label="t('teams.fields.description')">
          <UTextarea v-model.trim="createForm.description" class="!min-h-0" rows="2" maxlength="1000" :placeholder="t('teams.createDialog.descriptionPlaceholder')" data-testid="create-team-desc-input" />
        </UFormField>
        <div class="grid grid-cols-2 gap-4">
          <UFormField :label="t('teams.fields.maxMembers')">
            <UInput v-model.number="createForm.max_members" type="number" min="1" max="10000" step="1" data-testid="create-team-max-members-input" />
          </UFormField>
          <UFormField :label="t('teams.fields.maxApiKeys')">
            <UInput v-model.number="createForm.max_api_keys" type="number" min="1" max="10000" step="1" data-testid="create-team-max-keys-input" />
          </UFormField>
          <UFormField :label="t('teams.fields.dailyLimitUsd')">
            <UInput v-model.number="createForm.daily_limit_usd" type="number" min="0" step="any" :placeholder="t('teams.common.unlimited')" data-testid="create-team-daily-limit-input" />
          </UFormField>
          <UFormField :label="t('teams.fields.monthlyLimitUsd')">
            <UInput v-model.number="createForm.monthly_limit_usd" type="number" min="0" step="any" :placeholder="t('teams.common.unlimited')" data-testid="create-team-monthly-limit-input" />
          </UFormField>
        </div>
        <USwitch v-model="createForm.allow_member_key_creation" :label="t('teams.fields.allowMemberKeyCreation')" data-testid="create-team-allow-member-keys-switch" />
      </form>
      <template #footer>
        <UButton :label="t('common.cancel')" @click="closeCreateDialog" />
        <UButton type="submit" form="create-team-form" color="primary" :loading="creating" :label="t('teams.createDialog.submit')" data-testid="create-team-submit-btn" />
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import UAlert from '@/components/teams/Alert.vue'
import UBadge from '@/components/teams/Badge.vue'
import UButton from '@/components/teams/Button.vue'
import UFormField from '@/components/teams/FormField.vue'
import UAvatar from '@/components/teams/Avatar.vue'
import UInput from '@/components/teams/Input.vue'
import USwitch from '@/components/teams/Switch.vue'
import UTextarea from '@/components/teams/Textarea.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import Icon from '@/components/icons/Icon.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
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
import type { CreateTeamRequest, TeamInvitation, TeamSummary } from '@/types/teams'
import {
  extractTeamErrorMessage,
  formatTeamDateTime,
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

const createDialogOpen = ref(false)
const creating = ref(false)
const createAttempted = ref(false)
const createForm = reactive<{
  name: string
  description: string
  max_members: string | number
  max_api_keys: string | number
  daily_limit_usd: string | number
  monthly_limit_usd: string | number
  allow_member_key_creation: boolean
}>({
  name: '',
  description: '',
  max_members: '20',
  max_api_keys: '50',
  daily_limit_usd: '',
  monthly_limit_usd: '',
  allow_member_key_creation: true,
})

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

const hasBalance = (team: TeamSummary) => team.balance !== undefined && team.balance !== null
function teamLink(team: TeamSummary) {
  const path = `/teams/${team.id}`
  return destination.value && (destination.value !== 'keys' || team.status === 'active') ? { path, query: { tab: destination.value } } : path
}

const createNameError = computed(() => {
  if (!createAttempted.value) return undefined
  if (!createForm.name.trim()) return t('teams.validation.nameRequired')
  return undefined
})

async function loadAll(force = false, silent = false): Promise<void> {
  const isSilent = silent === true
  const cacheGen = getViewCacheGeneration()
  if (!isSilent) {
    loading.value = true
  }
  teamsLoadError.value = ''
  invitesLoadError.value = ''
  try {
    const [teamsRes, invitesRes] = await Promise.allSettled([
      teamsStore.fetchMyTeams(force),
      teamsStore.fetchMyInvitations(),
    ])
    if (!isViewCacheGenerationCurrent(cacheGen)) return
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
      const nextTeams = Array.isArray(teamsRes.value) ? teamsRes.value : teamsStore.myTeams
      const nextInvites = invitesRes.status === 'fulfilled'
        ? (Array.isArray(invitesRes.value) ? invitesRes.value : teamsStore.pendingInvites)
        : (warmTeamsSnapshot.value?.invitations ?? teamsStore.pendingInvites)
      setViewCache(
        TEAMS_LIST_CACHE_KEY,
        { teams: [...nextTeams], invitations: [...nextInvites] },
        { generation: cacheGen },
      )
      if (invitesRes.status === 'fulfilled') {
        warmTeamsSnapshot.value = null
      }
    }
  } finally {
    loading.value = false
  }
}

async function retryInvitations(): Promise<void> {
  invitesLoadError.value = ''
  try {
    await teamsStore.fetchMyInvitations()
  } catch (err) {
    invitesLoadError.value = extractTeamErrorMessage(err, t('teams.invitations.loadFailed'))
  }
}

function openCreateDialog(): void {
  createAttempted.value = false
  createForm.name = ''
  createForm.description = ''
  createForm.max_members = '20'
  createForm.max_api_keys = '50'
  createForm.daily_limit_usd = ''
  createForm.monthly_limit_usd = ''
  createForm.allow_member_key_creation = true
  createDialogOpen.value = true
}

function closeCreateDialog(): void {
  if (creating.value) return
  createDialogOpen.value = false
}

function parsePositiveInt(raw: string | number): number | undefined {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return undefined
  const num = Number.parseInt(trimmed, 10)
  return Number.isFinite(num) && num > 0 ? num : undefined
}

function parseOptionalNonNegativeFloat(raw: string | number): number | undefined {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return undefined
  const num = Number.parseFloat(trimmed)
  return Number.isFinite(num) && num >= 0 ? num : undefined
}

async function handleCreateTeam(): Promise<void> {
  createAttempted.value = true
  const name = createForm.name.trim()
  if (!name) return

  creating.value = true
  try {
    const payload: CreateTeamRequest = {
      name,
      description: createForm.description.trim() || undefined,
      max_members: parsePositiveInt(createForm.max_members),
      max_api_keys: parsePositiveInt(createForm.max_api_keys),
      daily_limit_usd: parseOptionalNonNegativeFloat(createForm.daily_limit_usd),
      monthly_limit_usd: parseOptionalNonNegativeFloat(createForm.monthly_limit_usd),
      allow_member_key_creation: createForm.allow_member_key_creation,
    }
    const created = await teamsAPI.createTeam(payload)
    warmTeamsSnapshot.value = null
    invalidateViewCache('user:teams')
    createDialogOpen.value = false
    appStore.showSuccess(t('teams.messages.created'))
    teamsStore.setActiveTeamId(created.id)
    try {
      await teamsStore.fetchMyTeams(true)
    } catch (refreshErr) {
      appStore.showError(extractTeamErrorMessage(refreshErr, t('teams.states.loadFailed')))
    }
    await router.push(`/teams/${created.id}`)
  } catch (err) {
    appStore.showError(extractTeamErrorMessage(err, t('teams.messages.createFailed')))
  } finally {
    creating.value = false
  }
}

async function handleAcceptInvitation(inv: TeamInvitation): Promise<void> {
  if (inviteBusyId.value !== null) return
  inviteBusyId.value = inv.id
  inviteBusyAction.value = 'accept'
  try {
    const member = await teamsAPI.acceptInvitationById(inv.id)
    warmTeamsSnapshot.value = null
    invalidateViewCache('user:teams')
    appStore.showSuccess(t('teams.invitationsInbox.accepted'))
    teamsStore.setActiveTeamId(member.team_id)
    await Promise.allSettled([
      teamsStore.fetchMyTeams(true).catch((refreshErr) => {
        appStore.showError(extractTeamErrorMessage(refreshErr, t('teams.states.loadFailed')))
      }),
      teamsStore.fetchMyInvitations().catch(() => {}),
    ])
    await router.push(`/teams/${member.team_id}`)
  } catch (err) {
    appStore.showError(extractTeamErrorMessage(err, t('teams.invitationsInbox.acceptFailed')))
  } finally {
    inviteBusyId.value = null
    inviteBusyAction.value = null
  }
}

async function handleDeclineInvitation(inv: TeamInvitation): Promise<void> {
  if (inviteBusyId.value !== null) return
  inviteBusyId.value = inv.id
  inviteBusyAction.value = 'decline'
  try {
    await teamsAPI.declineInvitation(inv.id)
    warmTeamsSnapshot.value = null
    invalidateViewCache('user:teams')
    if (typeof teamsStore.removeInvitation === 'function') {
      teamsStore.removeInvitation(inv.id)
    } else {
      const idx = teamsStore.pendingInvites.findIndex((item) => item.id === inv.id)
      if (idx >= 0) teamsStore.pendingInvites.splice(idx, 1)
    }
    appStore.showSuccess(t('teams.invitationsInbox.declined'))
    try {
      await teamsStore.fetchMyInvitations()
      invitesLoadError.value = ''
    } catch (refreshErr) {
      const msg = extractTeamErrorMessage(refreshErr, t('teams.invitations.loadFailed'))
      invitesLoadError.value = msg
      appStore.showError(msg)
    }
  } catch (err) {
    appStore.showError(extractTeamErrorMessage(err, t('teams.invitationsInbox.declineFailed')))
  } finally {
    inviteBusyId.value = null
    inviteBusyAction.value = null
  }
}

onMounted(() => {
  void loadAll(true, hasWarmTeams)
})
</script>

<style scoped>
.teams-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: var(--ritel-gap); }
.team-card { display: flex; height: 100%; min-height: 264px; flex-direction: column; padding: 26px 28px; border-radius: var(--ritel-radius-card); background: var(--ritel-surface-1); transition: background-color var(--ritel-duration-fx); }
.team-invite { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; padding: 14px 16px 14px 20px; border-radius: 34px; }
.team-invite :deep(.btn-ghost) { color: inherit; }
.team-invite :deep(.team-invite-accept) { background: var(--ritel-orange-mid); color: var(--ritel-on-orange-container); }
@media (hover: hover) {
  .team-card:hover { background: var(--ritel-surface-2); }
  .team-card:hover :deep(.brand-shape) { transform: rotate(24deg); }
}
@media (max-width: 767px) { .team-card { min-height: 0; padding: 22px; border-radius: 28px; } }
</style>
