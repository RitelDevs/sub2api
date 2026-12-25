<template>
  <AppLayout :title="t('pelicanTests.title')">
    <template #actions>
      <span class="inline-flex items-center gap-1.5">
        <button class="btn btn-secondary inline-flex items-center gap-2" data-testid="pelican-bank-open" @click="showBank = true">
          <Icon name="book" size="sm" />{{ t('pelicanTests.bank.title') }}
        </button>
      </span>
      <RouterLink to="/pelican-showcase" class="btn btn-secondary inline-flex items-center gap-2">
        <Icon name="eye" size="sm" />{{ t('pelicanTests.viewShowcase') }}
      </RouterLink>
      <RefreshButton :label="t('pelicanTests.refresh')" :spinning="loading" :disabled="loading" @click="load" />
      <button class="btn btn-primary inline-flex items-center gap-2" data-testid="pelican-tests-create" @click="openEditor()">
        <Icon name="plus" size="sm" />{{ t('pelicanTests.create') }}
      </button>
    </template>
    <div class="open-page pelican-tests">

      <p v-if="error" role="alert" class="error-banner">{{ error }}</p>
      <p v-if="notice" role="status" class="success-banner">{{ notice }}</p>

      <div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <SegmentedControl v-model="view" test-id-prefix="pelican-view" :label="t('pelicanTests.title')" :options="views" />
        <span class="inline-flex items-center gap-1.5">
          <button type="button" class="btn btn-secondary" data-testid="self-settings" @click="openSelfAdmin">
            <Icon name="beaker" size="sm" />{{ t('pelicanTests.self.admin') }}
          </button>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.pelicanSelfTests" :user-id="auth.user?.id" />
        </span>
      </div>

        <section v-show="view === 'plans'" class="card plans-card" data-testid="pelican-group-tests">
          <LoadingRegion v-if="!plansLoaded" class="space-y-3 p-5">
            <span v-for="n in 3" :key="n" class="block h-24 animate-pulse rounded-2xl bg-surface-2" />
          </LoadingRegion>
          <div v-else-if="!plans.length" class="empty-state">
            <Icon name="beaker" size="xl" />
            <p>{{ t('pelicanTests.plans.empty') }}</p>
            <button class="btn btn-secondary" @click="openEditor()">{{ t('pelicanTests.create') }}</button>
          </div>
          <ul v-else class="plan-list">
            <li v-for="plan in plans" :key="plan.id" class="plan-row" :data-testid="`pelican-plan-${plan.id}`">
              <div class="plan-main">
                <span class="group-icon" :class="platformBadgeLightClass(plan.group_platform)">
                  <PlatformIcon :platform="plan.group_platform as GroupPlatform" size="sm" />
                </span>
                <div class="min-w-0">
                  <p class="plan-title">
                    <strong :title="plan.group_name">{{ plan.group_name }}</strong>
                    <span class="inline-flex flex-wrap items-center gap-x-2 text-sm font-normal tabular-nums text-muted" :title="t('pelicanTests.cost.hint')" :data-testid="`pelican-plan-cost-${plan.id}`">
                      <span class="whitespace-nowrap">{{ t('pelicanTests.cost.today', { amount: costLabel(plan.today_cost_usd, plan.today_cost_incomplete) }) }}</span>
                      <span aria-hidden="true">·</span>
                      <span class="whitespace-nowrap">{{ t('pelicanTests.cost.total', { amount: costLabel(plan.total_cost_usd, plan.total_cost_incomplete) }) }}</span>
                    </span>
                    <StatusBadge :status="plan.enabled ? 'active' : 'paused'" :label="t(plan.enabled ? 'pelicanTests.plans.active' : 'pelicanTests.plans.paused')" />
                    <StatusBadge v-if="isRunning(plan)" status="running" tone="primary" :label="t('pelicanTests.plans.running')" />
                  </p>
                  <p class="plan-meta">
                    <code v-if="plan.model_id">{{ plan.model_id }}</code>
                    <span v-else class="text-[var(--ritel-orange-deep)]">{{ t('pelicanTests.plans.modelMissing') }}</span>
                    <span>·</span><span>{{ effortLabel(plan.pelican_config?.reasoning_effort) }}</span>
                    <span>·</span><span>{{ t('pelicanTests.plans.parallel', { count: plan.pelican_config?.parallel_count || 1 }) }}</span>
                    <span>·</span><span>{{ scheduleLabel(plan.cron_expression) }}</span>
                  </p>
                  <p v-if="plan.group_status !== 'active'" class="plan-warning">
                    {{ t(plan.group_status === 'deleted' ? 'pelicanTests.plans.groupDeleted' : 'pelicanTests.plans.groupDisabled') }}
                  </p>
                  <p class="plan-last" :data-testid="`pelican-plan-last-${plan.id}`">
                    <span class="text-muted">{{ t('pelicanTests.plans.lastRun') }}</span>
                    <template v-if="plan.last_result">
                      <span class="result-dot" :class="plan.last_result.status === 'success' ? 'dot-ok' : 'dot-bad'" />
                      <span>{{ formatDateTimeToMinute(plan.last_result.started_at) }}</span>
                      <span v-if="plan.last_result.account_id">{{ t('pelicanTests.plans.routedTo', { name: accountName(plan.last_result) }) }}</span>
                      <span v-else>{{ t('pelicanTests.plans.noAccount') }}</span>
                      <span v-if="plan.last_result.attempts.length" class="text-[var(--ritel-orange-deep)]">{{ t('pelicanTests.plans.failedOver', { count: plan.last_result.attempts.length }) }}</span>
                      <span v-if="plan.last_result.status !== 'success'" class="truncate text-[var(--ritel-danger)]" :title="plan.last_result.error_message">{{ plan.last_result.error_message }}</span>
                    </template>
                    <span v-else>{{ t('pelicanTests.plans.never') }}</span>
                  </p>
                  <p v-if="plan.enabled && plan.next_run_at" class="plan-next">
                    {{ t('pelicanTests.plans.nextRun') }} {{ formatDateTimeToMinute(plan.next_run_at) }}
                  </p>
                </div>
              </div>
              <div class="plan-actions">
                <button type="button" class="btn btn-ghost btn-sm" :disabled="!!pending[plan.id] || isRunning(plan) || !plan.model_id" :data-testid="`pelican-plan-run-${plan.id}`" @click="runNow(plan)">
                  <Icon name="play" size="xs" />{{ t('pelicanTests.plans.runNow') }}
                </button>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="!!pending[plan.id]" :data-testid="`pelican-plan-toggle-${plan.id}`" @click="toggle(plan)">
                  {{ t(plan.enabled ? 'pelicanTests.plans.pause' : 'pelicanTests.plans.enable') }}
                </button>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="!!pending[plan.id]" :data-testid="`pelican-plan-edit-${plan.id}`" @click="openEditor(plan)">
                  <Icon name="edit" size="xs" />{{ t('pelicanTests.plans.edit') }}
                </button>
                <button type="button" class="btn btn-danger btn-sm" :disabled="!!pending[plan.id]" :data-testid="`pelican-plan-delete-${plan.id}`" @click="deleting = plan">
                  <Icon name="trash" size="xs" />{{ t('pelicanTests.plans.delete') }}
                </button>
              </div>
            </li>
          </ul>
        </section>
        <div v-show="view === 'plans'" class="space-y-1 px-5 text-sm text-ink-muted">
          <p>{{ t('pelicanTests.plans.hint') }}</p>
          <p>{{ t('pelicanTests.accountNote') }}</p>
        </div>

        <section v-show="view === 'showcase'" class="card settings-card" data-testid="pelican-showcase-settings">
          <p class="px-6 pt-6 text-ink-muted">{{ t('pelicanTests.showcase.hint') }}</p>
          <LoadingRegion v-if="!draft" class="space-y-4 p-5">
            <span v-for="n in 4" :key="n" class="block h-8 animate-pulse rounded-2xl bg-surface-2" />
          </LoadingRegion>
          <form v-else class="settings-form" @submit.prevent="saveSettings">
            <fieldset :disabled="savingSettings">
              <div class="enable-row">
                <span><strong>{{ t('pelicanTests.showcase.enabled') }}</strong><small>{{ t('pelicanTests.showcase.enabledHint') }}</small></span>
                <Toggle :aria-label="t('pelicanTests.showcase.enabled')" v-model="draft.enabled" data-testid="pelican-showcase-enabled" />
              </div>
              <div class="enable-row mt-5">
                <span><strong>{{ t('pelicanTests.showcase.apiEnabled') }}</strong><small>{{ t('pelicanTests.showcase.apiEnabledHint') }}</small></span>
                <Toggle v-model="draft.api_enabled" :aria-label="t('pelicanTests.showcase.apiEnabled')" data-testid="pelican-showcase-api-enabled" />
              </div>
              <p v-if="!draft.enabled" class="field-hint text-[var(--ritel-orange-deep)]" data-testid="pelican-showcase-api-requires-gallery">
                {{ t('pelicanTests.showcase.apiRequiresGallery') }}
              </p>
              <button type="button" class="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--ritel-primary)] hover:underline" data-testid="pelican-showcase-api-info" @click="showApiInfo = true">
                <Icon name="link" size="xs" />{{ t('pelicanTests.showcase.apiInfo') }}
              </button>
              <label class="field-label" for="pelican-showcase-max-items">{{ t('pelicanTests.showcase.maxItems') }}</label>
              <div class="relative">
                <input id="pelican-showcase-max-items" v-model.number="draft.max_items" type="number" min="1" max="100" required class="input w-full pr-12" data-testid="pelican-showcase-max-items" />
                <span class="unit">{{ t('pelicanTests.showcase.maxItemsUnit') }}</span>
              </div>
              <p class="field-hint">{{ t('pelicanTests.showcase.maxItemsHint') }}</p>
              <div class="enable-row mt-5 mb-0">
                <span><strong>{{ t('pelicanTests.showcase.autoCleanup') }}</strong><small>{{ t('pelicanTests.showcase.autoCleanupHint') }}</small></span>
                <Toggle :aria-label="t('pelicanTests.showcase.autoCleanup')" v-model="draft.auto_cleanup" data-testid="pelican-showcase-auto-cleanup" />
              </div>
              <template v-if="draft.auto_cleanup">
                <label class="field-label" for="pelican-showcase-retention">{{ t('pelicanTests.showcase.retentionDays') }}</label>
                <div class="relative">
                  <input id="pelican-showcase-retention" v-model.number="draft.retention_days" type="number" min="1" max="90" required class="input w-full pr-12" data-testid="pelican-showcase-retention-days" />
                  <span class="unit">{{ t('pelicanTests.showcase.retentionDaysUnit') }}</span>
                </div>
                <p class="field-hint">{{ t('pelicanTests.showcase.retentionDaysHint') }}</p>
              </template>
              <div class="settings-actions">
                <span>{{ settingsDirty ? t('pelicanTests.showcase.unsaved') : t('pelicanTests.showcase.savedState') }}</span>
                <button class="btn btn-secondary" :disabled="savingSettings || !settingsDirty" data-testid="pelican-showcase-save">
                  {{ t(savingSettings ? 'pelicanTests.showcase.saving' : 'pelicanTests.showcase.save') }}
                </button>
              </div>
            </fieldset>
          </form>
        </section>

      <section v-show="view === 'history'" data-testid="pelican-test-history">
        <div>
          <DataTable column-order-key="admin-pelican-history"
 :columns="openRecordColumns"
 :primary-columns="['time','group','model','result','cost','actions']"
 :data="results" :row-attrs="row => ({ 'data-testid': `pelican-result-${row.id}` })" row-key="id" :loading="resultsLoading">
<template #cell-time="{ row: result }"><div class="whitespace-nowrap">{{ formatDateTimeToMinute(result.started_at) }}</div></template>
<template #cell-group="{ row: result }"><div><strong :title="result.group_name">{{ result.group_name }}</strong></div></template>
<template #cell-model="{ row: result }"><div><code>{{ result.pelican_config?.model_id || '—' }}</code></div></template>
<template #cell-account="{ row: result }"><div>
                  <strong v-if="result.account_id" :title="accountName(result)">{{ accountName(result) }}</strong>
                  <span v-else class="text-muted">{{ t('pelicanTests.plans.noAccount') }}</span>
                  <small v-if="result.attempts.length" class="text-[var(--ritel-orange-deep)]">
                    {{ t('pelicanTests.history.tried', { accounts: result.attempts.map(attemptLabel).join('、') }) }}
                  </small>
                </div></template>
<template #cell-result="{ row: result }"><div>
                  <StatusBadge :status="result.status" :tone="result.status === 'success' ? 'success' : 'danger'" :label="t(result.status === 'success' ? 'pelicanTests.history.success' : 'pelicanTests.history.failed')" />
                  <small v-if="result.status !== 'success'" class="cell-note text-[var(--ritel-danger)]" :title="result.error_message">{{ result.error_message }}</small>
                </div></template>
<template #cell-duration="{ row: result }"><div class="whitespace-nowrap tabular-nums">{{ pelicanDurationLabel(t, result.latency_ms) }}</div></template>
<template #cell-cost="{ row: result }"><div class="whitespace-nowrap tabular-nums" :title="t('pelicanTests.cost.hint')" :data-testid="`pelican-result-cost-${result.id}`">{{ costLabel(result.cost_usd, result.cost_incomplete) }}</div></template>
<template #cell-actions="{ row: result }"><div class="whitespace-nowrap text-right">
                  <button v-if="result.status === 'success'" class="btn btn-ghost btn-sm" :data-testid="`pelican-result-view-${result.id}`" @click="openPreview(result)">
                    {{ t('pelicanTests.history.view') }}
                  </button>
                </div></template>
</DataTable>
          <div v-if="resultsLoaded && !resultsLoading && !results.length" class="empty-state"><Icon name="document" size="xl" /><p>{{ t('pelicanTests.history.empty') }}</p></div>
        </div>
        <InfiniteListSentinel data-testid="pelican-history-load-more" :loading="history.loading.value || history.loadingMore.value || history.refreshing.value" :error="history.error.value" :has-more="history.hasMore.value" @load-more="history.loadMore" @retry="history.retry" />
        <p class="px-5 pt-3 text-sm text-ink-muted">{{ t('pelicanTests.history.hint') }}</p>
      </section>
    </div>

    <BaseDialog
      :show="editor !== null"
      :title="t(editor?.id ? 'pelicanTests.editor.editTitle' : 'pelicanTests.editor.createTitle')"
      width="normal"
      @close="editor = null"
    >
      <form v-if="editor" id="pelican-test-editor" class="space-y-4" data-testid="pelican-test-editor" @submit.prevent="savePlan">
        <div>
          <label :id="'field-' + fieldLabelScope + '-1'" class="field-label mt-0">{{ t('pelicanTests.editor.group') }}</label>
          <Select :aria-labelledby="'field-' + fieldLabelScope + '-1'"
            v-model="editor.form.group_id"
            :options="groupOptions"
            :disabled="!!editor.id"
            searchable
            :placeholder="t('pelicanTests.editor.groupPlaceholder')"
            :aria-label="t('pelicanTests.editor.group')"
          />
          <p v-if="editor.id" class="field-hint">{{ t('pelicanTests.editor.groupLocked') }}</p>
          <p v-else-if="groupsLoadFailed" class="field-hint text-[var(--ritel-orange-deep)]">{{ t('pelicanTests.editor.groupsLoadFailed') }}</p>
        </div>
        <div>
          <label class="field-label mt-0" for="pelican-test-model">{{ t('pelicanTests.editor.model') }}</label>
          <input id="pelican-test-model" v-model.trim="editor.form.model_id" maxlength="100" class="input w-full" :placeholder="t('pelicanTests.editor.modelPlaceholder')" data-testid="pelican-test-model" />
          <p class="field-hint">{{ t('pelicanTests.editor.modelHint') }}</p>
        </div>
        <div>
          <div class="flex items-center justify-between">
            <label class="field-label mt-0" for="pelican-test-prompt">{{ t('pelicanTests.editor.prompt') }}</label>
            <button v-if="editor.form.prompt_mode !== 'random'" type="button" class="link-button text-xs" @click="editor.form.prompt = PELICAN_PROMPT">{{ t('pelicanTests.editor.resetPrompt') }}</button>
          </div>
          <PelicanPromptMode v-model="editor.form.prompt_mode" />
          <textarea v-if="editor.form.prompt_mode !== 'random'" id="pelican-test-prompt" v-model="editor.form.prompt" rows="3" maxlength="32000" class="input w-full" data-testid="pelican-test-prompt" />
          <p class="field-hint">{{ t('pelicanTests.editor.promptHint') }}</p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label :id="'field-' + fieldLabelScope + '-2'" class="field-label mt-0">{{ t('pelicanTests.editor.effort') }}</label>
            <Select :aria-labelledby="'field-' + fieldLabelScope + '-2'" v-model="editor.form.reasoning_effort" :options="effortOptions" :aria-label="t('pelicanTests.editor.effort')" />
          </div>
          <div>
            <label class="field-label mt-0" for="pelican-test-parallel">{{ t('pelicanTests.editor.parallel') }}</label>
            <input id="pelican-test-parallel" v-model.number="editor.form.parallel_count" type="number" min="1" max="8" class="input w-full" />
            <p class="field-hint">{{ t('pelicanTests.editor.parallelHint') }}</p>
          </div>
        </div>
        <div>
          <label :id="'field-' + fieldLabelScope + '-3'" class="field-label mt-0">{{ t('pelicanTests.editor.schedule') }}</label>
          <Select :aria-labelledby="'field-' + fieldLabelScope + '-3'" v-model="editor.schedule" :options="scheduleOptions" :aria-label="t('pelicanTests.editor.schedule')" data-testid="pelican-test-schedule" />
          <template v-if="editor.schedule === 'custom'">
            <label class="field-label" for="pelican-test-cron">{{ t('pelicanTests.editor.cron') }}</label>
            <input id="pelican-test-cron" v-model.trim="editor.form.cron_expression" class="input w-full font-mono" placeholder="*/30 * * * *" data-testid="pelican-test-cron" />
            <p class="field-hint">{{ t('pelicanTests.editor.cronHint') }}</p>
          </template>
        </div>
        <div class="enable-row mb-0">
          <span><strong>{{ t('pelicanTests.editor.enabled') }}</strong></span>
          <Toggle :aria-label="t('pelicanTests.editor.enabled')" v-model="editor.form.enabled" data-testid="pelican-test-enabled" />
        </div>
      </form>
      <template #footer>
        <div class="flex w-full justify-end gap-3">
          <button type="button" class="btn btn-secondary" @click="editor = null">{{ t('pelicanTests.editor.cancel') }}</button>
          <button type="submit" form="pelican-test-editor" class="btn btn-secondary" :disabled="savingPlan" data-testid="pelican-test-save">
            {{ t('pelicanTests.editor.save') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog
      :show="preview !== null"
      :title="previewTitle"
      width="full"
      content-class="h-[90dvh]"
      body-class="flex min-h-0 flex-col !overflow-hidden"
      close-on-click-outside
      @close="preview = null"
    >
      <div v-if="preview" class="flex min-h-0 flex-1 flex-col gap-3" data-testid="pelican-result-preview">
        <PelicanQuestionSnapshot :question="preview.result.pelican_config?.pelican_question" :actual-prompt="preview.result.pelican_config?.actual_prompt || preview.result.pelican_config?.prompt" />
        <div class="min-h-0 flex-1 overflow-hidden rounded-2xl bg-surface-2">
          <PelicanArtworkPreview v-if="preview.status === 'ready'" :html="preview.html" :title="previewTitle" />
          <div v-else class="flex h-full items-center justify-center p-6 text-sm text-muted">
            <span v-if="preview.status === 'loading'" class="animate-pulse" role="status" aria-busy="true">{{ t('pelicanTests.history.previewLoading') }}</span>
            <span v-else-if="preview.status === 'invalid'">{{ t('pelicanTests.history.invalidHtml') }}</span>
            <span v-else class="text-[var(--ritel-danger)]">{{ t('pelicanTests.history.previewLoadFailed') }}</span>
          </div>
        </div>
        <p class="shrink-0 text-xs text-muted">{{ t('pelicanTests.history.sandboxNote') }}</p>
      </div>
      <template #footer>
        <div class="flex w-full justify-end">
          <button type="button" class="btn btn-secondary" @click="preview = null">{{ t('pelicanTests.history.close') }}</button>
        </div>
      </template>
    </BaseDialog>

    <template v-if="showSelf">
      <PelicanSelfAdmin :groups="groups" :gallery-enabled="settings?.enabled" :groups-loading="groupsLoading"
        :groups-load-failed="groupsLoadFailed" @retry-groups="loadGroups()" @close="showSelf = false" />
      <DialogLoadError v-if="retry" @retry="retry" @close="showSelf = false" />
    </template>

    <PelicanQuestionBankDialog v-if="showBank" @close="showBank = false" />

    <PelicanShowcaseApiDialog
      :show="showApiInfo"
      :enabled="!!settings?.enabled && settings?.api_enabled === true"
      @close="showApiInfo = false"
    />

    <ConfirmDialog :busy="removePlanAction.busy.value"
      :show="deleting !== null"
      :title="t('pelicanTests.plans.deleteTitle')"
      :message="t('pelicanTests.plans.deleteConfirm')"
      :confirm-text="t('pelicanTests.plans.delete')"
      danger
      @confirm="removePlan"
      @cancel="deleting = null"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import DataTable from '@/components/common/DataTable.vue'
import PelicanQuestionBankDialog from '@/components/admin/account/PelicanQuestionBankDialog.vue'
import PelicanPromptMode from '@/components/admin/account/PelicanPromptMode.vue'
import PelicanQuestionSnapshot from '@/components/admin/account/PelicanQuestionSnapshot.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import PelicanArtworkPreview from '@/components/user/pelican/PelicanArtworkPreview.vue'
import PelicanShowcaseApiDialog from '@/components/user/pelican/PelicanShowcaseApiDialog.vue'
import { pelicanDurationLabel } from '@/components/user/pelican/pelicanShowcaseFormat'
import { adminAPI } from '@/api'
import {
  pelicanTestsAPI,
  type PelicanGroupTestAttempt,
  type PelicanGroupTestPlan,
  type PelicanGroupTestPlanInput,
  type PelicanGroupTestResult,
  type PelicanShowcaseSettings,
} from '@/api/admin/pelicanTests'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { AdminGroup, GroupPlatform } from '@/types'
import { extractApiErrorCode, extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTimeToMinute } from '@/utils/format'
import { PELICAN_PROMPT } from '@/utils/intelligenceTest'
import { extractPelicanHtml } from '@/utils/pelicanHtml'
import { platformBadgeLightClass, platformLabel } from '@/utils/platformColors'

const SCHEDULES = [
  { key: 'every15m', cron: '*/15 * * * *' },
  { key: 'every30m', cron: '*/30 * * * *' },
  { key: 'hourly', cron: '0 * * * *' },
  { key: 'every2h', cron: '0 */2 * * *' },
  { key: 'every6h', cron: '0 */6 * * *' },
  { key: 'daily', cron: '0 9 * * *' },
] as const
const EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh']
const POLL_MS = 15000

const { t } = useI18n()
const appStore = useAppStore()
const auth = useAuthStore()
const { lazy, retry } = useTaskDialogs()
const PelicanSelfAdmin = lazy(() => import('@/components/admin/account/PelicanSelfAdmin.vue'))
const showSelf = ref(false)

const plans = ref<PelicanGroupTestPlan[]>([])
const plansLoaded = ref(false)
const settings = ref<PelicanShowcaseSettings | null>(null)
const draft = ref<PelicanShowcaseSettings | null>(null)
const history = useInfiniteList<PelicanGroupTestResult>({
  keyOf: row => row.id, pageSize: 50,
  fetchPage: (page, signal) => pelicanTestsAPI.listResults(page, 50, 0, signal),
})
const { items: results, loading: resultsLoading } = history
const resultsLoaded = ref(false)
const groups = ref<AdminGroup[]>([])
const groupsLoading = ref(false)
const groupsLoadFailed = ref(false)
const loading = ref(false)
const savingSettings = ref(false)
const showApiInfo = ref(false)
const showBank = ref(false)
const savingPlan = ref(false)
const error = ref('')
const notice = ref('')
const pending = reactive<Record<number, string>>({})
const editor = ref<{ id: number | null; groupName: string; form: PelicanGroupTestPlanInput; schedule: string } | null>(null)
const deleting = ref<PelicanGroupTestPlan | null>(null)
const preview = ref<{ result: PelicanGroupTestResult; html: string; status: 'loading' | 'ready' | 'invalid' | 'error' } | null>(null)
let alive = true
let timer: ReturnType<typeof setInterval> | undefined
let polling = false

const settingsDirty = computed(() => !!draft.value && JSON.stringify(draft.value) !== JSON.stringify(settings.value))
const groupOptions = computed(() => {
  const options = groups.value.map((group) => ({ value: group.id, label: `${group.name} · ${platformLabel(group.platform)}` }))
  // An edited plan's group may be disabled or deleted; still show its name.
  const current = editor.value
  if (current?.id && !options.some((option) => option.value === current.form.group_id)) {
    options.unshift({ value: current.form.group_id, label: current.groupName })
  }
  return options
})
const effortOptions = computed(() => EFFORTS.map((value) => ({ value, label: effortLabel(value) })))
const scheduleOptions = computed(() => [
  ...SCHEDULES.map((schedule) => ({ value: schedule.cron, label: t(`pelicanTests.schedules.${schedule.key}`) })),
  { value: 'custom', label: t('pelicanTests.schedules.custom') },
])
const previewTitle = computed(() => (preview.value
  ? t('pelicanTests.history.previewTitle', { group: preview.value.result.group_name || '—', model: preview.value.result.pelican_config?.model_id || '—' })
  : ''))

// A preset keeps the cron in step; "custom" lets the admin type one.
watch(() => editor.value?.schedule, (schedule) => {
  if (editor.value && schedule && schedule !== 'custom') editor.value.form.cron_expression = schedule
})

function effortLabel(effort?: string) {
  return effort && EFFORTS.includes(effort) ? t(`pelicanShowcase.efforts.${effort}`) : '—'
}

function scheduleLabel(cron: string) {
  const preset = SCHEDULES.find((schedule) => schedule.cron === cron)
  return preset ? t(`pelicanTests.schedules.${preset.key}`) : cron
}

function accountName(result: PelicanGroupTestResult) {
  return result.account_name || `#${result.account_id}`
}

function costLabel(value: number | null | undefined, incomplete = false) {
  if (value == null) return t('pelicanTests.cost.unknown')
  const amount = value > 0 && value < 0.000001 ? '<$0.000001' : `$${value.toFixed(6)}`
  return incomplete ? t('pelicanTests.cost.partial', { amount }) : amount
}

function attemptLabel(attempt: PelicanGroupTestAttempt) {
  return attempt.account_name || `#${attempt.account_id}`
}

function isRunning(plan: PelicanGroupTestPlan) {
  return !!plan.running_until && new Date(plan.running_until).getTime() > Date.now()
}

function fail(err: unknown, fallback: string) {
  error.value = extractApiErrorMessage(err, fallback)
  notice.value = ''
}

function succeed(message: string) {
  notice.value = message
  error.value = ''
}

async function load() {
  if (loading.value) return
  loading.value = true
  try {
    const [planList, showcase] = await Promise.all([
      pelicanTestsAPI.listPlans(),
      pelicanTestsAPI.getShowcaseSettings(),
      loadResults(),
    ])
    if (!alive) return
    plans.value = planList
    plansLoaded.value = true
    settings.value = showcase
    // Keep an admin's unsaved edits across a refresh.
    if (!draft.value || !settingsDirty.value) draft.value = { ...showcase }
  } catch (err: unknown) {
    fail(err, t('pelicanTests.loadError'))
  } finally {
    loading.value = false
  }
}

// Refresh the current page in place so polling cannot grow the table indefinitely.
async function poll() {
  if (loading.value || polling || document.hidden) return
  polling = true
  try {
    const [planList] = await Promise.all([pelicanTestsAPI.listPlans(), loadResults(true)])
    if (!alive) return
    plans.value = planList
  } catch {
    // The next tick or a manual refresh tries again.
  } finally {
    polling = false
  }
}

async function loadResults(silent = false) {
  if (silent && (history.loading.value || history.loadingMore.value)) return
  if (silent) await history.refresh()
  else await history.reset()
  if (!history.error.value) resultsLoaded.value = true
  else if (!silent) fail(history.error.value, t('pelicanTests.loadError'))
}

async function saveSettings() {
  if (!draft.value || savingSettings.value) return
  savingSettings.value = true
  try {
    const saved = await pelicanTestsAPI.updateShowcaseSettings({ ...draft.value })
    settings.value = saved
    draft.value = { ...saved }
    succeed(t('pelicanTests.showcase.saved'))
    // The sidebar entry for users follows the public flag.
    await appStore.fetchPublicSettings(true)
  } catch (err: unknown) {
    fail(err, t('pelicanTests.showcase.saveFailed'))
  } finally {
    savingSettings.value = false
  }
}

function openSelfAdmin() {
  showSelf.value = true
  void loadGroups()
}

async function loadGroups() {
  if (groupsLoading.value) return
  groupsLoading.value = true
  groupsLoadFailed.value = false
  try {
    const all = await adminAPI.groups.getAll()
    groups.value = all.filter(group => group.status === 'active')
  } catch {
    groupsLoadFailed.value = true
  } finally {
    groupsLoading.value = false
  }
}

function inputFrom(plan: PelicanGroupTestPlan): PelicanGroupTestPlanInput {
  return {
    group_id: plan.group_id,
    model_id: plan.model_id,
    cron_expression: plan.cron_expression,
    enabled: plan.enabled,
    prompt: plan.pelican_config?.prompt || PELICAN_PROMPT,
    prompt_mode: plan.pelican_config?.prompt_mode || 'custom',
    reasoning_effort: plan.pelican_config?.reasoning_effort || 'medium',
    parallel_count: plan.pelican_config?.parallel_count || 1,
  }
}

function openEditor(plan?: PelicanGroupTestPlan) {
  const form: PelicanGroupTestPlanInput = plan
    ? inputFrom(plan)
    : { group_id: 0, model_id: '', cron_expression: SCHEDULES[1].cron, enabled: true, prompt: PELICAN_PROMPT, reasoning_effort: 'medium', parallel_count: 1 }
  const schedule = SCHEDULES.some((preset) => preset.cron === form.cron_expression) ? form.cron_expression : 'custom'
  editor.value = { id: plan?.id ?? null, groupName: plan?.group_name ?? '', form, schedule }
  if (!groups.value.length || groupsLoadFailed.value) void loadGroups()
}

async function savePlan() {
  const current = editor.value
  if (!current || savingPlan.value) return
  const form = current.form
  if (!form.group_id || !form.model_id.trim() || (form.prompt_mode !== 'random' && !form.prompt.trim()) || !form.cron_expression.trim()) {
    fail(null, t('pelicanTests.editor.required'))
    return
  }
  savingPlan.value = true
  try {
    const input = { ...form, parallel_count: Number(form.parallel_count) || 1 }
    if (current.id) {
      await pelicanTestsAPI.updatePlan(current.id, input)
      succeed(t('pelicanTests.editor.updated'))
    } else {
      await pelicanTestsAPI.createPlan(input)
      succeed(t('pelicanTests.editor.created'))
    }
    editor.value = null
    plans.value = await pelicanTestsAPI.listPlans()
  } catch (err: unknown) {
    fail(err, t('pelicanTests.editor.saveFailed'))
  } finally {
    savingPlan.value = false
  }
}

async function toggle(plan: PelicanGroupTestPlan) {
  // A plan carried over without a model needs one before it can run.
  if (!plan.enabled && !plan.model_id) {
    openEditor(plan)
    if (editor.value) editor.value.form.enabled = true
    return
  }
  pending[plan.id] = 'toggle'
  try {
    await pelicanTestsAPI.updatePlan(plan.id, { ...inputFrom(plan), enabled: !plan.enabled })
    plans.value = await pelicanTestsAPI.listPlans()
  } catch (err: unknown) {
    fail(err, t('pelicanTests.plans.actionFailed'))
  } finally {
    delete pending[plan.id]
  }
}

async function runNow(plan: PelicanGroupTestPlan) {
  pending[plan.id] = 'run'
  try {
    await pelicanTestsAPI.runPlan(plan.id)
    succeed(t('pelicanTests.plans.runStarted'))
    plans.value = await pelicanTestsAPI.listPlans()
  } catch (err: unknown) {
    if (extractApiErrorCode(err) === 'PELICAN_GROUP_TEST_PLAN_RUNNING') fail(null, t('pelicanTests.plans.alreadyRunning'))
    else fail(err, t('pelicanTests.plans.actionFailed'))
  } finally {
    delete pending[plan.id]
  }
}

function removePlan() {
  return removePlanAction.run(async (isCurrent) => {
    const plan = deleting.value
    if (!plan) return
    pending[plan.id] = 'delete'
    try {
      await pelicanTestsAPI.deletePlan(plan.id)
      if (!isCurrent()) return
      plans.value = plans.value.filter((item) => item.id !== plan.id)
      deleting.value = null
      succeed(t('pelicanTests.plans.deleted'))
      await loadResults()
      if (!isCurrent()) return
    } catch (err: unknown) {
      if (!isCurrent()) return
      fail(err, t('pelicanTests.plans.actionFailed'))
    } finally {
      delete pending[plan.id]
    }
  })
}

async function openPreview(result: PelicanGroupTestResult) {
  preview.value = { result, html: '', status: 'loading' }
  try {
    const full = await pelicanTestsAPI.getResult(result.id)
    if (preview.value?.result.id !== result.id) return
    const html = extractPelicanHtml(full.response_text || '')
    preview.value = { result: full, html, status: html ? 'ready' : 'invalid' }
  } catch {
    if (preview.value?.result.id === result.id) preview.value = { result, html: '', status: 'error' }
  }
}

onMounted(() => {
  void load()
  timer = setInterval(poll, POLL_MS)
})
onBeforeUnmount(() => {
  alive = false
  if (timer) clearInterval(timer)
})

const view = ref<'plans' | 'history' | 'showcase'>('plans')
const views = computed(() => (['plans', 'history', 'showcase'] as const).map(value => ({ value, label: t(`pelicanTests.${value}.title`) })))
const openRecordColumns = computed(() => [{ key: 'time', label: t('pelicanTests.history.time'), sortable: false },
  { key: 'group', label: t('pelicanTests.history.group'), sortable: false },
  { key: 'model', label: t('pelicanTests.history.model'), sortable: false },
  { key: 'account', label: t('pelicanTests.history.account'), sortable: false },
  { key: 'result', label: t('pelicanTests.history.result'), sortable: false },
  { key: 'duration', label: t('pelicanTests.history.duration'), sortable: false },
  { key: 'cost', label: t('pelicanTests.cost.column'), sortable: false },
  { key: 'actions', label: t('common.actions'), sortable: false }])

// Direct confirmations share one execution and stale-context contract.
const removePlanAction = useConfirmedAction(() => ({ active: deleting.value !== null, identity: deleting.value?.id }))
watch(() => ({ active: deleting.value !== null, identity: JSON.stringify(deleting.value?.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { deleting.value = null } }, { flush: 'sync' })
</script>

<style scoped>
.pelican-tests { @apply w-full min-w-0 text-ink; }
.settings-card, .plans-card { @apply min-w-0 overflow-hidden; }
.settings-form { max-width: 720px; padding: 20px 24px 24px; }
.enable-row { @apply mb-2 flex items-center justify-between gap-4; }
.enable-row strong { @apply block text-sm font-medium; }
.enable-row small { @apply mt-1 block text-sm leading-relaxed text-muted; }
.field-label { @apply mb-2 mt-5 block text-sm font-medium text-ink; }
.field-hint { @apply mt-2 text-sm leading-relaxed text-muted; }
.unit { @apply pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted; }
.settings-actions { @apply mt-5 flex items-center justify-between pt-4; }
.settings-actions span { @apply text-sm text-muted; }
.plan-row { @apply flex flex-wrap items-start justify-between gap-4 px-5 py-4; }
.plan-main { @apply flex min-w-0 items-start gap-3; flex: 1 1 20rem; }
.group-icon { @apply grid h-9 w-9 shrink-0 place-items-center rounded-2xl; }
.plan-title { @apply flex flex-wrap items-center gap-2; }
.plan-title strong { @apply truncate text-sm font-semibold; max-width: 100%; }
.plan-meta { @apply mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted; }
.plan-meta code, td code { @apply rounded bg-surface-2 px-1.5 py-0.5 font-mono text-sm text-ink; }
.plan-warning { @apply mt-2 text-sm text-[var(--ritel-orange-deep)]; }
.plan-last { @apply mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink; }
.plan-last .truncate { max-width: 100%; }
.plan-next { @apply mt-1 text-sm text-muted; }
.result-dot { @apply inline-block h-2 w-2 rounded-full; }
.dot-ok { @apply bg-[var(--ritel-leaf)]; }
.dot-bad { @apply bg-[var(--ritel-danger)]; }
.plan-actions { @apply ml-auto flex shrink-0 flex-wrap items-center gap-1; }
.link-button { @apply text-[var(--ritel-primary)] hover:underline; }
.empty-state { @apply flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted; }
.error-banner { @apply mb-4 rounded-2xl bg-surface-2 p-3 text-sm text-[var(--ritel-danger)]; }
.success-banner { @apply mb-4 rounded-2xl bg-surface-2 p-3 text-sm text-[var(--ritel-leaf-deep)]; }
</style>
