<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import { useAnnualWrapped } from '@/features/user-wrapped/useAnnualWrapped'
import { containsApiKey } from '@/utils/maskApiKey'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import DayBars from '@/components/brand/DayBars.vue'
import MetricTile from '@/components/brand/MetricTile.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import WavyProgress from '@/components/brand/WavyProgress.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import {
  WRAPPED_SKILL_URL,
  buildWrappedSkillPrompt,
  buildWrappedYearOptions,
  formatMonthShortDate,
  formatWrappedCompactTokens,
  formatWrappedMoney,
  formatWrappedTokens,
  isCjkLocale,
  resolveDefaultWrappedYear,
  scaledMonthBarMetric,
  type WrappedChartScale,
  type WrappedPosterStyle,
} from '@/features/user-wrapped/skillPrompt'

const { t, locale } = useI18n()
const { copied, copyToClipboard } = useClipboard()

const yearOptions = buildWrappedYearOptions()
const selectedYear = ref<number>(resolveDefaultWrappedYear())
const chartScale = ref<WrappedChartScale>('pow')
const posterStyle = ref<WrappedPosterStyle>('m3e')
const selectedMonthIndex = ref<number>(0)

const { allowed, wrapped, loading, error, load } = useAnnualWrapped(selectedYear)
const bars = ref<{ shown: number } | null>(null)
const promptDetails = ref<HTMLDetailsElement>()
const lastPrompt = ref('')
watch(wrapped, data => {
  if (!data) return
  const firstActive = data.monthly.findIndex(month => month.requests > 0)
  selectedMonthIndex.value = data.summary.peak_month > 0 ? data.summary.peak_month - 1 : Math.max(0, firstActive)
})

const hasUsage = computed(() => (wrapped.value?.summary.requests ?? 0) > 0)
const heroTokens = computed(() => formatWrappedTokens(wrapped.value?.summary.total_tokens ?? 0, locale.value))
const outputTokensText = computed(() =>
  formatWrappedCompactTokens(wrapped.value?.summary.output_tokens ?? 0, wrapped.value?.summary.total_tokens ?? 0, locale.value)
)

const debitHint = computed(() => {
  const debit = wrapped.value?.summary.wallet_debit
  if (!Number.isFinite(debit)) return t('usageWrapped.missingDebit')
  return t(debit === 0 ? 'usageWrapped.noReceipts' : 'usageWrapped.receiptsOnly')
})

const formattedRequests = computed(() => {
  const count = wrapped.value?.summary.requests ?? 0
  if (isCjkLocale(locale.value) && count >= 10_000) {
    return t('usageWrapped.requestsUnitWan', { value: (count / 10_000).toFixed(1) })
  }
  return count.toLocaleString('en-US')
})

const requestsHint = computed(() => {
  const sum = wrapped.value?.summary
  if (!sum) return ''
  if (sum.peak_day && sum.peak_day_tokens > 0) {
    return t('usageWrapped.requestsPeakDay', {
      day: formatMonthShortDate(sum.peak_day),
      tokens: formatWrappedCompactTokens(sum.peak_day_tokens, sum.total_tokens, locale.value),
    })
  }
  if (sum.image_count > 0) return t('usageWrapped.requestsWithImages', { count: sum.image_count.toLocaleString('en-US') })
  return ''
})

const scaleOptions = computed(() => [
  { value: 'pow' as const, label: t('usageWrapped.scalePow') },
  { value: 'lin' as const, label: t('usageWrapped.scaleLin') },
])

const monthBarPoints = computed(() => {
  const data = wrapped.value
  if (!data) return []
  return data.monthly.map(item => ({
    key: `${data.year}-${item.month}`,
    month: item.month,
    label: t('usageWrapped.monthFull', { year: data.year, month: String(item.month).padStart(2, '0') }),
    tick: t('usageWrapped.monthTick', { month: item.month }),
    tokens: item.tokens,
    requests: item.requests,
    actualCost: item.actual_cost,
    topModel: containsApiKey(item.top_model) ? '' : item.top_model,
    value: scaledMonthBarMetric(item.tokens, chartScale.value),
  }))
})

const activeMonth = computed(() => monthBarPoints.value[bars.value?.shown ?? selectedMonthIndex.value] ?? null)

const activeMonthReadout = computed(() => {
  const m = activeMonth.value
  if (!m || !wrapped.value) return ''
  if (m.tokens <= 0 && m.requests <= 0) return t('usageWrapped.monthNoData', { month: m.label })
  return t('usageWrapped.monthSummary', {
    month: m.label,
    tokens: formatWrappedCompactTokens(m.tokens, wrapped.value.summary.total_tokens, locale.value),
    requests: m.requests.toLocaleString('en-US'),
    cost: formatWrappedMoney(m.actualCost),
  })
})

const topModels = computed(() => {
  const items = wrapped.value?.top_models ?? []
  const maxTok = Math.max(...items.map(item => item.tokens), 1)
  return items.map(item => ({
    ...item,
    name: !item.model || containsApiKey(item.model) ? t('common.unknown') : item.model,
    mark: markFor(item.model),
    widthPct: item.tokens / maxTok * 100,
    tokensText: formatWrappedCompactTokens(item.tokens, wrapped.value?.summary.total_tokens ?? 0, locale.value),
  }))
})

const topModelsShare = computed(() => {
  const total = wrapped.value?.summary.total_tokens
  if (!total) return '—'
  const tokens = topModels.value.reduce((sum, item) => sum + item.tokens, 0)
  return (100 * tokens / total).toFixed(1)
})

const skillPublished = import.meta.env.VITE_WRAPPED_SKILL_READY === 'true'
const skillPrompt = computed(() => buildWrappedSkillPrompt(posterStyle.value, locale.value, selectedYear.value, skillPublished))

const copiedCurrent = computed(() => copied.value && lastPrompt.value === skillPrompt.value)
const styleChoices = computed(() => [
  { value: 'm3e' as const, label: t('usageWrapped.styleM3E') },
  { value: 'editorial' as const, label: t('usageWrapped.styleEditorial') },
])

function formatBarAria(scaled: number): string {
  const found = monthBarPoints.value.find(p => p.value === scaled)
  if (!found || !wrapped.value) return ''
  return formatWrappedCompactTokens(found.tokens, wrapped.value.summary.total_tokens, locale.value)
}

async function copySkillPrompt() {
  lastPrompt.value = skillPrompt.value
  const success = await copyToClipboard(lastPrompt.value, t('usageWrapped.copyToast'))
  if (!success && promptDetails.value) promptDetails.value.open = true
}
</script>

<template>
  <AppLayout>
    <template v-if="allowed" #actions>
      <div class="wrapped-actions">
        <select v-model.number="selectedYear" class="input wrapped-year" :aria-label="t('usageWrapped.yearLabel')" data-testid="wrapped-year-select">
          <option v-for="y in yearOptions" :key="y" :value="y">{{ t('usageWrapped.yearOption', { year: y }) }}</option>
        </select>
        <RefreshButton :spinning="loading" :disabled="loading" @click="load(true)" />
      </div>
    </template>

    <div v-if="allowed" class="wrapped-stack">
      <LoadingSpinner v-if="!error && !wrapped" />

      <section v-else-if="error" class="card card-body wrapped-error" role="alert">
        <p>{{ t('usageWrapped.loadError') }}</p>
        <button type="button" class="btn btn-primary" @click="load(true)">{{ t('usageWrapped.retry') }}</button>
      </section>

      <EmptyState
        v-else-if="wrapped && !hasUsage"
        shape="sunny"
        tone="orange"
        icon="chart"
        :title="t('usageWrapped.emptyTitle', { year: selectedYear })"
        :description="t('usageWrapped.emptyDescription')"
        :action-text="t('usageWrapped.manageKeys')"
        action-to="/keys"
        :action-icon="false"
      />

      <template v-else-if="wrapped">
        <section class="wrapped-tier1" :aria-label="t('usageWrapped.title')">
          <article class="card card-body wrapped-hero">
            <span class="wrapped-hero-wm" aria-hidden="true" />
            <div class="wrapped-hero-top">
              <span class="wrapped-hero-label">{{ t('usageWrapped.totalTokens') }}</span>
              <span class="wrapped-hero-pill">{{ t('usageWrapped.scopeBadge') }} · {{ heroTokens.raw }}</span>
            </div>
            <div class="wrapped-hero-main">
              <div class="wrapped-hero-figure">
                <span class="ritel-number-display wrapped-hero-num" data-testid="wrapped-total-tokens">{{ heroTokens.main }}</span>
                <span v-if="heroTokens.unit" class="wrapped-hero-unit">{{ heroTokens.unit }}</span>
              </div>
              <span class="wrapped-hero-out">{{ t('usageWrapped.outputTokens', { value: outputTokensText }) }}</span>
            </div>
            <div v-if="wrapped.summary.input_tokens + wrapped.summary.cache_read_tokens + wrapped.summary.cache_creation_tokens > 0" class="wrapped-wave">
              <div class="wrapped-wave-meta">
                <span>{{ t('usageWrapped.cacheHit', { rate: wrapped.summary.cache_hit_rate.toFixed(1) }) }}</span>
              </div>
              <WavyProgress :value="wrapped.summary.cache_hit_rate" :label="t('usageWrapped.cacheHitRate')" />
            </div>
          </article>

          <div class="wrapped-trio">
            <MetricTile
              tone="orange"
              shape="cookie12"
              icon="dollar"
              data-testid="wrapped-wallet"
              :value="formatWrappedMoney(wrapped.summary.wallet_debit)"
              :label="t('usageWrapped.walletDebit')"
              :hint="debitHint"
            />
            <MetricTile
              tone="blue"
              pill
              shape="clover"
              icon="calendar"
              :value="t('usageWrapped.daysValue', { count: wrapped.summary.active_days })"
              :label="t('usageWrapped.activeDays')"
              :hint="t('usageWrapped.longestStreak', { count: wrapped.summary.longest_streak })"
            />
            <MetricTile
              tone="neutral"
              shape="gem"
              icon="cube"
              :value="formattedRequests"
              :label="t('usageWrapped.requests')"
              :hint="requestsHint"
            />
          </div>
        </section>

        <dl class="wrapped-costs">
          <div><dt>{{ t('usageWrapped.subscriptionCost') }}</dt><dd>{{ formatWrappedMoney(wrapped.summary.subscription_cost) }}</dd></div>
          <div><dt>{{ t('usageWrapped.actualCost') }}</dt><dd>{{ formatWrappedMoney(wrapped.summary.actual_cost) }}</dd></div>
          <div><dt>{{ t('usageWrapped.referenceCost') }}</dt><dd>{{ formatWrappedMoney(wrapped.summary.total_cost) }}</dd></div>
        </dl>

        <section class="wrapped-tier2">
          <article class="card card-body wrapped-panel">
            <header class="wrapped-panel-head">
              <AppHeading as="h2" variant="section">{{ t('usageWrapped.monthlyTitle') }}</AppHeading>
              <SegmentedControl
                v-model="chartScale"
                :label="t('usageWrapped.scaleLabel')"
                :options="scaleOptions"
                test-id-prefix="wrapped-scale"
              />
            </header>
            <div class="wrapped-month-readout" role="status">
              <span>{{ activeMonthReadout }}</span>
              <span v-if="activeMonth?.topModel" class="wrapped-month-model">{{ t('usageWrapped.monthTopModel', { model: activeMonth.topModel }) }}</span>
            </div>
            <DayBars
              ref="bars"
              v-model="selectedMonthIndex"
              :points="monthBarPoints"
              :label="t('usageWrapped.monthlyTitle')"
              :format="formatBarAria"
              :height="196"
            />
          </article>

          <article class="card card-body wrapped-panel">
            <header class="wrapped-panel-head">
              <AppHeading as="h2" variant="section">{{ t('usageWrapped.topModelsTitle') }}</AppHeading>
              <span v-if="wrapped.summary.total_tokens" class="wrapped-panel-note">{{ t('usageWrapped.topModelsShare', { share: topModelsShare }) }}</span>
            </header>
            <ul class="segmented wrapped-models">
              <li v-for="item in topModels" :key="item.model" class="wrapped-model-item">
                <BrandShape v-bind="item.mark" :size="36" aria-hidden="true"><Icon name="cpu" size="sm" /></BrandShape>
                <div class="wrapped-model-body">
                  <div class="wrapped-model-line">
                    <strong class="wrapped-model-name" :title="item.name">{{ item.name }}</strong>
                    <span class="wrapped-model-val">{{ item.tokensText }}<template v-if="wrapped.summary.total_tokens"> · {{ item.share.toFixed(1) }}%</template></span>
                  </div>
                  <div class="wrapped-model-track" aria-hidden="true">
                    <span class="wrapped-model-fill" :style="{ width: `${item.widthPct}%` }" />
                  </div>
                </div>
              </li>
            </ul>
          </article>
        </section>

        <details class="wrapped-notes">
          <summary>{{ t('usageWrapped.notesSummary') }}</summary>
          <p>{{ t('usageWrapped.notesBody', { timezone: wrapped.timezone }) }}</p>
        </details>
      </template>

      <section class="card card-body wrapped-skill" aria-labelledby="wrapped-skill-title">
        <header class="wrapped-skill-head">
          <BrandShape shape="clover" tone="blue" :size="48" aria-hidden="true"><Icon name="terminal" size="md" /></BrandShape>
          <div class="wrapped-skill-heading">
            <AppHeading id="wrapped-skill-title" as="h2" variant="section">{{ t('usageWrapped.skillTitle') }}</AppHeading>
            <p class="wrapped-skill-sub">{{ t('usageWrapped.skillSubtitle') }}</p>
          </div>
        </header>

        <div class="wrapped-skill-grid">
          <div class="wrapped-style-picker">
            <span class="wrapped-picker-label">{{ t('usageWrapped.posterStyleLabel') }}</span>
            <SegmentedControl v-model="posterStyle" :options="styleChoices" :label="t('usageWrapped.posterStyleLabel')"
              test-id-prefix="wrapped-style" />
            <p class="wrapped-privacy">{{ t(posterStyle === 'm3e' ? 'usageWrapped.styleM3EDesc' : 'usageWrapped.styleEditorialDesc') }}</p>
          </div>

          <div class="wrapped-prompt-box">
            <p class="wrapped-privacy">{{ t('usageWrapped.privacyNote') }}</p>
            <details ref="promptDetails">
              <summary>{{ t('usageWrapped.previewPrompt') }}</summary>
              <pre class="wrapped-prompt" data-testid="wrapped-skill-prompt"><code>{{ skillPrompt }}</code></pre>
            </details>
            <div class="wrapped-prompt-actions">
              <button type="button" class="btn btn-primary" data-testid="copy-wrapped-skill" @click="copySkillPrompt">
                <Icon :name="copiedCurrent ? 'check' : 'copy'" size="sm" aria-hidden="true" />
                {{ copiedCurrent ? t('usageWrapped.copied') : t('usageWrapped.copyPrompt') }}
              </button>
              <a v-if="skillPublished" class="btn btn-secondary" :href="WRAPPED_SKILL_URL" target="_blank"
                referrerpolicy="no-referrer" rel="noopener noreferrer">
                {{ t('usageWrapped.viewSkillDoc') }}
                <Icon name="externalLink" size="sm" aria-hidden="true" />
              </a>
            </div>
            <p class="wrapped-privacy">{{ t(skillPublished ? 'usageWrapped.offlineFallback' : 'usageWrapped.offlineOnly') }}</p>
          </div>
        </div>
      </section>
    </div>
    <p v-else role="status">{{ t('usageWrapped.unavailable') }}</p>
  </AppLayout>
</template>

<style scoped>
.wrapped-actions { display: flex; align-items: center; gap: 8px; }
.wrapped-year { width: auto; min-width: 112px; }
.wrapped-actions :deep(.refresh-button) { flex: none; min-width: 44px; }
.wrapped-stack { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; min-width: 0; }
.wrapped-error { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }

.wrapped-tier1 { display: grid; grid-template-columns: minmax(0, .92fr) minmax(0, 1.12fr); gap: 14px; }
.wrapped-hero { position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; gap: 18px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.wrapped-hero-wm { position: absolute; right: -56px; top: -64px; width: 220px; height: 220px; background: var(--ritel-primary-mid); opacity: .5; clip-path: var(--ritel-shape-cookie12); transform: rotate(14deg); pointer-events: none; }
.wrapped-hero-top { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.wrapped-hero-label { font-size: .9375rem; font-weight: 650; }
.wrapped-hero-pill { padding: 4px 12px; border-radius: 999px; background: color-mix(in srgb, currentColor 10%, transparent); font-size: .8125rem; font-weight: 600; }
.wrapped-hero-main { position: relative; display: flex; align-items: baseline; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wrapped-hero-figure { display: flex; min-width: 0; overflow-wrap: anywhere; align-items: baseline; gap: 6px; line-height: 1; }
.wrapped-hero-num { font-size: clamp(2.5rem, 4.4vw, 3.75rem); letter-spacing: -.03em; }
.wrapped-hero-unit { font-size: clamp(1.5rem, 2.4vw, 2.125rem); font-weight: 800; }
.wrapped-hero-out { font-size: .875rem; opacity: .86; }
.wrapped-wave { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.wrapped-wave-meta { font-size: .875rem; font-weight: 600; }
.wrapped-trio { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.wrapped-trio :deep(.metric-value) { font-size: clamp(1.35rem, 1.85vw, 1.85rem); overflow-wrap: anywhere; }
.wrapped-trio :deep(.metric-hint), .wrapped-month-model { overflow-wrap: anywhere; }

.wrapped-costs { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; padding: 14px 22px; border-radius: 24px; background: var(--ritel-surface-1); font-size: .9375rem; }
.wrapped-costs > div { display: flex; align-items: baseline; justify-content: space-between; gap: 4px 12px; flex: 1 1 15rem; flex-wrap: wrap; min-width: 0; }
@media (min-width: 768px) { .wrapped-costs > div { justify-content: center; } }
.wrapped-costs dt { color: var(--ritel-muted); }
.wrapped-costs dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }

.wrapped-tier2 { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 14px; }
.wrapped-panel { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.wrapped-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.wrapped-panel-note { font-size: .875rem; color: var(--ritel-muted); font-weight: 600; }
.wrapped-month-readout { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: .875rem; color: var(--ritel-muted); }
.wrapped-month-model { color: var(--ritel-fg); font-weight: 600; }

.wrapped-models { margin: 0; padding: 0; list-style: none; }
.wrapped-model-item { display: flex; align-items: center; gap: 14px; padding: 12px 16px; }
.wrapped-model-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; flex: 1; min-width: 0; }
.wrapped-model-line { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: .875rem; }
.wrapped-model-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wrapped-model-val { flex: none; color: var(--ritel-muted); font-variant-numeric: tabular-nums; }
.wrapped-model-track { height: 7px; border-radius: 999px; background: var(--ritel-surface-3); overflow: hidden; }
.wrapped-model-fill { display: block; height: 100%; border-radius: 999px; background: var(--ritel-primary); }

.wrapped-notes { padding: 14px 20px; border-radius: 24px; background: var(--ritel-surface-1); font-size: .875rem; color: var(--ritel-muted); }
.wrapped-notes p { margin-top: 8px; line-height: 1.6; }

.wrapped-skill { display: grid; gap: 18px; }
.wrapped-skill-head { display: flex; align-items: flex-start; gap: 14px; }
.wrapped-skill-heading { display: grid; gap: 6px; min-width: 0; }
.wrapped-skill-sub { font-size: .9375rem; color: var(--ritel-muted); line-height: 1.6; }
.wrapped-skill-grid { display: grid; grid-template-columns: minmax(0, .82fr) minmax(0, 1.18fr); gap: 18px; align-items: start; }
.wrapped-style-picker { display: grid; gap: 10px; min-width: 0; align-content: start; justify-items: start; grid-template-columns: minmax(0, 1fr); }
.wrapped-picker-label { font-size: .875rem; font-weight: 600; color: var(--ritel-muted); }
.wrapped-style-picker :deep(.button-group > button) { flex: 1 1 auto; padding-inline: 14px; white-space: normal; }
.wrapped-privacy { font-size: .8125rem; color: var(--ritel-muted); line-height: 1.5; }
.wrapped-prompt-box { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; }
.wrapped-prompt-box summary { min-height: 44px; font-weight: 600; }
.wrapped-prompt { margin: 6px 0 0; padding: 16px 18px; border-radius: 20px; background: var(--ritel-surface-2); font-family: var(--ritel-font-code); font-size: .8125rem; line-height: 1.65; white-space: pre-wrap; word-break: break-word; overflow-x: auto; }
.wrapped-prompt-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

@media (max-width: 1120px) {
  .wrapped-tier1,
  .wrapped-tier2,
  .wrapped-skill-grid { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 767px) {
  .wrapped-trio { grid-template-columns: minmax(0, 1fr); }
  .wrapped-model-line { flex-wrap: wrap; gap: 2px 8px; }
  .wrapped-model-name { white-space: normal; overflow-wrap: anywhere; }
  .wrapped-model-val { flex: 0 1 auto; overflow-wrap: anywhere; }
  .wrapped-prompt-actions .btn { white-space: normal; min-width: 0; }
}
</style>
