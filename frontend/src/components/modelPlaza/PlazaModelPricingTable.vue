<template>
  <div class="plaza-pricing-table overflow-x-auto">
    <table class="w-full border-collapse text-sm tabular-nums" :class="sitePricesOnly ? 'min-w-[600px] table-auto' : 'min-w-[760px] table-fixed'">
      <colgroup v-if="!sitePricesOnly"><col class="w-[28%]" /><col class="w-[18%]" /><col class="w-[18%]" /><col class="w-[24%]" /><col class="w-[12%]" /></colgroup>
      <thead>
        <tr
          class="text-xs font-semibold  text-gray-500 dark:text-dark-400"
        >
          <th
            rowspan="2"
            class="py-2.5 pl-0 pr-4 text-left align-middle dark:border-dark-700/60"
          >
            {{ t('modelPlaza.table.model') }}
          </th>
          <th :colspan="sitePricesOnly ? 4 : 3" class="pz-bg pt-2 text-center">
            <div class="pz-title border-b pb-2 font-semibold">
              {{ t(sitePricesOnly ? 'modelPlaza.catalog.sitePrice' : effectiveRate > 1 ? 'modelPlaza.table.paidPriceByRate' : 'modelPlaza.table.paidPrice') }} · {{ paidCurrencyLabel }}
              <span v-if="hasTokenPricing" class="pz-unit ml-1 normal-case font-normal">{{ tokenUnitLabel }}</span>
            </div>
          </th>
          <th
            rowspan="2"
            class="py-2.5 pl-3 pr-0 text-right align-middle dark:border-dark-700/60"
          >
            {{ t('modelPlaza.table.rate') }}
          </th>
        </tr>
        <tr
          class="border-b border-gray-200 text-left text-xs font-medium leading-4 text-gray-400 dark:border-dark-700 dark:text-dark-500"
        >
          <th class="pz-bg px-3 py-2 font-medium">{{ t('modelPlaza.table.input') }}</th>
          <th class="pz-bg px-3 py-2 font-medium">{{ t('modelPlaza.table.output') }}</th>
          <template v-if="sitePricesOnly">
            <th class="pz-bg whitespace-nowrap px-3 py-2 font-medium">{{ t('modelPlaza.catalog.cacheRead') }}</th>
            <th class="pz-bg whitespace-nowrap px-3 py-2 font-medium">{{ t('modelPlaza.catalog.cacheWrite') }}</th>
          </template>
          <th v-else class="pz-bg px-3 py-2 font-medium">{{ t('modelPlaza.table.cache') }}</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="{ model: m, period, key, tier, span } in rows" :key="key">
        <tr
          @click="!sitePricesOnly && toggleRow($event, key)"
          :class="{ 'cursor-pointer': !sitePricesOnly }"
          class="pricing-main-row border-b border-gray-100 transition-colors last:border-b-0 hover:bg-gray-50/70 dark:border-dark-800 dark:hover:bg-dark-800/50"
        >
          <!-- 模型名 + 非 token 计费模式徽章;分时时段行额外标注时段 -->
          <td v-if="span !== 0" :rowspan="span" class="py-2.5 pl-0 pr-4 align-middle dark:border-dark-700/60">
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-if="!sitePricesOnly"
                type="button"
                class="pricing-disclosure"
                :aria-expanded="expanded.has(key) ? 'true' : 'false'"
                :aria-label="t('modelPlaza.table.officialPrice')"
                @click.stop="toggleExpanded(key)"
              >
                <Icon :name="expanded.has(key) ? 'chevronDown' : 'chevronRight'" size="xs" aria-hidden="true" />
              </button>
              <span class="inline-flex min-w-0 items-center gap-1">
                <span data-model-name class="min-w-0 break-words font-medium text-gray-900 dark:text-white">{{ m.profile?.display_name || m.name }}</span><span v-if="m.profile?.display_name" class="text-xs text-gray-500">{{ m.name }}</span>
                <button
                  type="button"
                  class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-500 transition-colors hover:bg-gray-100 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-dark-300 dark:hover:bg-dark-700 dark:hover:text-primary-400"
                  :title="t('modelPlaza.table.copyModelId', { model: m.name })"
                  :aria-label="t('modelPlaza.table.copyModelId', { model: m.name })"
                  @click="copyToClipboard(m.name)"
                >
                  <Icon name="copy" size="sm" aria-hidden="true" />
                </button>
              </span>
              <span v-if="m.tariff_mode !== 'expression' && billingMode(m) === BILLING_MODE_TOKEN && (m.pricing?.image_minimum_charge ?? 0) > 0"
                class="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700 dark:bg-amber-900/20 dark:text-amber-300"
                data-image-minimum-charge :title="t('imageUsage.minimumHelp')">
                {{ t('modelPlaza.currency.minimumCharge', { amount: formatPlazaPrice(m.pricing?.image_minimum_charge, 1, 'credit', props.priceDisplay) }) }}
              </span>
              <!-- 时段徽章紧跟模型名,其余徽章排在后面,空间不足时先换行的是它们 -->
              <span
                v-if="period"
                class="inline-flex max-w-full flex-wrap items-center whitespace-normal [overflow-wrap:anywhere] rounded-md bg-gray-100 px-1 py-0.5 font-mono text-xs font-medium text-gray-500 dark:bg-dark-700/70 dark:text-dark-300"
                :title="timePricingRowHint(m)"
              >
                <span v-if="m.time_pricing?.weekdays_only" class="mr-1 font-sans">{{
                  t('modelPlaza.table.timePricingWeekdays')
                }}</span>
                {{ formatTimeWindow(period, m) }}
              </span>
              <span
                v-if="platform && m.platform !== platform"
                :class="[
                  'inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium',
                  platformBadgeLightClass(m.platform)
                ]"
              >
                {{ platformLabel(m.platform) }}
              </span>
              <span
                v-if="billingMode(m) !== BILLING_MODE_TOKEN"
                class="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-dark-700/70 dark:text-dark-300"
              >
                {{ billingModeLabel(m) }}
              </span>
              <span
                v-if="m.long_context_basis === 'marginal'"
                class="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-dark-700/70 dark:text-dark-300"
                :title="t('modelPlaza.table.tierHintMarginal')"
              >
                {{ t('modelPlaza.table.marginalBadge') }}
              </span>
              <span
                v-for="([effort, multiplier]) in reasoningEffortMultipliers(m)"
                :key="effort"
                class="rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/20 dark:text-amber-300"
                :title="t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier })"
                :data-reasoning-effort="effort"
              >
                {{ t('modelPlaza.table.reasoningMultiplierBadge', { effort, multiplier }) }}
              </span>
            </div>
            <div
              v-if="m.tariff_mode !== 'expression' && !sitePricesOnly && basePriceMultipliers.get(m)?.length"
              class="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] leading-4"
              data-base-price-multipliers
              :title="t('modelPlaza.table.basePriceMultiplierHint')"
            >
              <span class="font-medium text-amber-700 dark:text-amber-300">{{ t('modelPlaza.table.separatePricing') }}</span>
              <span
                v-for="adjustment in basePriceMultipliers.get(m)"
                :key="adjustment.field"
                class="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
                :data-price-field="adjustment.field"
              >
                {{ t(`modelPlaza.table.basePriceFields.${adjustment.field}`) }} {{ multiplierText(adjustment) }}×
              </span>
              <span class="basis-full text-gray-500 dark:text-dark-400">{{ t(effectiveRate > 1 ? 'modelPlaza.table.basePriceMultiplierBasisByRate' : 'modelPlaza.table.basePriceMultiplierBasis') }}</span>
            </div>
          </td>

          <!-- 每档独立一行，缓存写入有多个时长时，其他三列仍与同档对齐。 -->
          <template v-if="m.tariff_mode === 'expression'"><td :colspan="sitePricesOnly ? 4 : 3" class="pz-cell px-3 py-2.5 font-medium">{{ t('modelPlaza.catalog.rulePricing') }}<span v-if="period" class="ml-2">{{ period.multiplier }}×</span></td></template>
          <template v-else-if="sitePricesOnly && billingMode(m) === BILLING_MODE_TOKEN">
            <td class="pz-cell site-price font-semibold">
              <span v-if="tier" class="mr-1 font-sans font-normal text-gray-500 dark:text-dark-400" :title="tierHint(m)">
                {{ tierLabel(tier) }}
              </span>
              {{ paidTokenPrice((tier ?? m.pricing)?.input_price, period) }}
            </td>
            <td class="pz-cell site-price font-semibold">{{ paidTokenPrice((tier ?? m.pricing)?.output_price, period) }}</td>
            <td class="pz-cell site-price">{{ paidTokenPrice((tier ?? m.pricing)?.cache_read_price, period) }}</td>
            <td class="pz-cell site-price">
              <div v-for="write in catalogCacheWrites(m.platform, tier ?? m.pricing, m.token_rates)" :key="write.duration" class="flex items-baseline gap-2">
                <span v-if="write.duration" class="min-w-8 font-sans text-[11px] text-gray-500 dark:text-dark-400">{{ write.duration }}</span>
                {{ paidTokenPrice(write.price, period) }}
              </div>
            </td>
          </template>

          <!-- V1 保留原来的缓存合并列和官方参考价。 -->
          <template v-else-if="billingMode(m) === BILLING_MODE_TOKEN">
            <td class="pz-cell px-3 py-2.5 align-middle font-mono font-semibold text-gray-900 dark:text-gray-50">
              <template v-if="tokenIntervals(m).length">
                <div
                  v-for="(iv, idx) in tokenIntervals(m)"
                  :key="idx"
                  class="whitespace-nowrap text-xs leading-5"
                >
                  <span class="mr-1 font-sans font-normal text-gray-400 dark:text-dark-500" :title="tierHint(m)">{{ tierLabel(iv) }}</span>
                  {{ paidTokenPrice(iv.input_price, period) }}
                </div>
              </template>
              <template v-else>{{ paidTokenPrice(m.pricing?.input_price, period) }}</template>
            </td>
            <td class="pz-cell px-3 py-2.5 align-middle font-mono font-semibold text-gray-900 dark:text-gray-50">
              <template v-if="tokenIntervals(m).length">
                <div
                  v-for="(iv, idx) in tokenIntervals(m)"
                  :key="idx"
                  class="whitespace-nowrap text-xs leading-5"
                  :title="tierHint(m)"
                >
                  {{ paidTokenPrice(iv.output_price, period) }}
                </div>
              </template>
              <template v-else>{{ paidTokenPrice(m.pricing?.output_price, period) }}</template>
            </td>
            <td class="pz-cell px-3 py-2.5 align-middle">
              <template v-if="hasTierCachePricing(tokenIntervals(m))">
                <div
                  v-for="(iv, idx) in tokenIntervals(m)"
                  :key="idx"
                  class="whitespace-nowrap font-mono text-xs leading-5 text-gray-800 dark:text-gray-200"
                  :title="tierHint(m)"
                >
                  <template v-if="iv.cache_write_price != null || iv.cache_write_1h_price != null || iv.cache_write_12h_price != null || iv.cache_read_price != null">
                    <span class="font-sans font-normal text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheWriteShort') }}</span>
                    {{ paidTokenPrice(iv.cache_write_price, period) }}
                    <template v-if="iv.cache_write_1h_price != null"
                      ><span class="font-sans font-normal text-gray-400 dark:text-dark-500"> (1h </span>{{ paidTokenPrice(iv.cache_write_1h_price, period)
                      }}<span class="font-sans font-normal text-gray-400 dark:text-dark-500">)</span></template
                    ><template v-if="iv.cache_write_12h_price != null"
                      ><span class="font-sans font-normal text-gray-400 dark:text-dark-500"> (12h </span>{{ paidTokenPrice(iv.cache_write_12h_price, period)
                      }}<span class="font-sans font-normal text-gray-400 dark:text-dark-500">)</span></template
                    >
                    <span class="ml-1 font-sans font-normal text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheReadShort') }}</span>
                    {{ paidTokenPrice(iv.cache_read_price, period) }}
                  </template>
                  <span v-else class="text-gray-400 dark:text-dark-500">-</span>
                </div>
              </template>
              <div
                v-else-if="hasCachePricing(m)"
                class="space-y-0.5 font-mono text-xs text-gray-800 dark:text-gray-200"
              >
                <template v-if="m.token_rates">
                  <div v-for="write in catalogCacheWrites(m.platform, m.pricing, m.token_rates)" :key="write.duration">
                    <span class="mr-1 font-sans text-gray-500 dark:text-dark-400">{{ t('modelPlaza.table.cacheWrite') }} {{ write.duration }}</span>
                    {{ paidTokenPrice(write.price, period) }}
                  </div>
                </template>
                <div v-else>
                  <span class="mr-1 font-sans font-normal text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheWrite') }}</span>
                  {{ paidTokenPrice(m.pricing?.cache_write_price, period)
                  }}<template v-if="m.pricing?.cache_write_1h_price != null"
                    ><span class="font-sans font-normal text-gray-400 dark:text-dark-500"> (1h </span>{{ paidTokenPrice(m.pricing.cache_write_1h_price, period)
                    }}<span class="font-sans font-normal text-gray-400 dark:text-dark-500">)</span></template
                  ><template v-if="m.pricing?.cache_write_12h_price != null"
                    ><span class="font-sans font-normal text-gray-400 dark:text-dark-500"> (12h </span>{{ paidTokenPrice(m.pricing.cache_write_12h_price, period)
                    }}<span class="font-sans font-normal text-gray-400 dark:text-dark-500">)</span></template
                  >
                </div>
                <div>
                  <span class="mr-1 font-sans font-normal text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheRead') }}</span>
                  {{ paidTokenPrice(m.pricing?.cache_read_price, period) }}
                </div>
              </div>
              <span v-else class="text-gray-400 dark:text-dark-500">-</span>
            </td>
          </template>

          <!-- 按次 / 按图片计费:实付区整体合并,阶梯芯片或单一按次价 -->
          <template v-else>
            <td :colspan="sitePricesOnly ? 4 : 3" class="pz-cell px-3 py-2.5 align-middle">
              <div
                v-if="requestIntervals(m).length"
                class="flex flex-wrap items-center gap-1.5"
              >
                <span
                  v-for="(iv, idx) in requestIntervals(m)"
                  :key="idx"
                  class="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-800 dark:bg-dark-700/60 dark:text-gray-200"
                >
                  <span class="font-sans text-gray-400 dark:text-dark-500">{{ tierLabel(iv) }}</span>
                  {{ paidRequestPrice(m, iv.per_request_price, period)
                  }}<span class="font-sans text-gray-400 dark:text-dark-500">{{ perUnitSuffix(m) }}</span>
                </span>
              </div>
              <template v-else-if="m.pricing?.per_request_price != null">
                <span class="font-mono font-semibold text-gray-900 dark:text-gray-50">
                  {{ paidRequestPrice(m, m.pricing.per_request_price, period) }}
                </span>
                <span class="ml-1 text-xs text-gray-400 dark:text-dark-500">{{ perUnitSuffix(m) }}</span>
              </template>
              <span v-else class="text-gray-400 dark:text-dark-500">-</span>
            </td>
          </template>

          <!-- 折扣倍率(分时时段行展示 生效倍率×时段倍率;生图独立倍率行展示独立倍率;专属倍率划线展示原倍率) -->
          <td
            v-if="span !== 0" :rowspan="span"
            class="py-2.5 pl-3 pr-0 text-right align-middle font-mono text-xs dark:border-dark-700/60"
          >
            <span
              v-if="period"
              class="font-bold text-primary-600 dark:text-primary-400"
              :title="t('modelPlaza.table.timePricingRateHint', { rate: effectiveRate, multiplier: period.multiplier })"
              >{{ Number(periodRate(period).toPrecision(12)) }}x</span
            >
            <span
              v-else-if="usesIndependentMediaRate(m)"
              class="font-bold text-gray-700 dark:text-gray-300"
              >{{ requestRate(m) }}x</span
            >
            <template v-else-if="hasCustomRate">
              <span class="mr-1 text-gray-400 line-through dark:text-dark-500">{{ rateMultiplier }}x</span>
              <span class="font-bold text-primary-600 dark:text-primary-400">{{ effectiveRate }}x</span>
            </template>
            <span v-else class="font-bold text-gray-700 dark:text-gray-300">{{ effectiveRate }}x</span>
          </td>
        </tr>
        <tr v-if="!sitePricesOnly" v-show="expanded.has(key)" class="pricing-details-row" :data-price-reference="key">
          <td colspan="5" class="py-5">
            <AppHeading as="h4" variant="minor" class="mb-4">{{ t('modelPlaza.table.officialPrice') }} · {{ plazaOfficialCurrency(m, priceDisplay) }} <span v-if="hasTokenPricing" class="font-normal text-gray-500">{{ tokenUnitLabel }}</span></AppHeading>
            <dl class="pricing-reference-grid">
              <div class="min-w-0">
                <dt class="mb-2 text-xs text-gray-500">{{ t('modelPlaza.table.input') }}</dt>
                <dd class="font-mono text-sm" data-reference-field="input">
            <template v-if="officialIntervals(m).length">
              <div
                v-for="(iv, idx) in officialIntervals(m)"
                :key="idx"
                class="whitespace-nowrap leading-5"
              >
                <span class="mr-1 font-sans text-gray-400 dark:text-dark-500" :title="t('modelPlaza.table.tierHint')">{{ tierLabel(iv) }}</span>
                {{ official(m, iv.input_price) }}
              </div>
            </template>
            <template v-else>{{ official(m, m.official_pricing?.input_price) }}</template>

                </dd>
              </div>
              <div class="min-w-0">
                <dt class="mb-2 text-xs text-gray-500">{{ t('modelPlaza.table.output') }}</dt>
                <dd class="font-mono text-sm" data-reference-field="output">
            <template v-if="officialIntervals(m).length">
              <div
                v-for="(iv, idx) in officialIntervals(m)"
                :key="idx"
                class="whitespace-nowrap leading-5"
                :title="t('modelPlaza.table.tierHint')"
              >
                {{ official(m, iv.output_price) }}
              </div>
            </template>
            <template v-else>{{ official(m, m.official_pricing?.output_price) }}</template>

                </dd>
              </div>
              <div class="min-w-0">
                <dt class="mb-2 text-xs text-gray-500">{{ t('modelPlaza.table.cache') }}</dt>
                <dd class="font-mono text-sm" data-reference-field="cache">
            <template v-if="hasTierCachePricing(officialIntervals(m))">
              <div
                v-for="(iv, idx) in officialIntervals(m)"
                :key="idx"
                class="whitespace-nowrap font-mono text-xs leading-5 text-gray-500 dark:text-dark-400"
                :title="t('modelPlaza.table.tierHint')"
              >
                <template v-if="iv.cache_write_price != null || iv.cache_write_1h_price != null || iv.cache_write_12h_price != null || iv.cache_read_price != null">
                  <span class="font-sans text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheWriteShort') }}</span>
                  {{ official(m, iv.cache_write_price) }}
                  <template v-if="iv.cache_write_1h_price != null"
                    ><span class="font-sans text-gray-400 dark:text-dark-500"> (1h </span>{{ official(m, iv.cache_write_1h_price)
                    }}<span class="font-sans text-gray-400 dark:text-dark-500">)</span></template
                  ><template v-if="iv.cache_write_12h_price != null"
                    ><span class="font-sans text-gray-400 dark:text-dark-500"> (12h </span>{{ official(m, iv.cache_write_12h_price)
                    }}<span class="font-sans text-gray-400 dark:text-dark-500">)</span></template
                  >
                  <span class="ml-1 font-sans text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheReadShort') }}</span>
                  {{ official(m, iv.cache_read_price) }}
                </template>
                <span v-else class="text-gray-400 dark:text-dark-500">-</span>
              </div>
            </template>
            <div
              v-else-if="m.official_pricing && hasOfficialCache(m.official_pricing)"
              class="space-y-0.5 font-mono text-xs text-gray-500 dark:text-dark-400"
            >
              <div>
                <span class="mr-1 font-sans font-normal text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheWrite') }}</span>
                {{ official(m, m.official_pricing.cache_write_price)
                }}<template v-if="m.official_pricing.cache_write_1h_price != null"
                  ><span class="font-sans text-gray-400 dark:text-dark-500"> (1h </span>{{ official(m, m.official_pricing.cache_write_1h_price)
                  }}<span class="font-sans text-gray-400 dark:text-dark-500">)</span></template
                ><template v-if="m.official_pricing.cache_write_12h_price != null"
                  ><span class="font-sans text-gray-400 dark:text-dark-500"> (12h </span>{{ official(m, m.official_pricing.cache_write_12h_price)
                  }}<span class="font-sans text-gray-400 dark:text-dark-500">)</span></template
                >
              </div>
              <div>
                <span class="mr-1 font-sans font-normal text-gray-400 dark:text-dark-500">{{ t('modelPlaza.table.cacheRead') }}</span>
                {{ official(m, m.official_pricing.cache_read_price) }}
              </div>
            </div>
            <span v-else class="text-gray-400 dark:text-dark-500">-</span>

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
import { formatLocalTimeWindow } from '@/utils/peak-rate'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { catalogCacheWrites, plazaClock, tierLabel, tokenIntervals } from './plazaCatalog'
import { plazaPriceMultipliers, type PlazaPriceMultiplier } from '@/utils/plazaPriceMultipliers'
import { formatPlazaPrice, plazaOfficialCurrency, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import { platformBadgeLightClass, platformLabel } from '@/utils/platformColors'
import {
  BILLING_MODE_TOKEN,
  BILLING_MODE_IMAGE,
  BILLING_MODE_VIDEO,
  REASONING_EFFORT_LEVELS,
  type BillingMode
} from '@/constants/channel'
import type { PlazaModel, PlazaTimePricingPeriod } from '@/api/modelPlaza'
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
  tokenUnit?: '1K' | '1M'
  sitePricesOnly?: boolean
  models: PlazaModel[]
  /** 分组平台，用于跨平台模型标记。 */
  platform?: string
  /** 分组默认倍率。 */
  rateMultiplier: number
  /** 用户专属倍率;与默认不同,实付价按此计算并划线展示原倍率。 */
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
const { copyToClipboard } = useClipboard()
const expanded = ref(new Set<string>())
function toggleExpanded(key: string) {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expanded.value = next
}
function toggleRow(event: MouseEvent, key: string) {
  if ((event.target as HTMLElement).closest('button, a, input, select') || window.getSelection()?.toString()) return
  toggleExpanded(key)
}


const tokenScale = computed(() => props.tokenUnit === '1K' ? 1_000 : 1_000_000)
const tokenUnitLabel = computed(() => props.tokenUnit === '1K'
  ? t('modelPlaza.catalog.tokenUnit', { unit: '1K' })
  : t('modelPlaza.table.unitPerMillion'))

/**
 * 展示顺序:
 * 1. token 计费的排在前,按图/按次计费的沉到末尾——它们的官方 token 价与实付的按张/按次价不同量纲,混排无意义;
 * 2. 组内按官方输出价从高到低,无官方价的排最后;
 * 3. 同价按名称降序(新版本号在前,如 gpt-5.6 先于 gpt-5.5)。
 */
const hasTokenPricing = computed(() => props.models.some(m => billingMode(m) === BILLING_MODE_TOKEN))

const sortedModels = computed(() => {
  return props.models.filter(model => model.profile?.status !== 'hidden').sort((a, b) => {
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
const basePriceMultipliers = computed(() => new Map(props.models.map(m => [m, plazaPriceMultipliers(m)])))
function multiplierText(value: PlazaPriceMultiplier): string {
  const format = (n: number) => Number(n.toPrecision(6)).toString()
  return Math.abs(value.max - value.min) < 0.0001
    ? format(value.min)
    : `${format(value.min)}–${format(value.max)}`
}

const effectiveRate = computed(() => props.userRateMultiplier ?? props.rateMultiplier)
const hasCustomRate = computed(
  () => props.userRateMultiplier != null && props.userRateMultiplier !== props.rateMultiplier
)

function billingMode(m: PlazaModel): BillingMode {
  return (m.pricing?.billing_mode || BILLING_MODE_TOKEN) as BillingMode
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
  tier?: UserPricingInterval
  span?: number
}

const rows = computed<PlazaRow[]>(() =>
  sortedModels.value.flatMap((m) => {
    const base: PlazaRow = { model: m, period: null, key: `${m.platform}:${m.name}` }
    const periodRows = timePeriods(m).map<PlazaRow>((p, idx) => ({
      model: m,
      period: p,
      key: `${m.platform}:${m.name}:${idx}`
    }))
    const periods = [base, ...periodRows]
    if (!props.sitePricesOnly || billingMode(m) !== BILLING_MODE_TOKEN) return periods
    const tiers = tokenIntervals(m)
    if (!tiers.length) return periods
    return periods.flatMap(row => tiers.map((tier, i) => ({
      ...row, tier, key: JSON.stringify([row.key, i]), span: i === 0 ? tiers.length : 0
    })))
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
  return formatPlazaPrice(value * rate, tokenScale.value, 'credit', props.priceDisplay)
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
  const factor = m.tariff_mode === 'per_request' && period ? period.multiplier : 1
  return formatPlazaPrice(value * requestRate(m) * factor, 1, 'credit', props.priceDisplay)
}

/** 官方参考价不乘倍率；数字本身是人民币计价（国模基准）时按 CNY 原数展示，不再换算。 */
function official(m: PlazaModel, value: number | null | undefined): string {
  if (value == null) return '-'
  const valueCurrency = m.official_pricing?.currency === 'CNY' ? 'CNY' : 'USD'
  return formatPlazaPrice(value, tokenScale.value, 'usd', props.priceDisplay, plazaOfficialCurrency(m, props.priceDisplay), valueCurrency)
}

/** 非 token 计费的单位后缀:按图片 → “/ 张”,按视频 → “/ 秒”,按次 → “/ 次”。 */
function perUnitSuffix(m: PlazaModel): string {
  const mode = billingMode(m)
  if (mode === BILLING_MODE_IMAGE) return t('modelPlaza.table.perUnitImage')
  if (mode === BILLING_MODE_VIDEO) return t('modelPlaza.table.perUnitSecond')
  return t('modelPlaza.table.perUnitRequest')
}

function hasCachePricing(m: PlazaModel): boolean {
  if (m.token_rates) {
    return m.pricing?.cache_read_price != null ||
      catalogCacheWrites(m.platform, m.pricing, m.token_rates).some(write => write.price != null)
  }
  return m.pricing?.cache_write_price != null || m.pricing?.cache_write_1h_price != null || m.pricing?.cache_write_12h_price != null || m.pricing?.cache_read_price != null
}

function hasOfficialCache(o: NonNullable<PlazaModel['official_pricing']>): boolean {
  return o.cache_write_price != null || o.cache_read_price != null || o.cache_write_1h_price != null || o.cache_write_12h_price != null
}

/** 分时倍率时段(后端只给出倍率 ≠ 1 的时段,已升序)。 */
function timePeriods(m: PlazaModel): PlazaTimePricingPeriod[] {
  return m.time_pricing?.periods ?? []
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
.plaza-pricing-table { position: relative; }
.site-price { white-space: nowrap; padding: .625rem .75rem; font-family: ui-monospace, monospace; font-size: .75rem; }
.pz-title { color: var(--ritel-fg); border-color: var(--ritel-border); }
.pz-unit { color: var(--ritel-muted); }
.pricing-disclosure { display: inline-grid; flex: none; width: 24px; height: 28px; place-items: center; color: var(--ritel-muted); border-radius: 0; }
.pricing-disclosure:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.pricing-details-row { border-bottom: 1px solid var(--ritel-border); }
.pricing-reference-grid { display: grid; grid-template-columns: 1fr 1fr 1.5fr; gap: 2rem; max-width: 64rem; }
</style>
