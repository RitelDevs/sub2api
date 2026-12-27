<template>
  <div class="table-container plaza-pricing-table">
    <table class="table">
      <caption>{{ priceCaption }} · {{ paidCurrencyLabel }}<template v-if="hasTokenPricing"> {{ t('modelPlaza.table.unitPerMillion') }}</template></caption>
      <colgroup><col class="w-[34%]" /><col class="w-[17%]" /><col class="w-[17%]" /><col class="w-[22%]" /><col class="w-[10%]" /></colgroup>
      <thead>
        <tr>
          <th>{{ t('modelPlaza.table.model') }}</th>
          <th>{{ t('modelPlaza.table.input') }}</th>
          <th>{{ t('modelPlaza.table.output') }}</th>
          <th>{{ t('modelPlaza.table.cache') }}</th>
          <th class="!text-right">{{ t('modelPlaza.filters.rateLabel') }}</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="{ model: m, period, key } in rows" :key="key">
          <tr class="pricing-main-row" @click="toggleRow($event, key)">
            <!-- 模型名；分时时段行额外标注时段 -->
            <td>
              <div class="flex items-center gap-3">
                <BrandShape v-if="!period" v-bind="markFor(m.name)" :size="40" class="max-sm:!hidden"><PlazaModelIcon :platform="m.platform" :icon="m.profile?.icon" size="md" /></BrandShape>
                <div class="min-w-0" :class="{ 'sm:pl-[52px]': period }">
                  <span class="inline-flex max-w-full items-center gap-1">
                    <span data-model-name class="min-w-0 font-semibold [overflow-wrap:anywhere]">{{ m.profile?.display_name || m.name }}</span>
                    <ModelCopyButton :name="m.name" />
                  </span>
                  <code v-if="m.profile?.display_name" class="muted block [overflow-wrap:anywhere]">{{ m.name }}</code>
                  <ModelSetupButton v-if="group && !period" :name="m.name" :platform="m.platform" :groups="[group]" :compact-status="m !== sortedModels[0]" />
                  <span v-if="period" class="muted block" :title="timePricingRowHint(m)">
                    <span v-if="m.time_pricing?.weekdays_only" class="mr-1">{{ t('modelPlaza.table.timePricingWeekdays') }}</span>{{ formatTimeWindow(period, m) }}
                  </span>
                  <div v-if="!period" class="tags">
                    <StatusBadge v-if="m.profile?.status === 'preview'" status="preview" tone="warning" :label="t('modelPlaza.catalog.previewStatus')" />
                    <span v-if="platform && m.platform !== platform" class="badge badge-gray">{{ platformLabel(m.platform) }}</span>
                    <span v-if="billingMode(m) !== BILLING_MODE_TOKEN && billingMode(m) !== 'expression'" class="badge badge-gray">{{ billingModeLabel(m) }}</span>
                    <span v-if="billingMode(m) === BILLING_MODE_TOKEN && m.long_context_basis === 'marginal'" class="badge badge-gray" :title="t('modelPlaza.table.tierHintMarginal')">{{ t('modelPlaza.table.marginalBadge') }}</span>
                    <span v-if="billingMode(m) === BILLING_MODE_TOKEN && (m.pricing?.image_minimum_charge ?? 0) > 0" class="badge badge-warning" data-image-minimum-charge :title="t('imageUsage.minimumHelp')">{{ t('modelPlaza.currency.minimumCharge', { amount: formatPlazaPrice(m.pricing?.image_minimum_charge, 1, 'credit', props.priceDisplay) }) }}</span>
                    <span v-for="([effort, multiplier]) in reasoningEffortMultipliers(m)" :key="effort" class="badge badge-warning" :title="t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier })" :data-reasoning-effort="effort">{{ t('modelPlaza.table.reasoningMultiplierBadge', { effort, multiplier }) }}</span>
                  </div>
                  <div v-if="!period && basePriceMultipliers.get(m)?.length" class="tags" data-base-price-multipliers :title="t('modelPlaza.table.basePriceMultiplierHint')">
                    <span class="muted">{{ t('modelPlaza.table.separatePricing') }}</span>
                    <span v-for="adjustment in basePriceMultipliers.get(m)" :key="adjustment.field" class="badge badge-warning" :data-price-field="adjustment.field">{{ t(`modelPlaza.table.basePriceFields.${adjustment.field}`) }} {{ multiplierText(adjustment) }}×</span>
                  </div>
                </div>
              </div>
            </td>

            <td v-if="billingMode(m) === 'expression'" colspan="3" class="font-semibold">
              {{ t('modelPlaza.catalog.rulePricing') }}<span v-if="period" class="ml-2">{{ period.multiplier }}×</span>
            </td>
            <template v-else-if="billingMode(m) === BILLING_MODE_TOKEN">
              <td v-for="field in (['input_price', 'output_price'] as const)" :key="field" :data-label="t(field === 'input_price' ? 'modelPlaza.table.input' : 'modelPlaza.table.output')" class="font-semibold">
                <template v-if="tokenIntervals(m).length">
                  <div v-for="(iv, idx) in tokenIntervals(m)" :key="idx" class="whitespace-nowrap leading-5" :title="field === 'input_price' ? undefined : tierHint(m)">
                    <span v-if="field === 'input_price'" class="muted" :title="tierHint(m)">{{ tierLabel(iv) }}</span>
                    {{ paidTokenPrice(iv[field], period) }}
                  </div>
                </template>
                <template v-else>{{ paidTokenPrice(m.pricing?.[field], period) }}</template>
              </td>
              <td>
                <details v-if="hasCache(m)">
                  <summary class="text-sm text-ink-muted">{{ t('modelPlaza.table.cache') }}</summary>
                  <div data-cache-amounts>
                    <template v-if="hasTierCachePricing(tokenIntervals(m))">
                      <div v-for="(iv, idx) in tokenIntervals(m)" :key="idx" class="leading-5" :title="tierHint(m)">
                        <CachePrices :prices="iv" :rates="m.token_rates" :format="value => paidTokenPrice(value, period)" :short="true" />
                      </div>
                    </template>
                    <CachePrices v-else :prices="m.pricing" :rates="m.token_rates" :format="value => paidTokenPrice(value, period)" />
                  </div>
                </details>
                <span v-else class="muted">-</span>
              </td>
            </template>

            <!-- 按次 / 按图片计费:实付区整体合并,阶梯芯片或单一按次价 -->
            <td v-else colspan="3" :data-label="billingModeLabel(m)">
              <div v-if="requestIntervals(m).length" class="flex flex-wrap gap-x-5 gap-y-1">
                <span v-for="(iv, idx) in requestIntervals(m)" :key="idx"><span class="muted">{{ tierLabel(iv) }}</span> <b>{{ paidRequestPrice(m, iv.per_request_price, period) }}</b><span class="muted">{{ perUnitSuffix(m) }}</span></span>
              </div>
              <template v-else-if="m.pricing?.per_request_price != null"><b>{{ paidRequestPrice(m, m.pricing.per_request_price, period) }}</b> <span class="muted">{{ perUnitSuffix(m) }}</span></template>
              <span v-else class="muted">-</span>
            </td>

            <!-- 倍率：时段行是 生效×时段；生图、视频可独立；折扣时划线展示原倍率 -->
            <td :data-label="t('modelPlaza.filters.rateLabel')" class="whitespace-nowrap text-right">
              <div class="flex items-center justify-end gap-1">
                <span v-if="period" :title="t('modelPlaza.table.timePricingRateHint', { rate: effectiveRate, multiplier: period.multiplier })">{{ Number(periodRate(period).toPrecision(12)) }}x</span>
                <span v-else-if="usesIndependentMediaRate(m)">{{ requestRate(m) }}x</span>
                <template v-else-if="hasDiscount"><span class="muted line-through">{{ rateMultiplier }}x</span><span>{{ effectiveRate }}x</span></template>
                <span v-else>{{ effectiveRate }}x</span>
                <button type="button" class="workspace-icon-action pricing-disclosure" :aria-expanded="expanded.has(key) ? 'true' : 'false'" :aria-label="t('modelPlaza.table.officialPrice')" :title="t('modelPlaza.table.officialPrice')" @click.stop="toggleExpanded(key)">
                  <Icon name="chevronDown" size="sm" aria-hidden="true" :class="{ 'rotate-180': expanded.has(key) }" />
                </button>
              </div>
            </td>
          </tr>
          <tr v-show="expanded.has(key)" class="pricing-details-row" :data-price-reference="key">
            <td colspan="5">
              <p class="mb-2 font-semibold">{{ t('modelPlaza.table.officialPrice') }} · {{ plazaOfficialCurrency(m, priceDisplay) }} <span v-if="hasTokenPricing" class="muted">{{ t('modelPlaza.table.unitPerMillion') }}</span></p>
              <dl class="pricing-reference-grid">
                <div v-for="field in (['input', 'output'] as const)" :key="field">
                  <dt class="muted">{{ t('modelPlaza.table.' + field) }}</dt>
                  <dd :data-reference-field="field">
                    <template v-if="officialIntervals(m).length">
                      <div v-for="(iv, idx) in officialIntervals(m)" :key="idx" class="whitespace-nowrap leading-5" :title="t('modelPlaza.table.tierHint')">
                        <span v-if="field === 'input'" class="muted">{{ tierLabel(iv) }}</span> {{ official(m, iv[`${field}_price`]) }}
                      </div>
                    </template>
                    <template v-else>{{ official(m, m.official_pricing?.[`${field}_price`]) }}</template>
                  </dd>
                </div>
                <div>
                  <dt class="muted">{{ t('modelPlaza.table.cache') }}</dt>
                  <dd data-reference-field="cache">
                    <template v-if="hasTierCachePricing(officialIntervals(m))">
                      <div v-for="(iv, idx) in officialIntervals(m)" :key="idx" class="leading-5" :title="t('modelPlaza.table.tierHint')"><CachePrices :prices="iv" :format="value => official(m, value)" :short="true" /></div>
                    </template>
                    <CachePrices v-else :prices="m.official_pricing" :format="value => official(m, value)" />
                  </dd>
                </div>
              </dl>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { hasRateDiscount } from '@/utils/groupRate'
import { formatLocalTimeWindow } from '@/utils/peak-rate'
import { computed, h, ref, type FunctionalComponent } from 'vue'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import PlazaModelIcon from './PlazaModelIcon.vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import ModelCopyButton from './ModelCopyButton.vue'
import ModelSetupButton from './ModelSetupButton.vue'
import { explicitCacheWrites, isVisibleModel, plazaClock, priceSchedule, tierLabel, tokenIntervals } from './plazaCatalog'
import { plazaPriceMultipliers, type PlazaPriceMultiplier } from '@/utils/plazaPriceMultipliers'
import { formatPlazaPrice, plazaOfficialCurrency, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import { platformLabel } from '@/utils/platformColors'
import {
  BILLING_MODE_TOKEN,
  BILLING_MODE_IMAGE,
  BILLING_MODE_VIDEO,
  REASONING_EFFORT_LEVELS,
  type BillingMode
} from '@/constants/channel'
import type { ModelPlazaGroup, PlazaModel, PlazaTimePricingPeriod } from '@/api/modelPlaza'
import type { UserPricingInterval } from '@/api/channels'

function reasoningEffortMultipliers(model: PlazaModel): [string, number][] {
  const multipliers = model.pricing?.reasoning_effort_multipliers
  return REASONING_EFFORT_LEVELS.flatMap(effort => {
    const multiplier = multipliers?.[effort]
    return typeof multiplier === 'number' && Number.isFinite(multiplier) && multiplier > 0
      ? [[effort, multiplier] as [string, number]]
      : []
  })
}

const props = defineProps<{
  priceDisplay?: PlazaPriceDisplay
  models: PlazaModel[]
  group?: ModelPlazaGroup
  /** 分组平台，用于跨平台模型标记。 */
  platform?: string
  /** 分组默认倍率。 */
  rateMultiplier: number
  /** 用户专属倍率;按此计算实付价，低于原倍率时才划线。 */
  userRateMultiplier?: number | null
  /** 生图独立倍率:true 时图片计费模型的实付倍率取 imageRateMultiplier,不取分组/专属倍率。 */
  imageRateIndependent?: boolean
  imageRateMultiplier?: number | null
  /** 视频独立倍率开启时，覆盖分组/用户专属倍率，与后端视频计费保持一致。 */
  videoRateIndependent?: boolean
  videoRateMultiplier?: number | null
  /**
   * 高峰窗口描述(含倍率与服务器时区标注),空串/缺省 = 分组未启用高峰。
   * 表格所有价格均为不含高峰因子的口径,该窗口仅用于分时时段行的 tooltip 披露:
   * 与高峰重叠的部分实付还会再乘高峰倍率。
   */
  peakWindow?: string
  peakRateMultiplier?: number | null
}>()

const { t } = useI18n()
const expanded = ref(new Set<string>())
function toggleExpanded(key: string) {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expanded.value = next
}
function toggleRow(event: MouseEvent, key: string) {
  if ((event.target as HTMLElement).closest('button, a, input, select, details') || window.getSelection()?.toString()) return
  toggleExpanded(key)
}


/**
 * 展示顺序:
 * 1. token 计费的排在前,按图/按次计费的沉到末尾——它们的官方 token 价与实付的按张/按次价不同量纲,混排无意义;
 * 2. 组内按官方输出价从高到低,无官方价的排最后;
 * 3. 同价按名称降序(新版本号在前,如 gpt-5.6 先于 gpt-5.5)。
 */
const hasTokenPricing = computed(() => sortedModels.value.some(m => billingMode(m) === BILLING_MODE_TOKEN))

const sortedModels = computed(() => {
  return props.models.filter(isVisibleModel).sort((a, b) => {
    const ta = billingMode(a) === BILLING_MODE_TOKEN
    const tb = billingMode(b) === BILLING_MODE_TOKEN
    if (ta !== tb) return ta ? -1 : 1
    const pa = a.official_pricing?.output_price ?? null
    const pb = b.official_pricing?.output_price ?? null
    if (pa != null && pb != null && pa !== pb) return pb - pa
    if (pa != null && pb == null) return -1
    if (pa == null && pb != null) return 1
    return b.name.localeCompare(a.name)
  })
})

// Rates/currency do not enter this comparison; the existing paid cells already
// apply them. Key by model object to keep equal names on different platforms apart.
const basePriceMultipliers = computed(() => new Map(sortedModels.value
  .filter(m => billingMode(m) === BILLING_MODE_TOKEN).map(m => [m, plazaPriceMultipliers(m)])))
function multiplierText(value: PlazaPriceMultiplier): string {
  const format = (n: number) => Number(n.toPrecision(6)).toString()
  return Math.abs(value.max - value.min) < 0.0001
    ? format(value.min)
    : `${format(value.min)}–${format(value.max)}`
}

const effectiveRate = computed(() => props.userRateMultiplier ?? props.rateMultiplier)
const hasDiscount = computed(
  () => hasRateDiscount(props.rateMultiplier, props.userRateMultiplier)
)
const priceCaption = computed(() => {
  // 独立计价的图片和视频不适用分组折扣，不能给整表标注折后价。
  if (sortedModels.value.some(usesIndependentMediaRate)) return t('modelPlaza.catalog.sitePrice')
  return t(hasDiscount.value ? 'modelPlaza.table.paidPrice' : 'modelPlaza.table.paidPriceByRate')
})

function billingMode(m: PlazaModel): BillingMode | 'expression' {
  return m.tariff_mode === 'expression' ? 'expression' : m.pricing?.billing_mode || BILLING_MODE_TOKEN
}

function billingModeLabel(m: PlazaModel): string {
  const mode = billingMode(m)
  if (mode === BILLING_MODE_IMAGE) return t('modelPlaza.table.perImage')
  if (mode === BILLING_MODE_VIDEO) return t('modelPlaza.table.perSecond')
  return t('modelPlaza.table.perRequest')
}

/** 价格统一保底 2 位小数,更长的有效小数原样保留。 */
const paidCurrencyLabel = computed(() => props.priceDisplay?.settings.customer_currency ?? t('modelPlaza.currency.credits'))

/** 表格行:每个模型一行标准价;配置了分时倍率的模型再按时段各加一行。 */
interface PlazaRow {
  model: PlazaModel
  period: PlazaTimePricingPeriod | null
  key: string
}

const rows = computed<PlazaRow[]>(() =>
  sortedModels.value.flatMap((m) => {
    const base: PlazaRow = { model: m, period: null, key: `${m.platform}:${m.name}` }
    const periodRows = timePeriods(m).map<PlazaRow>((p, idx) => ({
      model: m,
      period: p,
      key: `${m.platform}:${m.name}:${idx}`
    }))
    return [base, ...periodRows]
  })
)

/** 计算报价时保留组合倍率的精度，仅在展示倍率文本时消除浮点噪声。 */
function periodRate(period: PlazaTimePricingPeriod): number {
  return effectiveRate.value * period.multiplier
}

/** 实付价 = 渠道单价 × 生效倍率(时段行再乘时段倍率),默认按每百万 token 展示。 */
function paidTokenPrice(value: number | null | undefined, period: PlazaTimePricingPeriod | null = null): string {
  if (value == null) return '-'
  const rate = period ? periodRate(period) : effectiveRate.value
  return formatPlazaPrice(value * rate, 1_000_000, 'credit', props.priceDisplay)
}

/** 图片和视频分别使用对应的独立倍率开关。 */
function usesIndependentMediaRate(m: PlazaModel): boolean {
  return (billingMode(m) === BILLING_MODE_IMAGE && props.imageRateIndependent === true) ||
    (billingMode(m) === BILLING_MODE_VIDEO && props.videoRateIndependent === true)
}

/** 非 token 行的生效倍率，图片和视频可分别覆盖通用倍率。 */
function requestRate(m: PlazaModel): number {
  if (billingMode(m) === BILLING_MODE_VIDEO && props.videoRateIndependent === true) {
    return Math.max(0, props.videoRateMultiplier ?? 1)
  }
  return billingMode(m) === BILLING_MODE_IMAGE && props.imageRateIndependent === true
    ? (props.imageRateMultiplier ?? 1)
    : effectiveRate.value
}

/** 非 token 单价乘该行生效倍率，不换算为每百万 token。 */
function paidRequestPrice(m: PlazaModel, value: number | null | undefined, period: PlazaTimePricingPeriod | null): string {
  if (value == null) return '-'
  return formatPlazaPrice(value * requestRate(m) * (period?.multiplier ?? 1), 1, 'credit', props.priceDisplay)
}

/** 官方参考价不乘倍率；数字本身是人民币计价（国模基准）时按 CNY 原数展示，不再换算。 */
function official(m: PlazaModel, value: number | null | undefined): string {
  if (value == null) return '-'
  const valueCurrency = m.official_pricing?.currency === 'CNY' ? 'CNY' : 'USD'
  return formatPlazaPrice(value, 1_000_000, 'usd', props.priceDisplay, plazaOfficialCurrency(m, props.priceDisplay), valueCurrency)
}

/** 非 token 计费的单位后缀:按图片 → “/ 张”,按视频 → “/ 秒”,按次 → “/ 次”。 */
function perUnitSuffix(m: PlazaModel): string {
  const mode = billingMode(m)
  if (mode === BILLING_MODE_IMAGE) return t('modelPlaza.table.perUnitImage')
  if (mode === BILLING_MODE_VIDEO) return t('modelPlaza.table.perUnitSecond')
  return t('modelPlaza.table.perUnitRequest')
}

type CacheFields = Pick<UserPricingInterval, 'cache_write_price' | 'cache_write_1h_price' | 'cache_write_12h_price' | 'cache_read_price'>
/** 官方参考价与旧响应沿用原有写入时长，显式费率仅作用于实付列。 */
const CachePrices: FunctionalComponent<{
  prices?: CacheFields | null
  rates?: PlazaModel['token_rates']
  format: (value: number | null | undefined) => string
  short?: boolean
}> = ({ prices, rates, format, short }) => {
  const writes = explicitCacheWrites(prices?.cache_write_price, rates ?? {
    write_1h: prices?.cache_write_1h_price ?? undefined, write_12h: prices?.cache_write_12h_price ?? undefined
  })
  if (!writes.length && prices?.cache_read_price == null) return h('span', { class: 'muted' }, '-')
  const write = [
    h('span', { class: 'muted' }, t(short ? 'modelPlaza.table.cacheWriteShort' : 'modelPlaza.table.cacheWrite')),
    writes.length ? '' : ' -',
    ...writes.map(({ duration, price }) => duration ? h('span', { class: 'muted' }, ` (${duration} ${format(price)})`) : ` ${format(price)}`)
  ]
  const read = [h('span', { class: 'muted' }, t(short ? 'modelPlaza.table.cacheReadShort' : 'modelPlaza.table.cacheRead')), ` ${format(prices?.cache_read_price)}`]
  return short ? h('span', [...write, ' ', ...read]) : h('div', [h('div', write), h('div', read)])
}
CachePrices.props = ['prices', 'rates', 'format', 'short']

/** 分时倍率时段(后端只给出倍率 ≠ 1 的时段,已升序)。 */
function timePeriods(m: PlazaModel): PlazaTimePricingPeriod[] {
  return priceSchedule(m)?.periods ?? []
}

/**
 * 时段行 tooltip:仅工作日生效的配置换用带周末回落说明的文案;
 * 分组启用高峰倍率时追加披露——本行价格不含高峰因子,与高峰窗口重叠的部分实付再乘高峰倍率。
 */
function timePricingRowHint(m: PlazaModel): string {
  const key = m.time_pricing?.weekdays_only
    ? 'modelPlaza.table.timePricingRowHintWeekdays'
    : 'modelPlaza.table.timePricingRowHint'
  let hint = t(key, { timezone: m.time_pricing?.timezone }) + ' · ' + timePeriods(m).map(p => `${p.start_time}–${p.end_time}`).join(', ') + ` (${m.time_pricing?.timezone || '?'})`
  if (props.peakWindow) {
    hint += t('modelPlaza.table.timePricingRowHintPeak', {
      window: props.peakWindow,
      multiplier: props.peakRateMultiplier ?? 1
    })
  }
  return hint
}

/** “00:30–08:30”;整分钟的 HH:mm:ss 省略秒。 */
function formatTimeWindow(p: PlazaTimePricingPeriod, m: PlazaModel): string {
  return formatLocalTimeWindow(plazaClock(p.start_time), plazaClock(p.end_time), m.time_pricing?.timezone)
}

/** 上下文档位按下限升序展示(后端已升序,此处兜底)。 */
function sortByContext(intervals: UserPricingInterval[]): UserPricingInterval[] {
  return [...intervals].sort((a, b) => a.min_tokens - b.min_tokens)
}

/** 官方阶梯(后端按目录规则合成,不受分组开关影响)。 */
function officialIntervals(m: PlazaModel): UserPricingInterval[] {
  return sortByContext(m.official_pricing?.intervals ?? [])
}

/** 任一档带缓存价才按档渲染缓存列;否则沿用平价的写入/读取两行。 */
function hasTierCachePricing(intervals: UserPricingInterval[]): boolean {
  return intervals.some((iv) =>
    iv.cache_write_price != null || iv.cache_write_1h_price != null || iv.cache_write_12h_price != null || iv.cache_read_price != null ||
    iv.cache_write_multiplier != null || iv.cache_read_multiplier != null
  )
}

function hasCache(model: PlazaModel) {
  const p = model.pricing
  return p?.cache_read_price != null || p?.cache_write_price != null ||
    (model.token_rates ? explicitCacheWrites(null, model.token_rates).length > 0 : p?.cache_write_1h_price != null || p?.cache_write_12h_price != null) ||
    hasTierCachePricing(tokenIntervals(model))
}

/** 档位说明:整单按档计价,或(平台旧规则)仅超出部分按档计价。 */
function tierHint(m: PlazaModel): string {
  return m.long_context_basis === 'marginal'
    ? t('modelPlaza.table.tierHintMarginal')
    : t('modelPlaza.table.tierHint')
}


/** 按次/按图模式的阶梯定价(仅保留配了按次价的档位)。 */
function requestIntervals(m: PlazaModel): UserPricingInterval[] {
  return (m.pricing?.intervals ?? []).filter((iv) => iv.per_request_price != null)
}

</script>

<style scoped>
.table { min-width: 760px; table-layout: fixed; }
caption { padding: 0 18px 4px; color: var(--ritel-muted); font-size: .875rem; text-align: left; }
.plaza-pricing-table :deep(.muted) { color: var(--ritel-muted); font-size: .875rem; font-weight: 400; }
.pricing-main-row { cursor: pointer; }
.pricing-main-row td, .pricing-details-row dd { overflow-wrap: anywhere; }
.pricing-main-row details > summary { width: fit-content; }
.pricing-main-row .leading-5, .pricing-details-row .leading-5 { white-space: normal; }
.tags { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.tags:not(:empty) { margin-top: 4px; }
b { font-weight: 600; }
.pricing-disclosure svg { transition: transform var(--ritel-move-fast); }
.pricing-details-row td { padding-block: 20px; background: var(--ritel-surface-3); }
.pricing-reference-grid { display: grid; max-width: 56rem; grid-template-columns: 1fr 1fr 1.5fr; gap: 16px 32px; }
@media (max-width: 767px) {
  .table { min-width: 0; }
  .table, tbody, caption { display: block; }
  thead, colgroup { display: none; }
  tbody { display: grid; gap: 4px; }
  .pricing-main-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 16px 18px; border-radius: 14px; background: var(--ritel-surface-2); }
  .table tbody tr td { padding: 0; border: 0; background: none; text-align: left; }
  .pricing-main-row td:first-child, .pricing-main-row td[colspan] { grid-column: 1 / -1; }
  .pricing-main-row td[data-label]::before { display: block; color: var(--ritel-muted); content: attr(data-label); font-size: .875rem; font-weight: 400; }
  .pricing-main-row td:last-child > div { justify-content: flex-start; }
  .pricing-details-row { padding: 16px 18px; border-radius: 14px; background: var(--ritel-surface-3); }
  .pricing-reference-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
