<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getUserAnnualWrapped, type UserAnnualWrapped } from '@/api/usage'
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
  WRAPPED_SKILL_DOC_URL,
  buildWrappedSkillPrompt,
  buildWrappedYearOptions,
  detectBrowserTimezone,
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
import { useAppStore } from '@/stores/app'

const { t, locale } = useI18n()
const appStore = useAppStore()

const yearOptions = buildWrappedYearOptions()
const selectedYear = ref<number>(resolveDefaultWrappedYear())
const chartScale = ref<WrappedChartScale>('pow')
const posterStyle = ref<WrappedPosterStyle>('m3e')
const selectedMonthIndex = ref<number>(0)

const loading = ref(false)
const error = ref(false)
const wrapped = ref<UserAnnualWrapped | null>(null)
const copied = ref(false)

let abortController: AbortController | null = null
let copyResetTimer: ReturnType<typeof setTimeout> | null = null

const hasUsage = computed(() => (wrapped.value?.summary.requests ?? 0) > 0)
const heroTokens = computed(() => formatWrappedTokens(wrapped.value?.summary.total_tokens ?? 0, locale.value))
const outputTokensText = computed(() =>
  formatWrappedCompactTokens(wrapped.value?.summary.output_tokens ?? 0, wrapped.value?.summary.total_tokens ?? 0, locale.value)
)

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
    topModel: item.top_model,
    value: scaledMonthBarMetric(item.tokens, chartScale.value),
  }))
})

const activeMonth = computed(() => monthBarPoints.value[selectedMonthIndex.value] ?? null)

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
    mark: markFor(item.model),
    widthPct: Math.max(6, Math.round((item.tokens / maxTok) * 100)),
    tokensText: formatWrappedCompactTokens(item.tokens, wrapped.value?.summary.total_tokens ?? 0, locale.value),
  }))
})

const topModelsShare = computed(() => {
  const total = (wrapped.value?.top_models ?? []).reduce((sum, item) => sum + item.share, 0)
  return Math.min(100, total).toFixed(1)
})

const skillPrompt = computed(() => buildWrappedSkillPrompt(posterStyle.value, locale.value, selectedYear.value))

const styleChoices = computed(() => [
  { id: 'm3e' as const, title: t('usageWrapped.styleM3E'), desc: t('usageWrapped.styleM3EDesc') },
  { id: 'editorial' as const, title: t('usageWrapped.styleEditorial'), desc: t('usageWrapped.styleEditorialDesc') },
])

function formatBarAria(scaled: number): string {
  const found = monthBarPoints.value.find(p => p.value === scaled)
  if (!found || !wrapped.value) return ''
  return formatWrappedCompactTokens(found.tokens, wrapped.value.summary.total_tokens, locale.value)
}

async function load(nocache = false) {
  abortController?.abort()
  const controller = new AbortController()
  abortController = controller
  loading.value = true
  error.value = false
  try {
    const data = await getUserAnnualWrapped(
      { year: selectedYear.value, timezone: detectBrowserTimezone(), ...(nocache ? { nocache: 1 } : {}) },
      { signal: controller.signal }
    )
    if (controller.signal.aborted) return
    wrapped.value = data
    selectedMonthIndex.value = data.summary.peak_month > 0 ? data.summary.peak_month - 1 : 0
  } catch {
    if (controller.signal.aborted) return
    error.value = true
  } finally {
    if (abortController === controller) loading.value = false
  }
}

async function copySkillPrompt() {
  const text = skillPrompt.value
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    copied.value = true
    appStore.showSuccess(t('usageWrapped.copyToast'))
    if (copyResetTimer) clearTimeout(copyResetTimer)
    copyResetTimer = setTimeout(() => { copied.value = false }, 2200)
  } catch {
    appStore.showError(t('usageWrapped.copyFailed'))
  }
}

watch(selectedYear, () => { void load(false) })
onMounted(() => { void load(false) })
onBeforeUnmount(() => {
  abortController?.abort()
  if (copyResetTimer) clearTimeout(copyResetTimer)
})
</script>

<template>
  <AppLayout>
    <template #actions>
      <div class="wrapped-actions">
        <select v-model.number="selectedYear" class="input wrapped-year" :aria-label="t('usageWrapped.yearLabel')" data-testid="wrapped-year-select">
          <option v-for="y in yearOptions" :key="y" :value="y">{{ t('usageWrapped.yearOption', { year: y }) }}</option>
        </select>
        <RefreshButton :spinning="loading" @click="load(true)" />
      </div>
    </template>

    <div class="wrapped-stack">
      <LoadingSpinner v-if="loading && !wrapped" />

      <section v-else-if="error && !wrapped" class="card card-body wrapped-error" role="alert">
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
            <div class="wrapped-wave">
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
              :value="formatWrappedMoney(wrapped.summary.actual_cost)"
              :label="t('usageWrapped.actualCost')"
              :hint="t('usageWrapped.referenceCost', { amount: formatWrappedMoney(wrapped.summary.total_cost) })"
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
              <span class="wrapped-panel-note">{{ t('usageWrapped.topModelsShare', { share: topModelsShare }) }}</span>
            </header>
            <ul class="segmented wrapped-models">
              <li v-for="item in topModels" :key="item.model" class="wrapped-model-item">
                <BrandShape v-bind="item.mark" :size="36" aria-hidden="true"><Icon name="cpu" size="sm" /></BrandShape>
                <div class="wrapped-model-body">
                  <div class="wrapped-model-line">
                    <strong class="wrapped-model-name" :title="item.model">{{ item.model }}</strong>
                    <span class="wrapped-model-val">{{ item.tokensText }} · {{ item.share.toFixed(1) }}%</span>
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
          <p>{{ t('usageWrapped.notesBody') }}</p>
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
            <div class="segmented" role="group" :aria-label="t('usageWrapped.posterStyleLabel')">
              <button
                v-for="choice in styleChoices"
                :key="choice.id"
                type="button"
                class="segmented-row is-interactive wrapped-style-btn"
                :data-selected="posterStyle === choice.id ? 'true' : undefined"
                :aria-pressed="posterStyle === choice.id"
                :data-testid="`wrapped-style-${choice.id}`"
                @click="posterStyle = choice.id"
              >
                <span class="wrapped-style-text">
                  <strong>{{ choice.title }}</strong>
                  <small>{{ choice.desc }}</small>
                </span>
              </button>
            </div>
            <p class="wrapped-privacy">{{ t('usageWrapped.privacyNote') }}</p>
          </div>

          <div class="wrapped-prompt-box">
            <pre class="wrapped-prompt" data-testid="wrapped-skill-prompt"><code>{{ skillPrompt }}</code></pre>
            <div class="wrapped-prompt-actions">
              <button type="button" class="btn btn-primary" data-testid="copy-wrapped-skill" @click="copySkillPrompt">
                <Icon :name="copied ? 'check' : 'copy'" size="sm" aria-hidden="true" />
                {{ copied ? t('usageWrapped.copied') : t('usageWrapped.copyPrompt') }}
              </button>
              <a class="btn btn-secondary" :href="WRAPPED_SKILL_DOC_URL" target="_blank" rel="noopener noreferrer">
                {{ t('usageWrapped.viewSkillDoc') }}
                <Icon name="externalLink" size="sm" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  </AppLayout>
</template>

<style scoped>
.wrapped-actions { display: flex; align-items: center; gap: 8px; }
.wrapped-year { min-width: 112px; }
.wrapped-stack { display: grid; gap: 16px; min-width: 0; }
.wrapped-error { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }

.wrapped-tier1 { display: grid; grid-template-columns: minmax(0, .92fr) minmax(0, 1.12fr); gap: 14px; }
.wrapped-hero { position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; gap: 18px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.wrapped-hero-wm { position: absolute; right: -56px; top: -64px; width: 220px; height: 220px; background: var(--ritel-primary-mid); opacity: .5; clip-path: var(--ritel-shape-cookie12); transform: rotate(14deg); pointer-events: none; }
.wrapped-hero-top { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.wrapped-hero-label { font-size: .9375rem; font-weight: 650; }
.wrapped-hero-pill { padding: 4px 12px; border-radius: 999px; background: color-mix(in srgb, currentColor 10%, transparent); font-size: .8125rem; font-weight: 600; }
.wrapped-hero-main { position: relative; display: flex; align-items: baseline; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wrapped-hero-figure { display: flex; align-items: baseline; gap: 6px; line-height: 1; }
.wrapped-hero-num { font-size: clamp(2.5rem, 4.4vw, 3.75rem); letter-spacing: -.03em; }
.wrapped-hero-unit { font-size: clamp(1.5rem, 2.4vw, 2.125rem); font-weight: 800; }
.wrapped-hero-out { font-size: .875rem; opacity: .86; }
.wrapped-wave { position: relative; display: grid; gap: 8px; }
.wrapped-wave-meta { font-size: .875rem; font-weight: 600; }
.wrapped-trio { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.wrapped-trio :deep(.metric-value) { font-size: clamp(1.35rem, 1.85vw, 1.85rem); white-space: nowrap; }

.wrapped-tier2 { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 14px; }
.wrapped-panel { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.wrapped-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.wrapped-panel-note { font-size: .875rem; color: var(--ritel-muted); font-weight: 600; }
.wrapped-month-readout { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: .875rem; color: var(--ritel-muted); }
.wrapped-month-model { color: var(--ritel-fg); font-weight: 600; }

.wrapped-models { margin: 0; padding: 0; list-style: none; }
.wrapped-model-item { display: flex; align-items: center; gap: 14px; padding: 12px 16px; }
.wrapped-model-body { display: grid; gap: 6px; flex: 1; min-width: 0; }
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
.wrapped-style-picker { display: grid; gap: 10px; min-width: 0; }
.wrapped-picker-label { font-size: .875rem; font-weight: 600; color: var(--ritel-muted); }
.wrapped-style-btn { align-items: flex-start; }
.wrapped-style-text { display: grid; gap: 3px; min-width: 0; }
.wrapped-style-text small { font-size: .8125rem; opacity: .82; line-height: 1.45; }
.wrapped-privacy { font-size: .8125rem; color: var(--ritel-muted); line-height: 1.5; }
.wrapped-prompt-box { display: grid; gap: 12px; min-width: 0; }
.wrapped-prompt { margin: 0; padding: 16px 18px; border-radius: 20px; background: var(--ritel-surface-2); font-family: var(--ritel-font-code); font-size: .8125rem; line-height: 1.65; white-space: pre-wrap; word-break: break-word; overflow-x: auto; }
.wrapped-prompt-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

@media (max-width: 1120px) {
  .wrapped-tier1,
  .wrapped-tier2,
  .wrapped-skill-grid { grid-template-columns: 1fr; }
}

@media (max-width: 767px) {
  .wrapped-trio { grid-template-columns: 1fr; }
}
</style>
