<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :spinning="loading" :disabled="loading" @click="load" />
      <RouterLink to="/admin/qqbot/setup" class="btn btn-primary">{{ t('qqbot.simple.setup') }}</RouterLink>
    </template>
    <QQCommunityNav />
    <div class="open-page">
      <div v-if="loading && !overview" class="skeleton h-64 !rounded-[36px]" role="status" :aria-label="t('common.loading')" />
      <p v-if="error" role="alert" class="card-tone-orange rounded-[22px] p-4">{{ error }}</p>
      <template v-if="overview && config">
        <section class="card card-tone-primary card-body grid gap-4">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="flex items-center gap-4">
              <BrandShape shape="cookie9" tone="primary" :size="56"><Icon name="chat" size="lg" /></BrandShape>
              <div class="min-w-0">
                <AppHeading as="h2" variant="section">{{ t(config.enabled ? 'qqbot.workspace.enabled' : 'qqbot.workspace.disabled') }}</AppHeading>
                <p class="mt-1 text-sm">{{ t('qqbot.workspace.lastEvent') }} · {{ overview.last_event ? formatTimestamp(overview.last_event) : t('qqbot.workspace.noEvent') }}</p>
              </div>
            </div>
            <RouterLink to="/admin/qqbot/records?tab=diagnostics" class="btn btn-secondary">{{ t('qqbot.simple.diagnostics') }}</RouterLink>
          </div>
          <ul class="segmented sm:grid-cols-2" :aria-label="t('qqbot.workspace.effectiveStatus')">
            <li v-for="check in overview.checks" :key="check.code" class="flex items-center gap-2 px-4 py-3 text-sm text-ink !rounded-[18px]">
              <span :class="check.ok ? 'badge badge-success' : 'badge badge-warning'">{{ t(check.ok ? 'qqbot.simple.status.ready' : 'qqbot.simple.status.warning') }}</span>{{ check.message }}
            </li>
          </ul>
          <p class="text-sm">{{ t('qqbot.workspace.connectivityHelp') }}</p>
        </section>
        <p v-if="overview.reward_alert" role="alert" class="card-tone-orange rounded-[22px] p-4">{{ t('qqbot.workspace.budgetExceeded') }}</p>
        <dl class="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <div v-for="stat in stats" :key="stat.label" class="card min-w-0 p-4 sm:p-6">
            <dt class="text-sm text-ink-muted">{{ t(stat.label) }}</dt>
            <dd class="ritel-number-display mt-2 text-xl tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{{ stat.value }}</dd>
          </div>
        </dl>
        <p class="text-sm text-ink-muted">{{ t('qqbot.workspace.overviewHelp', { day: overview.day }) }}</p>
        <section class="card card-body grid gap-4">
          <AppHeading as="h2" variant="section">{{ t('qqbot.workspace.diagnose') }}</AppHeading>
          <p class="text-sm text-ink-muted">{{ t('qqbot.workspace.diagnoseHelp') }}</p>
          <form class="grid items-start gap-3" @submit.prevent="diagnose">
            <select v-model="group" class="input" required :aria-label="t('qqbot.group')" data-testid="qq-diagnose-group"><option value="">{{ t('qqbot.workspace.chooseGroup') }}</option><option v-for="id in groups" :key="id" :value="id">{{ config.group_policies?.find(p => p.group_id === id)?.label || id }}</option></select>
            <QQMemberPicker v-model="member" compact :group-id="group" :app-id="config.app_id" :disabled="diagnosing" @select="selectMember" />
            <button class="btn btn-tonal justify-self-start" :disabled="diagnosing || !group || !config.app_id">{{ t('qqbot.workspace.diagnoseAction') }}</button>
          </form>
          <p v-if="diagnosisError" role="alert" class="text-[var(--ritel-danger)]">{{ diagnosisError }}</p>
          <template v-if="diagnosis"><ul class="space-y-2 text-sm"><li v-for="check in diagnosis.checks" :key="check.code">{{ check.ok ? '✓' : '○' }} {{ check.message }}</li></ul><article v-for="job in diagnosis.jobs" :key="job.id" class="rounded-[20px] p-3 text-sm bg-surface-2"><p>{{ formatTimestamp(job.created_at) }} · {{ jobLabel('workspace.jobKinds', job.kind) }} · {{ jobLabel('autonomous.reasons', job.status) }}</p><p class="break-words [overflow-wrap:anywhere]">{{ job.decision_reason || job.error || job.trigger_reason }}</p></article><p v-if="!diagnosis.jobs.length" class="text-sm text-ink-muted">{{ t('qqbot.workspace.noJobs') }}</p></template>
        </section>
      </template>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import RefreshButton from '@/components/common/RefreshButton.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import QQCommunityNav from '@/components/admin/qqbot/QQCommunityNav.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import { qqbotAPI, type QQBotConfig, type QQBotRuntime, type QQOverview, type QQDiagnosticCheck, type QQMemberOption } from '@/api/qqbot'
import QQMemberPicker from '@/components/admin/qqbot/QQMemberPicker.vue'
const { t, te } = useI18n()
function jobLabel(group: string, value?: string) {
  const key = `qqbot.${group}.${value}`
  return value && te(key) ? t(key) : value
}
const config = ref<QQBotConfig>(), overview = ref<QQOverview>(), runtime = ref<QQBotRuntime>()
const loading = ref(false), error = ref(''), diagnosing = ref(false), group = ref(''), member = ref('')
const diagnosisError = ref('')
const diagnosis = ref<{ checks: QQDiagnosticCheck[]; jobs: QQBotRuntime['jobs'] }>()
let diagnosisRequest = 0
watch([() => config.value?.app_id, group, member], () => { ++diagnosisRequest; diagnosisError.value = ''; diagnosis.value = undefined; diagnosing.value = false }, { flush: 'sync' })
watch(group, () => { member.value = ''; diagnosis.value = undefined }, { flush: 'sync' })
watch(() => config.value?.app_id, (current, previous) => {
 if (previous && current !== previous) { group.value = ''; member.value = ''; diagnosis.value = undefined }
})
function selectMember(selected: QQMemberOption) { group.value = selected.group_id; member.value = selected.member_id }
const groups = computed(() => [...new Set([...(config.value?.allowed_groups || []), ...(runtime.value?.groups.map(g => g.id) || [])])])
const stats = computed(() => overview.value ? [
 { label: 'qqbot.workspace.chatRemaining', value: `${overview.value.chat_remaining} / ${config.value?.total_daily_chat_limit}` },
 { label: 'qqbot.workspace.imageRemaining', value: `${overview.value.image_remaining} / ${config.value?.total_daily_image_limit}` },
 { label: 'qqbot.workspace.todayFailures', value: overview.value.failed },
 { label: 'qqbot.workspace.pendingRewards', value: overview.value.pending_rewards },
 { label: 'qqbot.workspace.todayRewards', value: `$${overview.value.reward_amount.toFixed(2)}` },
 { label: 'qqbot.workspace.queue', value: `${overview.value.queued} / ${overview.value.running}` },
 { label: 'qqbot.workspace.chatUsed', value: overview.value.chat_used },
 { label: 'qqbot.workspace.imageUsed', value: overview.value.image_used }
] : [])
async function load() { loading.value = true; error.value = ''; try { [config.value, overview.value, runtime.value] = await Promise.all([qqbotAPI.config(), qqbotAPI.overview(), qqbotAPI.runtime()]) } catch (e) { error.value = (e as Error).message } finally { loading.value = false } }
async function diagnose() {
 const appId = config.value?.app_id, selectedGroup = group.value, selectedMember = member.value
 if (!appId || !selectedGroup) return
 const seq = ++diagnosisRequest
 const current = () => seq === diagnosisRequest && config.value?.app_id === appId && group.value === selectedGroup && member.value === selectedMember
 diagnosing.value = true; diagnosisError.value = ''; diagnosis.value = undefined
 try { const result = await qqbotAPI.diagnose(selectedGroup, selectedMember); if (current()) diagnosis.value = result }
 catch (e) { if (current()) diagnosisError.value = (e as Error).message }
 finally { if (current()) diagnosing.value = false }
}
onBeforeUnmount(() => { ++diagnosisRequest })
onMounted(load)
</script>
