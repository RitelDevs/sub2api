<template>
  <div class="plaza">
    <header v-if="!embedded" class="plaza-title">
      <AppHeading variant="page">{{ t('modelPlaza.title') }}</AppHeading>
      <p v-if="!isAuthenticated"><router-link :to="{ path: '/login', query: { redirect: '/model-plaza' } }" class="theme-action-link">{{ t('modelPlaza.anonymousHint') }}</router-link></p>
    </header>
    <!-- 全局价格说明(管理员配置,Markdown) -->
    <div v-if="descriptionHtml" class="plaza-description" v-html="descriptionHtml"></div>

    <div v-if="loading" role="status" :aria-label="t('common.loading')" class="plaza-loading"><i v-for="n in 8" :key="n" class="skeleton" /></div>
    <EmptyState v-else-if="error" icon="exclamationTriangle" :title="t('modelPlaza.loadFailed')">
      <template #action><button type="button" class="btn btn-secondary" @click="$emit('retry')">{{ t('common.retry') }}</button></template>
    </EmptyState>
    <PlazaCatalog
      v-else-if="isCatalog" v-model:search="searchQuery"
      :entries="catalog" :price-display="priceDisplay" :performance-enabled="response?.performance_enabled"
    />
    <template v-else>
      <PlazaFilterBar v-model="filters" v-model:search="searchQuery" :sections="sections" :search-label="t('modelPlaza.filters.searchPlaceholder')" @reset="reset" />
      <PlazaGroupSection v-for="g in filteredGroups" :key="g.id" :group="g" :price-display="priceDisplay" />
      <EmptyState v-if="!filteredGroups.length" icon="search" :title="searchQuery.trim() ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty')" />
    </template>

    <!-- 价格口径放在清单后面：要核对时才看。 -->
    <footer v-if="!loading && !error && response" class="plaza-basis" data-testid="plaza-currency">
      <p v-if="isCatalog">{{ t('modelPlaza.catalog.overview', { models: catalog.length, groups: populatedGroupCount }) }}</p>
      <p v-if="priceDisplay">{{ isCatalog ? t('modelPlaza.catalog.pricing', { currency: priceDisplay.settings.customer_currency }) : t('modelPlaza.currency.customerLabel', { currency: priceDisplay.settings.customer_currency }) }} · {{ t('modelPlaza.currency.reference', { rate: exchangeRateLabel }) }}</p>
      <p>{{ currencyExplanation }}</p>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaGroupSection from './PlazaGroupSection.vue'
import type { ModelPlazaGroup, ModelPlazaResponse } from '@/api/modelPlaza'
import { useAuthStore } from '@/stores/auth'
import { platformLabel } from '@/utils/platformColors'
import { hasPlazaCurrencyRates, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import { buildCatalog, effectiveRate, isVisibleModel, matchesModel, type PlazaFilterSection } from './plazaCatalog'
import type { ModelPlazaMode } from '@/types'

const PlazaCatalog = defineAsyncComponent(() => import('./PlazaCatalog.vue'))

const props = defineProps<{
  mode?: ModelPlazaMode
  response: ModelPlazaResponse | null
  loading: boolean
  error?: boolean
  /** 后台内嵌形态(AppLayout 内):标题由外壳显示。 */
  embedded?: boolean
}>()
defineEmits<{ retry: [] }>()

const { t } = useI18n()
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

const searchQuery = ref('')
const isCatalog = computed(() => props.mode === 'v2')
// 原本就为空的分组在 V1 保留空状态。仅含隐藏模型的分组不参加筛选或统计。
const groups = computed(() => (props.response?.groups ?? []).flatMap(group => {
  if (group.models.every(isVisibleModel)) return [group]
  const models = group.models.filter(isVisibleModel)
  return models.length ? [{ ...group, models }] : []
}))
const populatedGroupCount = computed(() => groups.value.filter(g => g.models.length).length)
const catalog = computed(() => buildCatalog(groups.value))

const descriptionHtml = computed(() => {
  const md = props.response?.description?.trim()
  if (!md) return ''
  return DOMPurify.sanitize(marked.parse(md, { async: false, gfm: true, breaks: true }))
})

const noFilters = { platform: '', group: '', rate: '' }
const filters = ref<Record<string, string>>({ ...noFilters })
function reset() {
  filters.value = { ...noFilters }
  searchQuery.value = ''
}
const fits = (g: ModelPlazaGroup, { platform, group, rate }: Record<string, string>) =>
  (!platform || g.platform === platform) && (!group || String(g.id) === group) && (!rate || String(effectiveRate(g)) === rate)
/** 三个维度互相约束：和另外两维凑不出分组的选项置灰。 */
const facet = (id: string, value: string) => !groups.value.some(g => fits(g, { ...filters.value, [id]: value }))
const sections = computed<PlazaFilterSection[]>(() => [
  { id: 'platform', label: t('modelPlaza.filters.platformLabel'), options: [...new Set(groups.value.map(g => g.platform).filter(Boolean))].sort().map(id => ({ id, label: platformLabel(id), disabled: facet('platform', id) })) },
  { id: 'group', label: t('modelPlaza.filters.groupLabel'), options: groups.value.map(g => ({ id: String(g.id), label: g.name, disabled: facet('group', String(g.id)) })) },
  { id: 'rate', label: t('modelPlaza.filters.rateLabel'), options: [...new Set(groups.value.map(effectiveRate))].sort((a, b) => a - b).map(rate => ({ id: String(rate), label: `${rate}×`, disabled: facet('rate', String(rate)) })) }
])

/** 数据刷新后选中的倍率可能不复存在,重置为全部。 */
watch(groups, list => {
  if (filters.value.rate && !list.some(g => String(effectiveRate(g)) === filters.value.rate)) filters.value.rate = ''
})

const filteredGroups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const matches = groups.value.filter(g => fits(g, filters.value))
    .map(g => q ? { ...g, models: g.models.filter(m => matchesModel(m, q)) } : g)
    .filter(g => !q || g.models.length > 0)
  // 专属倍率会改变生效值,不能只依赖后端按默认倍率的排序。
  return matches.sort((a, b) => effectiveRate(a) - effectiveRate(b) || a.name.localeCompare(b.name))
})
</script>

<style scoped>
.plaza { display: grid; min-width: 0; gap: var(--ritel-gap); }
.plaza-title { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 24px; padding: 18px 4px 6px; }
.plaza-description { padding: 14px 24px; border-radius: 26px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); overflow-wrap: anywhere; }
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
.plaza-basis { display: grid; max-width: 72ch; gap: 4px; padding: 14px 4px; color: var(--ritel-muted); font-size: .875rem; }
</style>
