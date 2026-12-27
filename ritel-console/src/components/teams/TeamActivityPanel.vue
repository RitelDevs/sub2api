<template>
  <section class="card card-body" data-testid="team-panel-activity">
    <AppHeading variant="subsection" as="h2" class="mb-5">{{ t('teams.activity.title') }}</AppHeading>
    <TeamLoadError v-if="error" :message="error" @retry="refresh" />
    <div v-else-if="loading" class="grid gap-1" role="status" :aria-label="t('common.loading')"><div v-for="n in 5" :key="n" class="skeleton h-16"></div></div>
    <EmptyState v-else-if="!items.length" :title="t('teams.activity.empty')" icon="clock" />
    <ol v-else class="segmented">
      <li v-for="item in items" :key="item.id" class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
        <Avatar :alt="item.actor_name || String(item.actor_id)" />
        <div class="min-w-0 flex-1 basis-48">
          <h3 class="font-semibold">
            {{ label(item.action) }}
            <span v-if="item.object_id" class="text-sm font-normal text-muted">#{{ item.object_id }}</span>
          </h3>
          <p class="break-words text-sm text-muted">
            <span class="sr-only">{{ t('teams.activity.by') }} </span>{{ item.actor_name }} #{{ item.actor_id }}
            <template v-if="item.target_id && item.target_id !== item.actor_id"> · {{ t('teams.activity.target') }} {{ item.target_name }} #{{ item.target_id }}</template>
            <template v-if="detail(item)"> · {{ detail(item) }}</template>
          </p>
        </div>
        <time class="text-sm tabular-nums text-muted" :datetime="item.created_at">{{ new Date(item.created_at).toISOString().slice(0, 16).replace('T', ' ') }} UTC</time>
      </li>
    </ol>
    <Pagination v-if="total > 0 && !error" :page="page" :total="total" :page-size="size"
      @update:page="p => { page = p; refresh() }"
      @update:page-size="s => { size = s; page = 1; refresh() }" />
  </section>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import Avatar from './Avatar.vue'
import TeamLoadError from './TeamLoadError.vue'
import { teamsAPI } from '@/api/teams'
import type { TeamActivity } from '@/types/teams'
import { extractTeamErrorMessage, formatTeamUsd } from '@/utils/teamFormat'

const props = defineProps<{ teamId: number }>()
const { t, te } = useI18n()
const items = ref<TeamActivity[]>([])
const page = ref(1)
const size = ref(20)
const total = ref(0)
const loading = ref(false)
const error = ref('')
let sequence = 0

function label(name: string) {
  return te(`teams.activity.${name}`) ? t(`teams.activity.${name}`) : t('teams.activity.unrecognized')
}
function quota(value: number) {
  return value > 0 ? formatTeamUsd(value) : t('teams.overview.unlimited')
}
function detail(item: TeamActivity) {
  const d = item.details || {}
  const parts: string[] = (d.changes || []).map(label)
  if (d.kind) parts.push(t(`teams.access.${d.kind}`))
  if (d.role) parts.push(t(`teams.roles.${d.role}`))
  if (d.status) parts.push(t(`teams.${item.action === 'team_updated' ? 'status' : 'memberStatus'}.${d.status}`))
  if (d.amount != null) parts.push(formatTeamUsd(d.amount, 6))
  if (d.period) parts.push(t(`teams.members.${d.period}`))
  if (d.quota != null) parts.push(d.previous_quota != null && d.previous_quota !== d.quota
    ? `${quota(d.previous_quota)} → ${quota(d.quota)}` : quota(d.quota))
  if (d.group_ids) parts.push(d.group_ids.length
    ? `${t('teams.members.groupScope')} ${d.group_ids.map(id => '#' + id).join(', ')}` : t('teams.activity.inherited'))
  return parts.join(' · ')
}
async function refresh() {
  const current = ++sequence
  loading.value = true
  error.value = ''
  try {
    const res = await teamsAPI.listActivity(props.teamId, { page: page.value, page_size: size.value })
    if (current !== sequence) return
    items.value = res.items
    total.value = res.total
  } catch (e) {
    if (current === sequence) error.value = extractTeamErrorMessage(e, t('teams.activity.failed'))
  } finally {
    if (current === sequence) loading.value = false
  }
}
watch(() => props.teamId, () => { page.value = 1; total.value = 0; void refresh() }, { immediate: true })
onUnmounted(() => { sequence++ })
defineExpose({ refresh })
</script>
