<template>
  <section class="card card-body" data-testid="requests-panel">
    <header class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading variant="subsection" as="h2">{{ t(team.my_role === 'member' ? 'teams.overview.myTab' : 'teams.access.tab') }}</AppHeading>
        <template v-if="data">
          <Badge v-if="data.pending_review" color="warning">{{ t('teams.access.reviewCount', { count: data.pending_review }) }}</Badge>
          <Badge v-if="data.my_pending" color="warning">{{ t('teams.access.pendingCount', { count: data.my_pending }) }}</Badge>
          <Badge v-if="data.ready_to_claim" color="success">{{ t('teams.access.claimCount', { count: data.ready_to_claim }) }}</Badge>
        </template>
      </div>
      <div class="flex flex-wrap gap-2">
        <button v-if="canAskQuota" type="button" class="btn btn-secondary" data-testid="ask-quota" @click="request('quota')">{{ t('teams.access.quota') }}</button>
        <button v-if="canAskKey" type="button" class="btn btn-primary" data-testid="ask-key" @click="request('key')">{{ t('teams.access.key') }}</button>
      </div>
    </header>

    <TeamLoadError v-if="failed" :message="t('teams.access.loadFailed')" @retry="refresh" />
    <div v-else-if="loading && !data" class="grid gap-1" role="status" :aria-label="t('common.loading')"><div v-for="n in 3" :key="n" class="skeleton h-24"></div></div>
    <ul v-else-if="data?.items.length" :aria-busy="loading" class="segmented">
      <li v-for="row in data.items" :key="row.id" class="flex flex-wrap items-center gap-4 px-5 py-4" :data-testid="`request-${row.id}`">
        <Avatar :alt="row.username || String(row.user_id)" />
        <div class="min-w-0 flex-1 basis-56 break-words">
          <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong>{{ row.username || '#' + row.user_id }}</strong>
            <Badge :color="statusColor(row)">{{ t(`teams.access.${row.can_claim ? 'ready' : row.status}`) }}</Badge>
            <time class="text-sm text-muted" :datetime="row.created_at">{{ formatTeamDateTime(row.created_at) }}</time>
          </p>
          <p class="mt-1">{{ describe(row) }}</p>
          <p class="text-sm text-muted">{{ row.reason }}</p>
          <p v-if="row.review_note" class="text-sm">{{ t('teams.access.note') }} · {{ row.review_note }}</p>
          <p v-if="row.status === 'pending' || row.can_claim" class="text-sm text-muted">{{ t('teams.access.expires', { time: formatTeamDateTime(row.expires_at) }) }}</p>
        </div>
        <div v-if="row.can_review || row.can_claim || row.can_cancel" class="flex flex-wrap gap-2">
          <button v-if="row.can_cancel" type="button" class="btn btn-ghost btn-sm" @click="review(row, 'cancel')">{{ t('teams.access.cancel') }}</button>
          <button v-if="row.can_review" type="button" class="btn btn-secondary btn-sm" @click="review(row, 'reject')">{{ t('teams.access.reject') }}</button>
          <button v-if="row.can_review" type="button" class="btn btn-tonal btn-sm" data-testid="approve-request" @click="review(row, 'approve')">{{ t('teams.access.approve') }}</button>
          <button v-if="row.can_claim" type="button" class="btn btn-tonal btn-sm" data-testid="claim-request" @click="review(row, 'claim')">{{ t('teams.access.claim') }}</button>
        </div>
      </li>
    </ul>
    <EmptyState v-else :title="t('teams.access.empty')" icon="inbox" />
    <Pagination v-if="data && data.total > 10" :page="page" :page-size="size" :total="data.total"
      @update:page="p => { page = p; refresh() }" @update:page-size="s => { size = s; page = 1; refresh() }" />

    <BaseDialog :show="!!mode" :title="dialogTitle" :description="t('teams.workspace.targetTeam', { name: team.name, id: team.id })" width="narrow" @close="close">
      <form v-if="mode" id="team-access-request" class="space-y-5" @submit.prevent="submit">
        <div v-if="current" class="rounded-[22px] bg-surface-2 px-5 py-4">
          <div class="font-semibold">{{ current.username || '#' + current.user_id }} · {{ describe(current) }}</div>
          <p class="mt-1 break-words">{{ current.reason }}</p>
        </div>
        <template v-if="mode === 'quota' || mode === 'key'">
          <label v-if="mode === 'quota'" class="block">
            <span class="input-label">{{ t('teams.access.amount') }} · {{ t(`teams.members.${team.my_quota_period || 'lifetime'}`) }}</span>
            <input v-model.number="limit" type="number" step="any" min="0" required class="input w-full" data-testid="quota-request-amount" />
            <span class="input-hint block">{{ t('teams.access.aboveLimit', { limit: formatTeamUsd(team.my_quota_limit) }) }}</span>
          </label>
          <template v-else>
            <label class="block"><span class="input-label">{{ t('teams.access.name') }}</span>
              <input v-model.trim="name" type="text" class="input w-full" maxlength="100" required data-testid="request-name" />
            </label>
            <label class="block"><span class="input-label">{{ t('teams.access.group') }}</span>
              <select v-model="group" class="input w-full" required data-testid="request-group">
                <option :value="null" disabled>{{ t('teams.access.choose') }}</option>
                <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }}</option>
              </select>
            </label>
            <p v-if="!groups.length" class="input-error-text">{{ t('teams.access.noGroups') }}</p>
          </template>
          <label class="block"><span class="input-label">{{ t('teams.access.reason') }}</span>
            <textarea v-model.trim="reason" class="input w-full" maxlength="500" rows="3" required data-testid="request-reason"></textarea>
          </label>
          <p class="text-sm text-muted">{{ t('teams.access.validity') }}</p>
        </template>
        <template v-else-if="mode === 'claim'">
          <p>{{ t('teams.access.singleUse') }}</p>
          <KeyFactorVerification ref="verification" :factors="factors" :disabled="saving" />
        </template>
        <p v-else-if="mode === 'cancel'">{{ t('teams.access.cancelHint') }}</p>
        <template v-else>
          <p v-if="mode === 'approve'">{{ t(current?.kind === 'quota' ? 'teams.access.approveQuota' : 'teams.access.approveKey') }}</p>
          <label class="block"><span class="input-label">{{ t(mode === 'reject' ? 'teams.access.rejectNote' : 'teams.access.note') }}</span>
            <textarea v-model.trim="note" class="input w-full" maxlength="500" rows="3" :required="mode === 'reject'"></textarea>
          </label>
        </template>
        <p v-if="error" class="input-error-text" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="close">{{ t('common.cancel') }}</button>
        <button type="submit" form="team-access-request" class="btn btn-primary" :disabled="saving || (mode === 'key' && !group)" data-testid="confirm-request">
          {{ saving ? t('common.loading') : current ? dialogTitle : t('teams.access.submit') }}
        </button>
      </template>
    </BaseDialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { mayShowTeamAction } from '@/utils/teamPolicy'
import { teamsAPI } from '@/api/teams'
import { useAppStore } from '@/stores/app'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Pagination from '@/components/common/Pagination.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Avatar from './Avatar.vue'
import Badge from './Badge.vue'
import TeamLoadError from './TeamLoadError.vue'
import KeyFactorVerification from './KeyFactorVerification.vue'
import type { ApiKeyVerificationFactors, ApiKeyVerificationPayload } from '@/api/teamKeyVerification'
import type { TeamAccessPage, TeamAccessRequest, TeamDetail, TeamRequestAction, TeamRequestKind, TeamRequestMetrics } from '@/types/teams'
import { extractTeamErrorMessage, formatTeamDateTime, formatTeamUsd } from '@/utils/teamFormat'

const props = defineProps<{
  team: TeamDetail
  active: boolean
  groups: { id: number; name: string }[]
  factors: ApiKeyVerificationFactors | null
  claim: (id: number, verification: ApiKeyVerificationPayload) => Promise<void>
}>()
const emit = defineEmits<{ metrics: [value: TeamRequestMetrics | null]; changed: [] }>()
const { t } = useI18n()
const app = useAppStore()
const data = ref<TeamAccessPage>()
const page = ref(1)
const size = ref(10)
const loading = ref(false)
const failed = ref(false)
const saving = ref(false)
const current = ref<TeamAccessRequest | null>(null)
const mode = ref<TeamRequestAction | TeamRequestKind | 'claim' | ''>('')
const error = ref('')
const note = ref('')
const reason = ref('')
const name = ref('')
const limit = ref<string | number>('')
const group = ref<number | null>(null)
const verification = ref<InstanceType<typeof KeyFactorVerification>>()
const canAskQuota = computed(() => mayShowTeamAction(props.team, 'request_quota') && props.team.my_role !== 'owner' && props.team.my_quota_limit > 0)
const canAskKey = computed(() => !data.value?.ready_to_claim && mayShowTeamAction(props.team, 'request_key') && props.team.my_role === 'member' && !props.team.allow_member_key_creation)
const dialogTitle = computed(() => mode.value ? t(`teams.access.${mode.value}`) : '')
let seq = 0
let alive = true

function describe(row: TeamAccessRequest) {
  if (row.kind === 'quota') return [t('teams.access.quota'), t(`teams.members.${row.quota_period}`),
    formatTeamUsd(row.base_quota) + ' → ' + formatTeamUsd(row.requested_quota)].join(' · ')
  const label = props.groups.find(g => g.id === row.group_id)?.name || '#' + row.group_id
  return [t('teams.access.key'), row.key_name, label].join(' · ')
}
function statusColor(row: TeamAccessRequest) {
  if (row.status === 'pending') return 'warning'
  if (row.status === 'rejected') return 'error'
  if (row.status === 'approved' || row.status === 'claimed') return 'success'
  return 'neutral'
}
async function refresh() {
  const visit = ++seq
  loading.value = true
  failed.value = false
  try {
    const result = await teamsAPI.listAccess(props.team.id, props.active ? page.value : 1, props.active ? size.value : 1)
    if (visit !== seq) return
    data.value = result
    emit('metrics', { pending_review: result.pending_review, ready_to_claim: result.ready_to_claim, my_pending: result.my_pending })
  } catch {
    if (visit === seq) {
      failed.value = true
      emit('metrics', null)
    }
  } finally {
    if (visit === seq) loading.value = false
  }
}
function close() {
  if (saving.value) return
  mode.value = ''
  current.value = null
  error.value = ''
  verification.value?.reset()
}
function request(kind: TeamRequestKind) {
  if (saving.value || !(kind === 'key' ? canAskKey.value : canAskQuota.value)) return
  close()
  name.value = reason.value = ''
  limit.value = ''
  group.value = props.groups.length === 1 ? props.groups[0].id : null
  mode.value = kind
}
function review(row: TeamAccessRequest, action: TeamRequestAction | 'claim') {
  if (saving.value) return
  current.value = row
  note.value = error.value = ''
  mode.value = action
}
async function submit() {
  if (!mode.value || saving.value) return
  error.value = ''
  const action = mode.value
  const row = current.value
  saving.value = true
  try {
    if (action === 'key' || action === 'quota') {
      if (action === 'quota' && (!Number.isFinite(Number(limit.value)) || Number(limit.value) <= props.team.my_quota_limit)) {
        error.value = t('teams.access.aboveLimit', { limit: formatTeamUsd(props.team.my_quota_limit) })
        return
      }
      await teamsAPI.createAccess(props.team.id, {
        reason: reason.value, kind: action,
        ...(action === 'quota' ? { requested_quota: Number(limit.value) } : { key_name: name.value, group_id: group.value ?? undefined }),
      })
    } else if (!row) {
      return
    } else if (action === 'claim') {
      const payload = verification.value?.buildVerification()
      if (!payload) return
      await props.claim(row.id, payload)
    } else {
      await teamsAPI.decideAccess(props.team.id, row.id, action, note.value)
    }
    if (!alive) return
    saving.value = false
    close()
    if (action !== 'claim') app.showSuccess(t('teams.access.done'))
    page.value = 1
    emit('changed')
    await refresh()
  } catch (err) {
    verification.value?.reset()
    const code = (err as { reason?: string })?.reason
    error.value = code === 'TEAM_REQUEST_CONFLICT' ? t('teams.access.conflict') :
      code === 'TEAM_REQUEST_UNAVAILABLE' ? t('teams.access.notAvailable') : extractTeamErrorMessage(err, t('teams.access.failed'))
    if (alive && code?.startsWith('TEAM_REQUEST_')) void refresh()
  } finally {
    saving.value = false
  }
}
watch(() => props.active, active => {
  if (!active) close()
  if (active || !data.value) void refresh()
}, { immediate: true })
onBeforeUnmount(() => { seq++; alive = false })
defineExpose({ refresh, request })
</script>
