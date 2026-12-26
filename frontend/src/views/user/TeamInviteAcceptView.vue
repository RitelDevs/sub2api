<template>
  <component :is="authStore.isAuthenticated ? AppLayout : AuthLayout" v-bind="authStore.isAuthenticated ? { title: t('teams.invitePage.title') } : {}">
    <div class="invite" :class="{ 'card invite-card': authStore.isAuthenticated }">
      <AppHeading v-if="!authStore.isAuthenticated" variant="auth" as="h1">{{ t('teams.invitePage.title') }}</AppHeading>

      <div v-if="loading" class="grid gap-3" role="status" aria-busy="true" :aria-label="t('common.loading')" data-testid="invite-preview-skeleton">
        <div class="skeleton h-24 w-24 !rounded-full"></div>
        <div class="skeleton h-10 w-56"></div>
        <div class="skeleton h-40 !rounded-[26px]"></div>
      </div>

      <UAlert v-else-if="loadError" color="error" icon="i-lucide-circle-alert" :title="t('teams.invitePage.loadFailed')"
        :description="loadError === t('teams.invitePage.loadFailed') ? undefined : loadError" data-testid="invite-preview-error">
        <template #actions>
          <UButton :label="t('common.tryAgain')" @click="loadPreview" />
          <UButton v-if="authStore.isAuthenticated" to="/teams" :label="t('teams.invitePage.backToTeams')" />
        </template>
      </UAlert>

      <template v-else-if="preview">
        <UAlert v-if="!preview.valid" color="warning" icon="i-lucide-triangle-alert" :title="t('teams.invitePage.invalidTitle')"
          :description="invalidReason(preview.invalid_reason)" data-testid="invite-invalid-alert" />
        <UAlert v-else-if="preview.already_member" color="info" icon="i-lucide-check-circle-2" :title="t('teams.invitePage.alreadyMemberDescription')" data-testid="invite-already-member-alert" />
        <div data-testid="invite-preview-card">
          <div class="flex items-center gap-4">
            <UAvatar :alt="preview.team_name" :size="64" class="text-2xl" />
            <div class="min-w-0">
              <p v-if="preview.inviter_name" class="break-words text-ink-muted">{{ t('teams.invitePage.invitedYou', { name: preview.inviter_name }) }}</p>
              <AppHeading variant="page" as="h2" class="break-words !text-3xl">{{ preview.team_name }}</AppHeading>
            </div>
          </div>
          <p v-if="preview.team_description" class="mt-3 break-words text-ink-muted">{{ preview.team_description }}</p>
          <dl class="segmented mt-5">
            <div v-if="preview.valid && !preview.already_member && authStore.isAuthenticated && authStore.user" class="invite-fact">
              <dt>{{ t('teams.invitePage.account') }}</dt><dd>{{ authStore.user.email || authStore.user.username }}</dd>
            </div>
            <div class="invite-fact"><dt>{{ t('teams.members.columns.role') }}</dt><dd>{{ formatTeamRole(t, preview.role) }}</dd></div>
            <div v-if="preview.team_status !== 'active'" class="invite-fact"><dt>{{ t('common.status') }}</dt><dd>{{ formatTeamStatus(t, preview.team_status) }}</dd></div>
            <div v-if="preview.quota_period && preview.valid" class="invite-fact">
              <dt>{{ t('teams.invitePage.quota') }}</dt><dd><TeamInviteQuota :invitation="preview" /></dd>
            </div>
            <div class="invite-fact"><dt>{{ t('teams.invitePage.expiresLabel') }}</dt><dd class="tabular-nums">{{ formatTimestamp(preview.expires_at) }}</dd></div>
          </dl>
          <p v-if="preview.valid && !preview.already_member" class="mt-4 text-sm text-ink-muted">
            {{ t('teams.overview.personalSource') }}
            <span v-if="preview.invite_type === 'direct'">{{ t('teams.invitePage.directAccount') }}</span>
          </p>
        </div>

        <UAlert v-if="acceptError" color="error" icon="i-lucide-circle-alert" :title="acceptError" data-testid="invite-accept-error" />

        <div v-if="!authStore.isAuthenticated && preview.valid" class="invite-actions">
          <UButton color="primary" :to="loginRedirectTo" :label="t('teams.invitePage.signInToJoin')" data-testid="invite-signin-btn" />
          <UButton :to="registerRedirectTo" :label="t('teams.invitePage.registerToJoin')" data-testid="invite-register-btn" />
        </div>
        <div v-else-if="authStore.isAuthenticated" class="invite-actions">
          <UButton v-if="preview.already_member" color="primary" :to="`/teams/${preview.team_id}`" :label="t('teams.actions.openWorkspace')" data-testid="invite-open-team-btn" />
          <UButton v-else-if="preview.valid && previewToken === token" color="primary" :loading="accepting" :label="t('teams.invitePage.acceptAndJoin')" data-testid="accept-invite-btn" @click="handleAccept" />
          <UButton to="/teams" variant="ghost" :disabled="accepting" :label="t('teams.invitePage.backToTeams')" />
        </div>
      </template>
    </div>
  </component>
</template>

<script setup lang="ts">
import TeamInviteQuota from '@/components/teams/TeamInviteQuota.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { invalidateViewCache } from '@/utils/viewCache'
import UAlert from '@/components/teams/Alert.vue'
import UAvatar from '@/components/teams/Avatar.vue'
import UButton from '@/components/teams/Button.vue'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useTeamsStore } from '@/stores/teams'
import { teamsAPI } from '@/api/teams'
import type { TeamInvitationPreview } from '@/types/teams'
import { teamInvitationPath } from '@/utils/embedded-url'
import {
  extractTeamErrorMessage,
  formatTeamRole,
  formatTeamStatus,
} from '@/utils/teamFormat'

const { t } = useI18n()

function invalidReason(reason?: string) {
  switch (reason) {
    case 'TEAM_DISABLED': return t('teams.invitePage.disabled')
    case 'TEAM_SITE_MISMATCH':
    case 'TEAM_SUBSITE_MISMATCH': return t('teams.invitePage.otherSite')
    case 'TEAM_INVITATION_WRONG_TARGET': return t('teams.invitePage.wrongAccount')
    case 'expired':
    case 'INVITATION_EXPIRED': return t('teams.invitePage.expired')
    case 'INVITATION_ACCEPTED':
    case 'INVITATION_MAX_USES_REACHED': return t('teams.invitePage.used')
    case 'INVITATION_REVOKED':
    case 'INVITATION_DECLINED': return t('teams.invitePage.cancelled')
    default: return t('teams.invitePage.invalidDescription')
  }
}
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()
const teamsStore = useTeamsStore()

const loading = ref(true)
const accepting = ref(false)
const loadError = ref('')
const acceptError = ref('')
const preview = ref<TeamInvitationPreview | null>(null)
const previewToken = ref('')
let previewRequestSeq = 0
let visitSeq = 0
let acceptRequestSeq = 0
let isUnmounted = false

onUnmounted(() => {
  isUnmounted = true
  previewRequestSeq += 1
  visitSeq += 1
  acceptRequestSeq += 1
})

const token = computed(() => {
  const paramToken = typeof route.params.token === 'string' ? route.params.token.trim() : ''
  if (paramToken) return paramToken
  return typeof route.query.token === 'string' ? route.query.token.trim() : ''
})

const redirectTarget = computed(() => encodeURIComponent(teamInvitationPath(token.value)))

const loginRedirectTo = computed(() => `/login?redirect=${redirectTarget.value}`)
const registerRedirectTo = computed(() => `/register?redirect=${redirectTarget.value}`)

async function loadPreview(): Promise<void> {
  const targetToken = token.value
  const reqSeq = ++previewRequestSeq
  preview.value = null
  previewToken.value = ''
  acceptError.value = ''
  if (!targetToken) {
    loading.value = false
    loadError.value = t('teams.invitePage.missingToken')
    return
  }
  loading.value = true
  loadError.value = ''
  try {
    const result = await teamsAPI.getInvitationPreview(targetToken)
    if (reqSeq !== previewRequestSeq || token.value !== targetToken) return
    preview.value = result
    previewToken.value = targetToken
  } catch (err) {
    if (reqSeq !== previewRequestSeq || token.value !== targetToken) return
    loadError.value = extractTeamErrorMessage(err, t('teams.invitePage.loadFailed'))
  } finally {
    if (reqSeq === previewRequestSeq) {
      loading.value = false
    }
  }
}

async function handleAccept(): Promise<void> {
  const targetToken = token.value
  if (!authStore.isAuthenticated || !targetToken || accepting.value || !preview.value?.valid || preview.value.already_member || previewToken.value !== targetToken) return
  const visit = visitSeq
  const acceptSeq = ++acceptRequestSeq
  const isVisitCurrent = () => !isUnmounted && visit === visitSeq && token.value === targetToken
  accepting.value = true
  acceptError.value = ''
  try {
    const member = await teamsAPI.acceptInvitationByToken(targetToken)
    invalidateViewCache('user:teams')
    await Promise.allSettled([teamsStore.fetchMyTeams(true), teamsStore.fetchMyInvitations()])
    if (!isVisitCurrent()) return
    appStore.showSuccess(t('teams.invitePage.joinedSuccess'))
    teamsStore.setActiveTeamId(member.team_id)
    await router.push(`/teams/${member.team_id}`)
  } catch (err) {
    if (!isVisitCurrent()) return
    const msg = extractTeamErrorMessage(err, t('teams.invitePage.acceptFailed'))
    acceptError.value = msg
    appStore.showError(msg)
  } finally {
    if (acceptSeq === acceptRequestSeq) {
      accepting.value = false
    }
  }
}

watch(
  [token, () => authStore.user?.id],
  () => {
    visitSeq += 1
    acceptRequestSeq += 1
    accepting.value = false
    void loadPreview()
  },
  { immediate: true },
)
</script>

<style scoped>
.invite { display: grid; min-width: 0; gap: 18px; }
.invite-card { max-width: 640px; margin-inline: auto; padding: 30px 32px; }
.invite-fact { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 20px; padding: 12px 16px; }
.invite-fact dt { color: var(--ritel-muted); }
.invite-fact dd { font-weight: 600; overflow-wrap: anywhere; }
.invite-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.invite-actions > * { flex: 1 1 170px; white-space: normal; }
@media (max-width: 767px) { .invite-card { padding: 24px 20px; } }
</style>
