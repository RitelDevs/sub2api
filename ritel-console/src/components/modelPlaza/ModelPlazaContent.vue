<template>
  <div class="plaza">
    <header v-if="!embedded" class="plaza-title">
      <AppHeading variant="page">{{ t('modelPlaza.title') }}</AppHeading>
      <p v-if="!isAuthenticated"><router-link :to="loginTarget ?? '/login'" class="theme-action-link">{{ t('modelPlaza.anonymousHint') }}</router-link></p>
    </header>
    <div v-if="!loading && !error && response" class="basis-row">
      <details class="plaza-basis" data-testid="plaza-currency">
        <summary>
          <span v-if="isCatalog" class="overview">{{ t('modelPlaza.catalog.overview', { models: catalog.length, groups: populatedGroupCount }) }}</span>
          <span>{{ priceDisplay?.settings.customer_currency ?? t('modelPlaza.currency.credits') }}<template v-if="hasTokens"> · {{ text(!isCatalog || unit === '1M' ? 'million' : 'thousand') }}</template></span>
          <span class="font-semibold text-primary">{{ text('pricing') }}</span>
        </summary>
        <div class="basis-body">
          <div v-if="descriptionHtml" class="plaza-description" v-html="descriptionHtml"></div>
          <p v-if="hasTokens">{{ text('meaning') }}</p>
          <p v-if="priceDisplay">{{ t('modelPlaza.currency.reference', { rate: exchangeRateLabel }) }}</p>
          <p>{{ currencyExplanation }}</p>
        </div>
      </details>
      <p v-if="accessFailed" role="alert" class="text-sm text-ink-muted">
        {{ text('accessFailed') }} <button type="button" class="btn btn-ghost btn-sm" @click="$emit('retry')">{{ t('common.retry') }}</button>
      </p>
      <button v-else-if="unavailable.length" type="button" class="chip" :aria-pressed="onlyAvailable" @click="onlyAvailable = !onlyAvailable">
        {{ text('availableOnly') }}
      </button>
    </div>

    <div v-if="loading" role="status" :aria-label="t('common.loading')" class="plaza-loading"><i v-for="n in 8" :key="n" class="skeleton" /></div>
    <EmptyState v-else-if="error" icon="exclamationTriangle" :title="t('modelPlaza.loadFailed')">
      <template #action><button type="button" class="btn btn-secondary" @click="$emit('retry')">{{ t('common.retry') }}</button></template>
    </EmptyState>
    <PlazaCatalog
      v-else-if="isCatalog" v-model:search="searchQuery" v-model:unit="unit"
      :target="target" :entries="catalog" :excluded-groups="onlyAvailable ? unavailable : undefined"
      :price-display="priceDisplay" :performance-enabled="response?.performance_enabled" @reset="reset"
    />
    <template v-else>
      <PlazaFilterBar v-model="filters" v-model:search="searchQuery" :target="target" :sections="sections" @reset="reset" />
      <PlazaGroupSection v-for="g in filteredGroups" :key="g.id" :group="g" :price-display="priceDisplay" />
      <PlazaEmptyState v-if="!filteredGroups.length" :search="searchQuery" :target="target" :only-available="onlyAvailable" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PlazaEmptyState from './PlazaEmptyState.vue'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaGroupSection from './PlazaGroupSection.vue'
import type { ModelPlazaGroup, ModelPlazaResponse } from '@/api/modelPlaza'
import { useAuthStore } from '@/stores/auth'
import { usePlazaGroupAccess } from './plazaAccess'
import { useModelText } from './useModelText'
import { platformLabel } from '@/utils/platformColors'
import { hasPlazaCurrencyRates, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import { buildCatalog, effectiveRate, isVisibleModel, matchesModel, type PlazaFilterSection, type PlazaTarget } from './plazaCatalog'
import type { ModelPlazaMode } from '@/types'

const PlazaCatalog = defineAsyncComponent(() => import('./PlazaCatalog.vue'))

const props = defineProps<{
  loginTarget?: RouteLocationRaw
  accessFailed?: boolean
  target?: PlazaTarget
  mode?: ModelPlazaMode
  response: ModelPlazaResponse | null
  loading: boolean
  error?: boolean
  /** 后台内嵌形态(AppLayout 内):标题由外壳显示。 */
  embedded?: boolean
}>()
const emit = defineEmits<{ retry: []; clearTarget: [] }>()

const { t } = useI18n()
const text = useModelText()
const unit = ref<'1K' | '1M'>('1M')
const authStore = useAuthStore()
const isAuthenticated = computed(() => authStore.isAuthenticated)

const priceDisplay = computed<PlazaPriceDisplay | undefined>(() => {
  const usdToCny = props.response?.usd_to_cny_rate
  const settings = props.response?.currency
  if (!hasPlazaCurrencyRates(usdToCny, settings)) return undefined
  return { usdToCny: usdToCny!, settings: settings! }
})
const currencyExplanation = computed(() => {
  const settings = priceDisplay.value?.settings
  if (!settings) return t(isCatalog.value ? 'modelPlaza.catalog.unavailable' : 'modelPlaza.currency.unavailable')
  return t(isCatalog.value ? 'modelPlaza.catalog.explanation' : 'modelPlaza.currency.explanation', {
    value: settings.wallet_unit_value, currency: settings.wallet_currency
  })
})
const exchangeRateLabel = computed(() => priceDisplay.value?.usdToCny.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }))

const searchQuery = ref(props.target?.name ?? '')
const target = ref(props.target)
watch([() => props.target?.name, () => props.target?.platform], () => {
  // router.replace after a manual edit must not overwrite the new search.
  if (!target.value && !props.target) return
  target.value = props.target
  searchQuery.value = props.target?.name ?? ''
})
watch(searchQuery, value => {
  if (!target.value || value === target.value.name) return
  target.value = undefined
  emit('clearTarget')
})
const isCatalog = computed(() => props.mode === 'v2')
// 原本就为空的分组在 V1 保留空状态。仅含隐藏模型的分组不参加筛选或统计。
const visibleGroups = computed(() => (props.response?.groups ?? []).flatMap(group => {
  const exact = target.value
  if (!exact && group.models.every(isVisibleModel)) return [group]
  const models = group.models.filter(model => isVisibleModel(model) &&
    (!exact || (model.name === exact.name && (!exact.platform || model.platform === exact.platform))))
  return models.length ? [{ ...group, models }] : []
}))
const available = usePlazaGroupAccess()
const onlyAvailable = ref(false)
const unavailable = computed(() => {
  const allowed = available?.value
  return allowed ? visibleGroups.value.filter(group => !allowed.has(group.id)) : []
})
const groups = computed(() => {
  const allowed = available?.value
  return onlyAvailable.value && allowed ? visibleGroups.value.filter(group => allowed.has(group.id)) : visibleGroups.value
})
watch(unavailable, list => { if (!list.length) onlyAvailable.value = false })
const hasTokens = computed(() => groups.value.some(g => g.models.some(m => m.tariff_mode !== 'expression' && m.pricing?.billing_mode === 'token')))
const populatedGroupCount = computed(() => groups.value.filter(g => g.models.length).length)
const catalog = computed(() => buildCatalog(groups.value))

const descriptionHtml = computed(() => {
  const md = props.response?.description?.trim()
  if (!md) return ''
  return DOMPurify.sanitize(marked.parse(md, { async: false, gfm: true, breaks: true }))
})

const noFilters = { platform: '', group: '', rate: '' }
const filters = ref<Record<string, string>>({ ...noFilters })
function clearFilters() {
  filters.value = { ...noFilters }
  onlyAvailable.value = false
}
watch(target, clearFilters)
function reset() {
  clearFilters()
  searchQuery.value = ''
}
const fits = (g: ModelPlazaGroup, { platform, group, rate }: Record<string, string>) =>
  (!platform || g.platform === platform) && (!group || String(g.id) === group) && (!rate || String(effectiveRate(g)) === rate)
/** 三个维度互相约束：和另外两维凑不出分组的选项置灰。 */
const facet = (id: string, value: string) => !groups.value.some(g => fits(g, { ...filters.value, [id]: value }))
const sections = computed<PlazaFilterSection[]>(() => [
  { id: 'platform', label: t('modelPlaza.filters.platformLabel'), options: [...new Set(visibleGroups.value.map(g => g.platform).filter(Boolean))].sort().map(id => ({ id, label: platformLabel(id), disabled: facet('platform', id) })) },
  { id: 'group', label: t('modelPlaza.filters.groupLabel'), options: visibleGroups.value.map(g => ({ id: String(g.id), label: g.name, disabled: facet('group', String(g.id)) })) },
  { id: 'rate', label: t('modelPlaza.filters.rateLabel'), options: [...new Set(visibleGroups.value.map(effectiveRate))].sort((a, b) => a - b).map(rate => ({ id: String(rate), label: `${rate}×`, disabled: facet('rate', String(rate)) })) }
])

// Only a catalogue change can invalidate a choice. Availability is an additional filter.
watch(visibleGroups, list => {
  if (filters.value.platform && !list.some(g => g.platform === filters.value.platform)) filters.value.platform = ''
  if (filters.value.group && !list.some(g => String(g.id) === filters.value.group)) filters.value.group = ''
  if (filters.value.rate && !list.some(g => String(effectiveRate(g)) === filters.value.rate)) filters.value.rate = ''
})

const filteredGroups = computed(() => {
  const q = target.value ? '' : searchQuery.value.trim().toLowerCase()
  const matches = groups.value.filter(g => fits(g, filters.value))
    .map(g => q && ![g.name, g.platform, platformLabel(g.platform)].some(value => value.toLowerCase().includes(q)) ? { ...g, models: g.models.filter(m => matchesModel(m, q)) } : g)
    .filter(g => !q || g.models.length > 0)
  // 专属倍率会改变生效值,不能只依赖后端按默认倍率的排序。
  return matches.sort((a, b) => effectiveRate(a) - effectiveRate(b) || a.name.localeCompare(b.name))
})
</script>

<style scoped>
.plaza { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); }
.plaza-title { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 24px; padding: 18px 4px 6px; }
.plaza-description { padding: 12px 16px; border-radius: 18px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); overflow-wrap: anywhere; }
.plaza-description :deep(:is(h1, h2, h3)) { margin: 12px 0 6px; font-size: 1.125rem; }
.plaza-description :deep(:first-child) { margin-top: 0; }
.plaza-description :deep(:last-child) { margin-bottom: 0; }
.plaza-description :deep(p) { margin-bottom: 8px; }
.plaza-description :deep(a) { text-decoration: underline; text-underline-offset: 4px; }
.plaza-description :deep(:is(ul, ol)) { margin-bottom: 8px; padding-left: 20px; }
.plaza-description :deep(ul) { list-style: disc; }
.plaza-description :deep(ol) { list-style: decimal; }
.plaza-description :deep(blockquote) { margin: 8px 0; padding-left: 16px; opacity: .85; }
.plaza-loading { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); gap: var(--ritel-gap); }
.plaza-loading i { height: 260px; border-radius: var(--ritel-radius-card); }
.basis-row { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 6px 12px; }
.basis-row > .chip { margin-left: auto; }
.basis-row:has(details[open]) .plaza-basis { flex: 1 1 35rem; }
.plaza-basis { color: var(--ritel-muted); font-size: .9375rem; overflow-wrap: anywhere; }
.plaza-basis summary { width: fit-content; flex-wrap: wrap; gap: 4px 16px; padding-left: 4px; }
.plaza-basis[open] { background: var(--ritel-surface-1); padding: 4px 16px 16px; border-radius: 26px; }
.basis-body { display: grid; min-width: 0; gap: 6px; padding: 4px; }
.basis-body p { max-width: 82ch; }
.plaza-description :deep(pre) { white-space: pre-wrap; }
.plaza-description :deep(table) { width: 100%; table-layout: fixed; }
@media (max-width: 680px) {
  .plaza-basis { font-size: .875rem; }
  .basis-row > .chip { padding-inline: 10px; font-size: .875rem; }
  .plaza-basis summary { gap: 4px 8px; }
  .plaza-basis:not([open]) .overview { display: none; }
  .plaza-title { padding: 6px 4px 0; }
  .plaza { gap: 8px; }
}
</style>
