<template>
  <AppLayout :title="t('qualityOps.title')">
    <template #actions>
      <span class="updated-label" aria-live="polite">
        {{
          store.updatedAt ? t('qualityOps.updatedAt', { time: date(store.updatedAt) }) : t('qualityOps.loading')
        }}
      </span>
      <RefreshButton :label="t('qualityOps.refresh')" :spinning="refreshing" :disabled="refreshing" @click="load" />
      <button
        v-if="mobilePanel !== 'patrol'"
        class="btn inline-flex items-center gap-2 btn-primary"
        data-testid="quality-create-rule"
        @click="editor?.newPlan()"
      >
        <Icon name="plus" size="sm" />
        {{ t('qualityOps.create') }}
      </button>
    </template>
    <ConsoleObjectLinks v-if="contextAccountId" kind="account" :id="contextAccountId" context class="mb-4" />
    <div class="open-page" data-testid="quality-workspace" :data-panel="mobilePanel">
      <div
        v-if="error || notice"
        class="workspace-message"
        :class="error ? 'message-error' : 'message-success'"
        :role="error ? 'alert' : 'status'"
      >
        {{ error || notice }}
        <button :aria-label="t('qualityOps.dismiss')" @click="dismiss">
          <Icon name="x" size="sm" />
        </button>
      </div>
      <div class="workspace-summary card-tone-primary">
        <div class="summary-cell">
          <span class="summary-icon"><Icon name="users" size="md" /></span>
          <div>
            <span>{{ t('qualityOps.rulesTotal') }}</span>
            <strong class="ritel-number-display">{{ store.rulesLoaded ? contextPlans.length : '—' }}</strong>
          </div>
        </div>
        <div class="summary-cell">
          <span class="summary-icon is-teal"><Icon name="play" size="md" /></span>
          <div>
            <span>{{ t('qualityOps.rulesActive') }}</span>
            <strong class="ritel-number-display">
              {{ store.rulesLoaded ? enabledCount : '—' }}
              <small v-if="store.rulesLoaded">/ {{ contextPlans.length }}</small>
            </strong>
          </div>
        </div>
        <div class="summary-cell">
          <span class="summary-icon is-amber"><Icon name="exclamationCircle" size="md" /></span>
          <div>
            <span>{{ t('qualityOps.latestAttention') }}</span>
            <strong class="ritel-number-display">{{ store.operationsLoaded ? attentionCount : '—' }}</strong>
          </div>
          <button
            v-if="attentionCount"
            class="summary-link"
            :aria-label="t('qualityOps.needsAttention')"
            @click="showAttention"
          >
            {{ t('qualityOps.view') }}
            <Icon name="arrowRight" size="xs" />
          </button>
        </div>
        <div class="summary-cell">
          <span class="summary-icon"><Icon name="document" size="md" /></span>
          <div>
            <span>{{ t('qualityOps.loadedRounds') }}</span>
            <strong class="ritel-number-display">
              {{ store.operationsLoaded ? contextOperations.length : '—' }}
            </strong>
          </div>
        </div>
      </div>
      <SegmentedControl
        v-model="mobilePanel"
        test-id-prefix="quality-panel"
        :label="t('qualityOps.title')"
        :options="
          [
            { value: 'rules', label: t('qualityOps.ruleLibrary') },
            { value: 'operations', label: t('qualityOps.operations') },
            ...(isAdmin ? [{ value: 'patrol' as const, label: t('qualityOps.strictPatrol.title') }] : [])
          ] as const
        "
      />
      <UpstreamPools v-if="isAdmin && auth.user" v-show="mobilePanel !== 'patrol'" :key="session.revision.value"
        :user-id="auth.user.id" @changed="load" />
      <QualityStrictPatrol v-if="patrolVisited && isAdmin && auth.user" v-show="mobilePanel === 'patrol'"
        :key="`patrol-${session.revision.value}`" :session="session" :user-id="auth.user.id" />
      <QualityRulesPanel
          v-show="mobilePanel === 'rules'"
          :context-plans="contextPlans"
          :session="session"
          @records="showRecords"
          @history="history.openHistory"
          @create="editor?.newPlan()"
          @edit="editor?.edit($event)"
          @edit-template="editor?.editTemplate($event)"
          @copy="editor?.copyRule($event)"
          @preset="editor?.saveRuleAsPreset($event)"
          @bulk-edit="editor?.editSelectedRules()"
          @delete="deletion.requestDelete"
        />
        <QualityOperationsPanel
          v-show="mobilePanel === 'operations'"
          :filtered-operations="filteredOperations"
          :loaded="contextOperations.length"
          :selected-plan="selectedPlan ? session.name(selectedPlan) : undefined"
          :active-id="history.detailOperation.value?.id"
          @details="history.operationDetails"
        />
    </div>
    <QualityRuleEditor
      ref="editor"
      :session="session"
      :confirming="deletion.confirming.value"
      @open="history.closeDetails"
      @delete="deletion.requestDelete"
      @delete-template="deletion.openTemplateDelete"
    />
    <QualityHistoryDialog
      :history="history"
      :operation-count="filteredOperations.length"
      :can-repair="canCopyRules"
      :name="session.name"
    />
    <QualityDeleteDialogs :deletion="deletion" :name="session.name" :can-repair="canCopyRules" />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onMounted, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import ConsoleObjectLinks from '@/components/admin/ConsoleObjectLinks.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import UpstreamPools from '@/components/admin/operations/UpstreamPools.vue'
import { useAuthStore } from '@/stores/auth'
import QualityStrictPatrol from '@/features/account-quality/QualityStrictPatrol.vue'
import QualityRulesPanel from '@/features/account-quality/QualityRulesPanel.vue'
import QualityOperationsPanel from '@/features/account-quality/QualityOperationsPanel.vue'
import QualityHistoryDialog from '@/features/account-quality/QualityHistoryDialog.vue'
import QualityDeleteDialogs from '@/features/account-quality/QualityDeleteDialogs.vue'
import QualityRuleEditor from '@/features/account-quality/QualityRuleEditor.vue'
import { date } from '@/features/account-quality/qualityRules'
import { useQualitySession } from '@/features/account-quality/useQualitySession'
import { useQualityQuery } from '@/features/account-quality/useQualityQuery'
import { useQualityHistory } from '@/features/account-quality/useQualityHistory'
import { useQualityDeletion } from '@/features/account-quality/useQualityDeletion'
import { objectQueryId } from './objectContext'

const { t } = useI18n()
const auth = useAuthStore()
const store = useAccountQualityStore()
const route = useRoute()
const contextAccountId = computed(() => objectQueryId(route.query.account_id))
const session = useQualitySession(contextAccountId)
const { error, notice, canCopyRules, isAdmin } = session
const {
  contextPlans,
  contextOperations,
  enabledCount,
  attentionCount,
  selectedPlan,
  filteredOperations,
  mobilePanel,
  patrolVisited,
  showRecords,
  showAttention,
  refreshing,
  startPolling
} = useQualityQuery(contextAccountId, session)
const editor = useTemplateRef<InstanceType<typeof QualityRuleEditor>>('editor')
const history = useQualityHistory(filteredOperations, session.revision)
const deletion = useQualityDeletion(
  session,
  (ids) => {
    history.closeIfDeleted(ids)
    editor.value?.removeDeleted(ids)
  },
  () => editor.value?.closeAfterDelete()
)

async function load() {
  await Promise.all([store.refresh(), editor.value?.refreshAccounts()])
}

onMounted(() => {
  if (contextAccountId.value) {
    store.selectedPlanId = null
    store.search = ''
  }
  const planId = Number(route.query.plan_id)
  if (
    Number.isSafeInteger(planId) &&
    planId > 0 &&
    (!contextAccountId.value || contextPlans.value.some((plan) => plan.id === planId))
  ) {
    store.selectedPlanId = planId
  }
  void load()
  startPolling(() => deletion.deleting.value)
})

function dismiss() {
  error.value = notice.value = ''
}
</script>

<style scoped>
.updated-label { color: var(--ritel-muted); font-size: .875rem; font-variant-numeric: tabular-nums; }
.workspace-message { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 18px; border-radius: 20px; }
.message-error { background: var(--ritel-rose-container); color: var(--ritel-rose-deep); }
.message-success { background: var(--ritel-leaf-container); color: var(--ritel-leaf-deep); }
.workspace-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 8px; border-radius: var(--ritel-radius-card); }
.summary-cell { position: relative; display: flex; min-width: 0; align-items: center; gap: 14px; padding: 16px 20px; }
.summary-icon { display: inline-grid; flex: none; width: 44px; height: 44px; place-items: center; border-radius: 22px; background: var(--ritel-surface-1); color: var(--ritel-fg); }
.summary-icon.is-teal { background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
.summary-icon.is-amber { background: var(--ritel-gold-container); color: var(--ritel-on-gold-container); }
.summary-cell div > span { display: block; font-size: .875rem; }
.summary-cell strong { font-size: 1.625rem; line-height: 1.2; }
.summary-cell strong small { font-size: .9375rem; font-weight: 400; }
.summary-link { display: inline-flex; min-height: 44px; align-items: center; gap: 4px; margin-left: auto; font-size: .9375rem; font-weight: 600; }
@media (max-width: 960px) {
  .workspace-summary { grid-template-columns: 1fr 1fr; }
  .updated-label { display: none; }
}
@media (max-width: 600px) {
  .summary-cell { gap: 10px; padding: 12px; }
  .summary-icon { width: 36px; height: 36px; }
  .summary-link { position: absolute; inset: 0; justify-content: flex-end; padding-right: 8px; font-size: 0; }
}
</style>
