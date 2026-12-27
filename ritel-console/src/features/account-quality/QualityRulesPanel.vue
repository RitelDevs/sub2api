<template>
  <section class="workspace-panel rules-panel" aria-labelledby="quality-rules-heading">
    <h2 id="quality-rules-heading" class="sr-only">{{ t('qualityOps.ruleLibrary') }}</h2>
    <div class="filter-controls">
      <SearchInput v-model="store.search" class="rule-search" :label="t('qualityOps.search')" :placeholder="t('qualityOps.searchRule')" />
      <label class="rule-check-all">
        <input
          type="checkbox"
          data-testid="quality-select-rules"
          :checked="allFilteredSelected"
          :indeterminate="someFilteredSelected && !allFilteredSelected"
          :disabled="!selectablePlans.length || busy"
          @change="toggleFilteredSelection"
        />
        {{ t('qualityOps.selectFilteredRules') }}
      </label>
      <button v-if="selectedRuleIds.length" type="button" class="btn btn-ghost" :disabled="busy" data-testid="quality-clear-rules" @click="selectedRuleIds = []">
        {{ t('qualityOps.clearAccountSelection') }}
      </button>
      <div class="rule-bulk-actions">
        <span aria-live="polite" :class="{ 'sr-only': !selectedRuleIds.length }">{{ t('qualityOps.rulesSelected', { count: selectedRuleIds.length }) }}</span>
        <button
          type="button"
          class="btn btn-secondary"
          data-testid="quality-bulk-edit"
          :disabled="!contextPlans.length || busy || selectedRulesPending"
          @click="emit('bulk-edit')"
        >
          <Icon name="edit" size="sm" />
          {{ t('qualityOps.bulkEdit') }}
        </button>
        <button
          v-show="selectedRuleIds.length"
          type="button"
          class="btn btn-danger"
          data-testid="quality-bulk-delete"
          :disabled="!selectedRuleIds.length || busy || selectedRulesPending"
          @click="emit('delete', selectedRuleIds)"
        >
          {{ t('qualityOps.bulkDelete') }}
        </button>
      </div>
    </div>
    <div class="rules-scroll" data-testid="rules-scroll" :aria-busy="store.rulesLoading">
      <div v-if="store.rulesError" class="panel-error" role="alert">
        {{ store.rulesError }}
        <button @click="store.refreshRules(true)">{{ t('qualityOps.retry') }}</button>
      </div>
      <div
        v-if="!store.rulesLoaded && store.rulesLoading"
        class="skeleton-stack"
        role="status"
        :aria-label="t('qualityOps.loading')"
      >
        <div v-for="n in 4" :key="n" class="rule-skeleton">
          <span />
          <span />
          <span />
        </div>
      </div>
      <section
        v-if="templates.length"
        class="template-section"
        data-testid="quality-templates"
        :aria-label="t('qualityOps.templateSection')"
      >
        <AppHeading variant="minor" as="h3" class="template-section-title">
          {{ t('qualityOps.templateSection') }}
          <span>{{ t('qualityOps.templateSectionHint') }}</span>
        </AppHeading>
        <article v-for="tpl in templates" :key="tpl.id" class="template-card" :data-template-id="tpl.id">
          <div class="rule-card-top">
            <span class="account-avatar template-avatar"><Icon name="users" size="sm" /></span>
            <span class="min-w-0 flex-1">
              <strong :title="templateFilterSummary(tpl)" data-testid="quality-template-filter">
                {{ templateFilterSummary(tpl) }}
              </strong>
              <span class="rule-meta">
                {{ t('qualityOps.templateTag', { id: tpl.id }) }}
                <span>·</span>
                {{ t('qualityOps.templateCovered', { count: tpl.plan_ids.length }) }}
              </span>
            </span>
            <Toggle
              :model-value="tpl.enabled"
              size="small"
              :disabled="busy || !!templatePending[tpl.id]"
              :title="t('qualityOps.templatePauseHint')"
              :aria-label="`${templateFilterSummary(tpl)} · ${t(tpl.enabled ? 'qualityOps.activeShort' : 'qualityOps.paused')}`"
              data-testid="quality-template-toggle"
              @update:model-value="toggleTemplate(tpl)"
            />
          </div>
          <div class="rule-model">
            <code v-for="model in ruleModels(tpl)" :key="model">{{ model }}</code>
            <span v-if="tpl.pelican_config?.question_kind === STATE_PROBE_QUESTION" class="probe-tag">
              {{ t('qualityOps.probeTag') }}
            </span>
          </div>
          <div class="rule-target" :title="policyTarget(tpl.pelican_config?.quality)">
            <Icon name="shield" size="xs" />
            <span>{{ policyTarget(tpl.pelican_config?.quality) }}</span>
          </div>
          <footer class="rule-actions">
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              :disabled="busy || !!templatePending[tpl.id]"
              data-testid="quality-template-edit"
              @click="emit('edit-template', tpl)"
            >
              {{ t('qualityOps.editShort') }}
            </button>
          </footer>
        </article>
      </section>
      <article
        v-for="plan in filteredPlans"
        :key="plan.id"
        class="rule-card"
        :class="{ selected: store.selectedPlanId === plan.id, checked: selectedRuleIds.includes(plan.id) }"
        :data-plan-id="plan.id"
      >
        <div class="rule-card-top">
          <label class="rule-checkbox">
            <input
              :aria-labelledby="'field-' + fieldLabelScope + '-nested-1' + '-' + plan.id"
              v-model="selectedRuleIds"
              type="checkbox"
              :value="plan.id"
              :disabled="busy || !!pending[plan.id] || isAdmission(plan)"
              :aria-label="t('qualityOps.selectRule', { account: name(plan), id: plan.id })"
            />
          </label>
          <button
            class="rule-select"
            :aria-pressed="store.selectedPlanId === plan.id"
            @click="emit('records', plan.id)"
          >
            <BrandShape v-bind="markFor(name(plan))" :size="40" aria-hidden="true">
              {{ name(plan).slice(0, 1) }}
            </BrandShape>
            <span class="min-w-0">
              <strong :id="'field-' + fieldLabelScope + '-nested-1' + '-' + plan.id" :title="name(plan)">
                {{ name(plan) }}
              </strong>
              <span class="rule-meta">
                #{{ plan.account_id }}
                <span>·</span>
                {{ t('qualityOps.rule') }} {{ plan.id }}
              </span>
            </span>
          </button>
          <Toggle
            :model-value="plan.enabled"
            size="small"
            data-testid="quality-rule-toggle"
            :disabled="busy || !!pending[plan.id] || isAdmission(plan)"
            :title="t(plan.enabled ? 'qualityOps.pause' : 'qualityOps.enable')"
            :aria-label="`${name(plan)} · ${t(plan.enabled ? 'qualityOps.pause' : 'qualityOps.enable')}`"
            @update:model-value="toggle(plan)"
          />
        </div>
        <p
          v-if="plan.pelican_config?.rule_name"
          class="rule-target"
          :title="plan.pelican_config.rule_name"
          data-testid="quality-rule-name"
        >
          {{ plan.pelican_config.rule_name }}
        </p>
        <div class="rule-model">
          <code v-for="model in ruleModels(plan)" :key="model">{{ model }}</code>
          <span v-if="isProbePlan(plan)" class="probe-tag" data-testid="quality-probe-tag">
            {{ t('qualityOps.probeTag') }}
          </span>
          <span v-if="planTemplate[plan.id]" class="template-tag" data-testid="quality-template-tag">
            {{ t('qualityOps.templateTag', { id: planTemplate[plan.id] }) }}
          </span>
          <span v-if="running(plan)" class="running-label">{{ t('qualityOps.running') }}</span>
        </div>
        <div class="rule-target" :title="planGroups(plan)">
          <Icon name="users" size="xs" />
          <span>{{ planGroups(plan) }}</span>
        </div>
        <div class="rule-schedule">
          <span>{{ t('qualityOps.nextRun') }}</span>
          <time :datetime="plan.next_run_at || undefined">{{ plan.enabled ? date(plan.next_run_at) : '—' }}</time>
        </div>
        <div
          v-if="
            !isProbePlan(plan) &&
            plan.pelican_config?.question_kind !== 'ciallo' &&
            !plan.pelican_config?.quality?.judge
          "
          class="rule-warning"
        >
          {{ t('qualityOps.configureJudge') }}
        </div>
        <footer class="rule-actions">
          <button type="button" class="btn btn-secondary btn-sm" @click="emit('history', plan)">
            {{ t('qualityOps.historyShort') }}
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            data-testid="quality-rule-edit"
            :disabled="!!pending[plan.id] || isAdmission(plan)"
            @click="emit('edit', plan)"
          >
            {{ t('qualityOps.editShort') }}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" :disabled="!!pending[plan.id] || !plan.enabled || running(plan)" @click="run(plan)">
            {{ pending[plan.id] === 'run' ? t('qualityOps.submitting') : t('qualityOps.runShort') }}
          </button>
          <MoreActions class="ml-auto">
          <button
            type="button"
            class="btn btn-ghost justify-start"
            data-testid="quality-rule-copy"
            :disabled="busy || !!pending[plan.id] || !canCopyRules || !isReusable(plan)"
            :title="
              t(
                !canCopyRules
                  ? 'qualityOps.copyPermission'
                  : isAdmission(plan)
                    ? 'qualityOps.copyUnsupported'
                    : 'qualityOps.copy'
              )
            "
            @click="emit('copy', plan)"
          >
            {{ t('qualityOps.copy') }}
          </button>
          <button
            type="button"
            class="btn btn-ghost justify-start"
            data-testid="quality-rule-save-preset"
            :disabled="busy || !!pending[plan.id] || !canCopyRules || !isReusable(plan)"
            :title="t(!canCopyRules ? 'qualityOps.reusePermission' : 'qualityOps.savePreset')"
            @click="emit('preset', plan)"
          >
            {{ t('qualityOps.savePreset') }}
          </button>
          </MoreActions>
        </footer>
      </article>
      <div
        v-if="store.rulesLoaded && !filteredPlans.length && (contextPlans.length || !templates.length)"
        class="panel-empty"
      >
        <Icon name="inbox" size="lg" />
        <p>{{ contextPlans.length ? t('qualityOps.noMatchingRules') : t('qualityOps.empty') }}</p>
        <button v-if="!contextPlans.length" class="btn btn-secondary" @click="emit('create')">
          {{ t('qualityOps.create') }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import { storeToRefs } from 'pinia'
import type { ScheduledTestPlan } from '@/types'
import type { QualityRuleTemplate } from '@/api/admin/accountQuality'
import MoreActions from '@/components/common/MoreActions.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Toggle from '@/components/common/Toggle.vue'
import { STATE_PROBE_QUESTION } from '@/utils/intelligenceTest'
import { date, isAdmission, isReusable, ruleModels } from './qualityRules'
import type { QualitySession } from './useQualitySession'
import { useQualityPresentation } from './useQualityPresentation'
import { useQualityRuleActions } from './useQualityRuleActions'

const props = defineProps<{ contextPlans: ScheduledTestPlan[]; session: QualitySession }>()
const emit = defineEmits<{
  create: []
  records: [id: number | null]
  history: [plan: ScheduledTestPlan]
  edit: [plan: ScheduledTestPlan]
  'edit-template': [template: QualityRuleTemplate]
  'bulk-edit': []
  delete: [ids: number[]]
  copy: [plan: ScheduledTestPlan]
  preset: [plan: ScheduledTestPlan]
}>()
const { t } = useI18n()
const fieldLabelScope = useId()
const store = useAccountQualityStore()
const { templates } = storeToRefs(store)
const { selectedRuleIds, selectedRulesPending, busy, pending, canCopyRules, name, planTemplate } = props.session
const { templateFilterSummary, policyTarget, isProbePlan, planGroups } = useQualityPresentation()
const { toggleTemplate, toggle, run, templatePending } = useQualityRuleActions(props.session)
function running(plan: ScheduledTestPlan) {
  return !!plan.running_until && Date.parse(plan.running_until) > Date.now()
}
const filteredPlans = computed(() => {
  const query = store.search.trim().toLowerCase()
  return props.contextPlans.filter(
    (p) =>
      !query ||
      `${name(p)} ${p.account_id} ${p.id} ${p.model_id} ${p.pelican_config?.rule_name || ''}`
        .toLowerCase()
        .includes(query)
  )
})
const selectablePlans = computed(() =>
  filteredPlans.value.filter((plan) => !pending.value[plan.id] && !isAdmission(plan))
)
const allFilteredSelected = computed(
  () =>
    selectablePlans.value.length > 0 &&
    selectablePlans.value.every((plan) => selectedRuleIds.value.includes(plan.id))
)
const someFilteredSelected = computed(() =>
  selectablePlans.value.some((plan) => selectedRuleIds.value.includes(plan.id))
)
function toggleFilteredSelection() {
  if (busy.value) return
  const ids = new Set(selectablePlans.value.map((plan) => plan.id))
  selectedRuleIds.value = allFilteredSelected.value
    ? selectedRuleIds.value.filter((id) => !ids.has(id))
    : [...new Set([...selectedRuleIds.value, ...ids])]
}
</script>

<style scoped>
.rule-search { flex: 0 1 22rem; }
.rule-check-all { display: inline-flex; min-height: 44px; align-items: center; gap: 10px; cursor: pointer; }
.rule-bulk-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; color: var(--ritel-muted); }
.rules-scroll { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: var(--ritel-gap); }
.rules-scroll > :is(.panel-error, .panel-empty, .skeleton-stack, .template-section) { grid-column: 1 / -1; }
.template-section { display: grid; grid-template-columns: inherit; gap: var(--ritel-gap); }
.template-section-title { display: flex; grid-column: 1 / -1; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; font-size: 1.0625rem; }
.template-section-title span { color: var(--ritel-muted); font-size: .875rem; font-weight: 400; }
.rule-card, .template-card { display: flex; min-width: 0; flex-direction: column; gap: 14px; padding: 22px; border-radius: 28px; background: var(--ritel-surface-1); transition: background-color var(--ritel-duration-fx); }
.template-card { background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.rule-card:is(.selected, .checked) { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.rule-card-top { display: flex; align-items: center; gap: 12px; }
.rule-checkbox { display: inline-flex; min-height: 44px; flex: none; align-items: center; }
.rule-select { display: flex; min-width: 0; flex: 1; align-items: center; gap: 12px; text-align: left; }
.account-avatar { display: inline-grid; flex: none; width: 40px; height: 40px; place-items: center; border-radius: 20px; background: var(--ritel-surface-1); }
.rule-card-top strong { display: block; overflow: hidden; font-size: 1.0625rem; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.rule-meta { display: flex; gap: 6px; color: var(--ritel-muted); font-size: .875rem; font-variant-numeric: tabular-nums; }
.rule-model { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: .875rem; }
.rule-model code { min-width: 0; padding: 4px 10px; border-radius: 12px; background: var(--ritel-surface-3); overflow-wrap: anywhere; }
.template-card .rule-model code { background: var(--ritel-surface-1); }
.probe-tag, .template-tag { padding: 4px 10px; border-radius: 12px; }
.probe-tag { background: var(--ritel-violet-container); color: var(--ritel-on-violet-container); }
.template-tag { background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.running-label { color: var(--ritel-primary); font-weight: 600; }
.rule-target { display: flex; min-width: 0; align-items: center; gap: 8px; color: var(--ritel-muted); font-size: .875rem; }
.rule-target span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.template-card :is(.rule-target, .rule-meta) { color: inherit; opacity: .8; }
.rule-schedule { display: flex; justify-content: space-between; gap: 12px; color: var(--ritel-muted); font-size: .875rem; font-variant-numeric: tabular-nums; }
.rule-warning { color: var(--ritel-orange-deep); font-size: .875rem; }
.rule-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: auto; }
.skeleton-stack { display: grid; grid-template-columns: inherit; gap: var(--ritel-gap); }
.rule-skeleton { display: grid; gap: 14px; padding: 24px; border-radius: 28px; background: var(--ritel-surface-1); }
.rule-skeleton span { height: 14px; border-radius: 7px; background: var(--ritel-surface-3); animation: quality-pulse 1.7s ease-in-out infinite; }
.rule-skeleton span:first-child { width: 70%; height: 22px; }
@keyframes quality-pulse { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .rule-skeleton span { animation: none; } }
</style>
<style scoped src="./qualityPanels.css"></style>
