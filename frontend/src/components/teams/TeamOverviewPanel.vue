<template>
  <section class="team-overview" data-testid="team-panel-overview">
    <article class="team-wallet card-tone-primary">
      <BrandShape shape="cookie12" class="team-wallet-mark" :size="220" aria-hidden="true" />
      <p class="font-semibold">{{ t(manager ? 'teams.overview.balanceLabel' : 'teams.overview.remaining') }}</p>
      <p class="ritel-number-display team-wallet-value" data-testid="kpi-team-balance">
        {{ manager ? money(team.balance) : personal.remaining == null ? t('teams.common.unlimited') : money(personal.remaining) }}
      </p>
      <p v-if="!manager">{{ t('teams.overview.personalSource') }}</p>
      <p v-else-if="team.frozen_balance">{{ t('teams.overview.frozenHint', { amount: money(team.frozen_balance) }) }}</p>
      <div class="mt-auto flex flex-wrap gap-2 pt-6">
        <button v-if="canDeposit" type="button" class="btn btn-primary" data-testid="overview-deposit-btn" @click="emit('deposit')">
          <Icon name="download" size="sm" />{{ t('teams.billing.depositAction') }}
        </button>
        <button v-if="manager && active && mayShowTeamAction(team, 'invite')" type="button" class="btn team-wallet-quiet" @click="emit('invite')">
          <Icon name="userPlus" size="sm" />{{ t('teams.invitations.createAction') }}
        </button>
        <button v-if="!manager && active" type="button" class="btn btn-primary" data-testid="overview-key" @click="keyAction">
          <Icon name="key" size="sm" />{{ keyLabel }}
        </button>
        <button v-if="!manager && active && personal.limit" type="button" class="btn team-wallet-quiet" @click="emit('request', 'quota')">{{ t('teams.access.quota') }}</button>
      </div>
    </article>

    <article class="card card-body team-budget">
      <header class="flex items-center justify-between gap-3">
        <AppHeading variant="subsection" as="h2">{{ t(manager ? 'teams.overview.budget' : 'teams.overview.yourLimit') }}</AppHeading>
        <button v-if="team.my_role === 'owner'" class="btn btn-ghost btn-sm" type="button" @click="emit('navigate', 'settings')">{{ t('teams.overview.manageBudget') }}</button>
      </header>
      <div v-for="bar in bars" :key="bar.label" class="grid gap-2">
        <p class="flex flex-wrap items-baseline justify-between gap-2">
          <span>{{ bar.label }}</span>
          <span class="tabular-nums"><strong>{{ money(bar.used) }}</strong> / {{ bar.limit ? money(bar.limit) : t('teams.overview.unlimited') }}</span>
        </p>
        <QuotaBar v-if="bar.percent != null" :value="bar.percent" :label="bar.label" :tone="bar.threshold >= 95 ? 'danger' : bar.threshold ? 'orange' : 'primary'" />
        <p v-if="bar.threshold" class="text-sm font-semibold" role="status" :class="bar.threshold >= 95 ? 'text-red-600 dark:text-red-300' : 'team-budget-warning'">{{ t(`teams.overview.threshold${bar.threshold}`) }}</p>
      </div>
      <div v-if="!manager" class="grid gap-2">
        <p>{{ t('teams.overview.myGroups') }}</p>
        <div class="flex flex-wrap gap-1.5">
          <span v-for="group in groups" :key="group.id" class="badge badge-gray">{{ group.name }}</span>
          <span v-if="!groups.length" class="text-sm text-muted">{{ t('teams.overview.noAvailable') }}</span>
        </div>
      </div>
      <p class="text-sm text-muted">{{ resetHint }}</p>
    </article>

    <div class="team-tiles">
      <MetricTile
        v-for="tile in tiles" :key="tile.tab" :data-testid="'kpi-team-' + tile.id"
        :to="{ query: { ...$route.query, tab: tile.tab } }"
        :label="tile.title" :value="tile.value" :hint="tile.hint" :icon="tile.icon" :shape="tile.shape" :tone="tile.tone"
      />
    </div>

    <article class="card card-body team-top">
      <header class="mb-4 flex items-center justify-between gap-3">
        <AppHeading variant="subsection" as="h2">{{ t(manager ? 'teams.overview.topMembersTitle' : 'teams.overview.personalUse') }}</AppHeading>
        <button type="button" class="btn btn-ghost btn-sm" @click="emit('usage', null)">{{ t('teams.overview.viewUsage') }}</button>
      </header>
      <TeamLoadError v-if="error" :message="error" @retry="emit('retry')" />
      <div v-else-if="loading && !summary" class="grid gap-1" role="status" :aria-label="t('common.loading')"><div v-for="n in 3" :key="n" class="skeleton h-16"></div></div>
      <p v-else-if="!top.length" class="py-8 text-center text-muted">{{ t('teams.overview.noUsage') }}</p>
      <div v-else class="segmented">
        <button v-for="item in top" :key="item.user_id" type="button" class="segmented-row is-interactive" :data-testid="'spend-' + item.user_id" @click="emit('usage', manager ? item.user_id : null)">
          <Avatar :alt="item.username || item.email || String(item.user_id)" />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-semibold">{{ item.username || item.email || '#' + item.user_id }}</span>
            <span class="text-sm text-muted">{{ t('teams.usage.requestsCount', { count: item.requests.toLocaleString() }) }}</span>
          </span>
          <span class="font-semibold tabular-nums">{{ formatTeamUsd(item.actual_cost) }}</span>
        </button>
      </div>
    </article>

    <article class="card card-body team-todo" data-testid="overview-requests">
      <AppHeading variant="subsection" as="h2" class="mb-4 flex items-center gap-2">
        {{ t(manager ? 'teams.overview.actionTitle' : 'teams.overview.myActions') }}
        <NewFeatureBadge v-if="active && authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamRequests" :user-id="authStore.user?.id" />
      </AppHeading>
      <p v-if="!active">{{ t('teams.overview.pauseTitle') }}</p>
      <p v-else-if="!todos.length" class="text-muted">{{ t('teams.overview.tasksClear') }}</p>
      <div v-else class="segmented">
        <button v-for="item in todos" :key="item.key" type="button" class="segmented-row is-interactive" @click="item.run">
          <Icon :name="item.icon" size="md" class="shrink-0" /><span class="min-w-0 flex-1 break-words">{{ item.label }}</span><Icon name="chevronRight" size="sm" class="shrink-0 text-muted" />
        </button>
      </div>
    </article>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from './Avatar.vue'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import MetricTile from '@/components/brand/MetricTile.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import TeamLoadError from './TeamLoadError.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { formatTeamUsd } from '@/utils/teamFormat'
import { teamBudget, nextQuotaMonth } from '@/utils/teamBudget'
import { canManageTeamKeys, mayShowTeamAction } from '@/utils/teamPolicy'
import type { TeamDetail, TeamUsageSummary, TeamRequestMetrics, TeamRequestKind, TeamAttention } from '@/types/teams'

const props = defineProps<{
  team: TeamDetail
  groups: { id: number; name: string }[]
  summary: TeamUsageSummary | null
  metrics: TeamRequestMetrics | null
  attention: TeamAttention | null
  keyCount: number | null
  loading: boolean
  error: string
}>()
const emit = defineEmits<{
  deposit: []; invite: []; create: []; retry: []
  navigate: [tab: string]
  usage: [userId: number | null]
  request: [kind: TeamRequestKind]
}>()
const { t } = useI18n()
const authStore = useAuthStore()
const manager = computed(() => props.team.my_role !== 'member')
const active = computed(() => props.team.status === 'active')
const canCreate = computed(() => canManageTeamKeys(props.team))
const canDeposit = computed(() => mayShowTeamAction(props.team, 'deposit') && manager.value && (active.value || (props.team.my_role === 'owner' && (props.team.balance || 0) < 0)))
const personal = computed(() => teamBudget(props.team.my_quota_used, props.team.my_quota_limit))
const resetHint = computed(() => manager.value || props.team.my_quota_period === 'monthly'
  ? t('teams.overview.nextReset', { date: nextQuotaMonth(new Date()) }) : t('teams.overview.noReset'))
const top = computed(() => (props.summary?.members ?? []).slice(0, 5))
const bars = computed(() => manager.value ? [
  { label: t('teams.overview.monthBudget'), ...teamBudget(props.team.monthly_usage_usd, props.team.monthly_limit_usd) },
  { label: t('teams.overview.todayBudget'), ...teamBudget(props.team.daily_usage_usd, props.team.daily_limit_usd) },
] : [{ label: t(`teams.members.${props.team.my_quota_period || 'lifetime'}`), ...personal.value }])
function money(n: number | null | undefined) {
  return n == null ? '—' : formatTeamUsd(n, n !== 0 && Math.abs(n) < 0.0001 ? 8 : 2)
}
const tiles = computed(() => [
  { tab: 'usage', id: 'spend', icon: 'chart' as const, shape: 'sunny' as const, tone: 'orange' as const, title: t('teams.overview.spend'), value: money(props.summary?.actual_cost), hint: props.summary ? t('teams.overview.requestsHint', { count: props.summary.requests.toLocaleString() }) : undefined },
  ...(active.value ? [{ tab: 'keys', id: 'keys', icon: 'key' as const, shape: 'clover' as const, tone: 'blue' as const, title: t(manager.value ? 'teams.overview.keyCount' : 'teams.overview.myKeys'), value: String(props.keyCount ?? '—'), hint: manager.value ? '/ ' + props.team.max_api_keys : undefined }] : []),
  { tab: 'members', id: 'members', icon: 'users' as const, shape: 'cookie9' as const, tone: 'neutral' as const, title: t('teams.overview.memberCount'), value: String(props.team.member_count), hint: '/ ' + props.team.max_members },
])
const todos = computed(() => {
  const rows: { key: string; icon: InstanceType<typeof Icon>['$props']['name']; label: string; run: () => void }[] = []
  const go = (tab: string) => () => emit('navigate', tab)
  const m = props.metrics
  if (!m) rows.push({ key: 'error', icon: 'exclamationCircle', label: t('teams.overview.requestError'), run: go('requests') })
  if (m?.pending_review) rows.push({ key: 'review', icon: 'inbox', label: t('teams.access.reviewCount', { count: m.pending_review }), run: go('requests') })
  if (m?.ready_to_claim) rows.push({ key: 'claim', icon: 'key', label: t('teams.access.claimCount', { count: m.ready_to_claim }), run: go('requests') })
  if (m?.my_pending) rows.push({ key: 'mine', icon: 'clock', label: t('teams.access.pendingCount', { count: m.my_pending }), run: go('requests') })
  if (manager.value && props.attention?.pending_invitations) rows.push({ key: 'invites', icon: 'mail', label: t('teams.overview.pendingInvites', { count: props.attention.pending_invitations }), run: go('members') })
  for (const user of manager.value ? props.attention?.near_limit ?? [] : []) {
    rows.push({ key: 'limit-' + user.user_id, icon: 'exclamationTriangle', label: t('teams.overview.highUsage', { name: user.username || '#' + user.user_id, percent: teamBudget(user.used, user.limit).percent }), run: () => emit('usage', user.user_id) })
  }
  if (manager.value) rows.push({ key: 'key', icon: 'plus', label: keyLabel.value, run: keyAction })
  if (props.team.my_role === 'admin' && personal.value.limit) rows.push({ key: 'quota', icon: 'trendingUp', label: t('teams.access.quota'), run: () => emit('request', 'quota') })
  return rows
})
const keyLabel = computed(() => {
  if (props.metrics?.ready_to_claim) return t('teams.access.claim')
  return t(canCreate.value ? 'teams.keys.createAction' : 'teams.access.key')
})
function keyAction() {
  if (props.metrics?.ready_to_claim) emit('navigate', 'requests')
  else if (canCreate.value) emit('create')
  else emit('request','key')
}
</script>

<style scoped>
.team-overview { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--ritel-gap); }
.team-overview > * { min-width: 0; }
.team-wallet, .team-top { grid-column: span 7; }
.team-budget, .team-todo { grid-column: span 5; }
.team-tiles { display: grid; grid-column: 1 / -1; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--ritel-gap); }
.team-wallet { position: relative; display: flex; min-height: 280px; flex-direction: column; overflow: hidden; padding: 30px 32px; border-radius: 40px; }
.team-wallet > * { position: relative; }
.team-wallet .team-wallet-mark { position: absolute; top: -50px; right: -50px; animation: ritel-turn 60s linear infinite; }
.team-wallet-value { margin-top: 6px; font-size: clamp(2.75rem, 5vw, 4.25rem); line-height: 1.1; overflow-wrap: anywhere; }
.team-wallet-quiet { background: var(--ritel-bg); color: var(--ritel-fg); }
.team-budget { display: flex; flex-direction: column; gap: 18px; }
.team-budget-warning { color: var(--ritel-orange-deep); }
@media (max-width: 1023px) {
  .team-wallet, .team-top, .team-budget, .team-todo { grid-column: 1 / -1; }
  .team-wallet { min-height: 0; padding: 24px; border-radius: 32px; }
  .team-wallet .team-wallet-mark { width: 150px !important; height: 150px !important; }
}
</style>
