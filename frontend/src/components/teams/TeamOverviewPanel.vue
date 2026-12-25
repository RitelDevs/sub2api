<template>
  <section class="team-overview" data-testid="team-panel-overview">
    <article v-if="access.active" class="card card-body team-todo" data-testid="overview-requests">
      <AppHeading variant="section" as="h2" class="mb-4 flex items-center gap-2">
        {{ t(manager ? 'teams.overview.actionTitle' : 'teams.overview.myActions') }}
        <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamRequests" :user-id="authStore.user?.id" />
      </AppHeading>
      <TeamLoadError v-if="attentionError" :message="attentionError" @retry="emit('retry')" />
      <div v-if="todos.length" class="segmented">
        <button v-for="item in todos" :key="item.key" type="button" class="segmented-row is-interactive" :data-testid="`todo-${item.key}`" @click="item.run">
          <Icon :name="item.icon" size="md" class="shrink-0" />
          <span class="min-w-0 flex-1 break-words" :class="{ 'font-semibold': item.key === 'claim' || item.key === 'review' }">{{ item.label }}</span>
          <Icon name="chevronRight" size="sm" class="shrink-0 text-muted" />
        </button>
      </div>
      <div v-else-if="loading || metrics === undefined" class="skeleton h-16" role="status" :aria-label="t('common.loading')" />
      <div v-else-if="!attentionError" class="flex items-start gap-3">
        <BrandShape :shape="firstKey ? 'clover' : 'cookie9'" :tone="firstKey ? 'blue' : 'leaf'" :size="44">
          <Icon :name="firstKey ? 'key' : 'check'" size="md" />
        </BrandShape>
        <div v-if="firstKey">
          <p class="font-semibold">{{ t('teams.overview.initialKey') }}</p>
          <p class="text-sm text-muted">{{ t('teams.overview.initialHint') }}</p>
        </div>
        <p v-else class="self-center text-muted">{{ t('teams.overview.tasksClear') }}</p>
      </div>
      <div v-if="showKeyAction || access.quota" class="mt-auto flex flex-wrap gap-2 pt-4">
        <button v-if="showKeyAction" type="button" class="btn btn-tonal btn-md" data-testid="overview-key"
          @click="access.create ? emit('create') : emit('request', 'key')">
          <Icon name="key" size="sm" />{{ t(access.create ? 'teams.keys.createAction' : 'teams.access.key') }}
        </button>
        <button v-if="access.quota" type="button" class="btn btn-secondary btn-md" @click="emit('request', 'quota')">{{ t('teams.access.quota') }}</button>
      </div>
    </article>

    <article class="card card-body card-tone-primary team-wallet" :class="{ 'team-wide': !access.active }">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="font-semibold">{{ t(manager ? 'teams.billing.availableBalance' : 'teams.overview.remaining') }}</p>
          <p class="ritel-number-display team-wallet-value" data-testid="kpi-team-balance">
            {{ manager ? money(team.balance) : personal.remaining == null ? t('teams.common.unlimited') : money(personal.remaining) }}
          </p>
        </div>
        <BrandShape shape="cookie12" :size="56"><Icon name="creditCard" size="lg" /></BrandShape>
      </div>
      <p class="mt-2 text-sm">{{ t(manager ? 'teams.overview.walletSource' : 'teams.overview.personalSource') }}</p>
      <p v-if="manager && team.frozen_balance" class="mt-1 text-sm">{{ t('teams.overview.frozenHint', { amount: money(team.frozen_balance) }) }}</p>
      <div v-if="access.deposit || access.ledger" class="mt-auto flex flex-wrap gap-2 pt-5">
        <button v-if="access.deposit" type="button" class="btn btn-secondary btn-md" data-testid="overview-deposit-btn" @click="emit('deposit')">
          <Icon name="download" size="sm" />{{ t('teams.billing.depositAction') }}
        </button>
        <button v-if="access.ledger" type="button" class="btn btn-ghost btn-md" data-testid="overview-ledger" @click="emit('navigate', 'billing')">
          {{ t('teams.billing.ledgerTitle') }}<Icon name="arrowRight" size="sm" />
        </button>
      </div>
    </article>

    <div class="team-wide team-metrics">
      <router-link v-for="tile in tiles" :key="tile.tab" class="open-metric card-hover flex items-center gap-3" :data-testid="'kpi-team-' + tile.id"
        :to="{ query: { ...$route.query, tab: tile.tab }, hash: $route.hash }">
        <BrandShape :tone="tile.tone" :shape="tile.shape" :size="46"><Icon :name="tile.icon" size="md" /></BrandShape>
        <div class="min-w-0 flex-1">
          <p class="text-sm text-muted">{{ tile.title }}</p>
          <p class="flex flex-wrap items-baseline gap-x-2"><span class="ritel-number-display break-all text-2xl">{{ tile.value }}</span><span class="text-sm text-muted">{{ tile.hint }}</span></p>
        </div>
        <Icon name="chevronRight" size="sm" class="shrink-0 text-muted" />
      </router-link>
    </div>

    <article class="card card-body team-top">
      <header class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <AppHeading variant="subsection" as="h2">{{ t(manager ? 'teams.overview.topMembersTitle' : 'teams.overview.personalUse') }}</AppHeading>
        <button type="button" class="btn btn-ghost btn-sm min-h-11" @click="emit('usage', null)">{{ t('teams.overview.viewUsage') }}</button>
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

    <article class="card card-body team-budget">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <AppHeading variant="subsection" as="h2">{{ t(manager ? 'teams.overview.budget' : 'teams.overview.yourLimit') }}</AppHeading>
        <button v-if="access.owner && access.settings" class="btn btn-ghost btn-sm min-h-11" type="button" @click="emit('navigate', 'settings')">{{ t('teams.overview.manageBudget') }}</button>
      </header>
      <div v-for="bar in bars" :key="bar.label" class="grid gap-2">
        <p class="flex flex-wrap items-baseline justify-between gap-2">
          <span>{{ bar.label }}</span>
          <span class="tabular-nums"><strong>{{ money(bar.used) }}</strong> / {{ bar.limit ? money(bar.limit) : t('teams.overview.unlimited') }}</span>
        </p>
        <QuotaBar v-if="bar.percent != null" :value="bar.percent" :label="bar.label" :tone="bar.threshold >= 95 ? 'danger' : bar.threshold ? 'orange' : 'primary'" />
        <p v-if="bar.threshold" class="text-sm font-semibold" role="status" :class="bar.threshold >= 95 ? 'text-[var(--ritel-danger)]' : 'team-budget-warning'">{{ t(`teams.overview.threshold${bar.threshold}`) }}</p>
      </div>
      <div v-if="!manager" class="grid gap-2">
        <p>{{ t('teams.overview.myGroups') }}</p>
        <div class="flex flex-wrap gap-1.5">
          <Badge v-for="group in groups" :key="group.id" class="max-w-full whitespace-normal break-words">{{ group.name }}</Badge>
          <span v-if="!groups.length" class="text-sm text-muted">{{ t('teams.overview.noAvailable') }}</span>
        </div>
      </div>
      <p class="text-sm text-muted">{{ resetHint }}</p>
    </article>

  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from './Avatar.vue'
import Badge from './Badge.vue'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { workspaceAccess } from './workspace/workspaceAccess'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import TeamLoadError from './TeamLoadError.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { formatTeamUsd } from '@/utils/teamFormat'
import { teamBudget, nextQuotaMonth } from '@/utils/teamBudget'
import type { TeamDetail, TeamUsageSummary, TeamRequestMetrics, TeamRequestKind, TeamAttention } from '@/types/teams'

const props = defineProps<{
  team: TeamDetail
  groups: { id: number; name: string }[]
  summary: TeamUsageSummary | null
  metrics: TeamRequestMetrics | null | undefined
  attentionError?: string
  attention: TeamAttention | null
  keyCount: number | null
  loading: boolean
  error: string
}>()
const emit = defineEmits<{
  deposit: []; invitations: []; create: []; retry: []
  navigate: [tab: string]
  usage: [userId: number | null]
  request: [kind: TeamRequestKind]
}>()
const { t } = useI18n()
const authStore = useAuthStore()
const access = computed(() => workspaceAccess(props.team))
const manager = computed(() => access.value.manager)
const showKeyAction = computed(() => access.value.create || (access.value.request && !props.metrics?.ready_to_claim))
const firstKey = computed(() => props.keyCount === 0 && showKeyAction.value)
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
  ...(access.value.active ? [{ tab: 'keys', id: 'keys', icon: 'key' as const, shape: 'clover' as const, tone: 'blue' as const, title: t(manager.value ? 'teams.overview.keyCount' : 'teams.overview.myKeys'), value: String(props.keyCount ?? '—'), hint: manager.value ? '/ ' + props.team.max_api_keys : undefined }] : []),
  { tab: 'members', id: 'members', icon: 'users' as const, shape: 'cookie9' as const, tone: 'neutral' as const, title: t('teams.overview.memberCount'), value: String(props.team.member_count), hint: '/ ' + props.team.max_members },
])
const todos = computed(() => {
  const rows: { key: string; icon: InstanceType<typeof Icon>['$props']['name']; label: string; run: () => void }[] = []
  const go = (tab: string) => () => emit('navigate', tab)
  const m = props.metrics
  if (m === null) rows.push({ key: 'error', icon: 'exclamationCircle', label: t('teams.overview.requestError'), run: go('requests') })
  if (manager.value && m?.pending_review) rows.push({ key: 'review', icon: 'inbox', label: t('teams.access.reviewCount', { count: m.pending_review }), run: go('requests') })
  if (m?.ready_to_claim) rows.push({ key: 'claim', icon: 'key', label: t('teams.access.claimCount', { count: m.ready_to_claim }), run: go('requests') })
  if (m?.my_pending) rows.push({ key: 'mine', icon: 'clock', label: t('teams.access.pendingCount', { count: m.my_pending }), run: go('requests') })
  if (manager.value && props.attention?.pending_invitations) rows.push({ key: 'invites', icon: 'mail', label: t('teams.overview.pendingInvites', { count: props.attention.pending_invitations }), run: () => emit('invitations') })
  for (const user of manager.value ? props.attention?.near_limit ?? [] : []) {
    rows.push({ key: 'limit-' + user.user_id, icon: 'exclamationTriangle', label: t('teams.overview.highUsage', { name: user.username || '#' + user.user_id, percent: teamBudget(user.used, user.limit).percent }), run: () => emit('usage', user.user_id) })
  }
  return rows
})
</script>

<style scoped>
.team-overview { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: var(--ritel-gap); }
.team-overview > * { min-width: 0; }
.team-wide { grid-column: 1 / -1; }
.team-todo, .team-wallet, .team-budget { display: flex; flex-direction: column; }
.team-wallet-value { margin-top: 8px; font-size: clamp(2.5rem, 4vw, 3.75rem); overflow-wrap: anywhere; }
.team-wallet .btn-secondary { background: var(--ritel-surface-1); }
.team-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: var(--ritel-gap); }
.team-budget { gap: 18px; align-self: start; }
.team-budget-warning { color: var(--ritel-orange-deep); }
@media (max-width: 767px) {
  .team-overview { grid-template-columns: minmax(0, 1fr); }
  .team-metrics { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .team-metrics a { padding: 12px 18px; }
  .team-overview .segmented-row { padding: 10px 14px; gap: 12px; }
  .team-todo .segmented-row { min-height: 52px; }
  .team-top { order: 1; }
}
</style>
