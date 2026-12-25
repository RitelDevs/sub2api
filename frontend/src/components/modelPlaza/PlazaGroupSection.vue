<template>
  <section class="card group-section">
    <header>
      <BrandShape v-if="!statusOnly" v-bind="markFor(group.name)" :size="52"><PlatformIcon :platform="group.platform as GroupPlatform" size="lg" /></BrandShape>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <AppHeading as="h2" :variant="statusOnly ? 'minor' : 'section'">{{ group.name }}</AppHeading>
          <span v-if="group.is_exclusive" class="badge badge-purple">{{ t('modelPlaza.badges.exclusive') }}</span>
          <span v-if="group.subscription_type === 'subscription'" class="badge badge-info">{{ t('modelPlaza.badges.subscription') }}</span>
        </div>
        <template v-if="!statusOnly">
          <p v-if="group.description" class="text-ink-muted">{{ group.description }}</p>
          <p v-if="peakNote" :title="sourcePeakWindow" class="text-sm text-[var(--ritel-orange-deep)]">{{ peakNote }}</p>
          <p v-if="longContextNote" class="text-sm text-ink-muted">{{ longContextNote }}</p>
        </template>
      </div>
      <p v-if="!statusOnly" class="group-rate">
        <del v-if="group.user_rate_multiplier != null && group.user_rate_multiplier !== group.rate_multiplier">{{ group.rate_multiplier }}×</del>
        <strong class="ritel-number-display">{{ group.user_rate_multiplier ?? group.rate_multiplier }}×</strong>
      </p>
      <button v-else type="button" data-plaza-performance class="btn btn-ghost btn-sm" :aria-expanded="showPerformance" @click="showPerformance = !showPerformance">
        {{ t(showPerformance ? 'modelPlaza.performance.collapse' : 'modelPlaza.performance.expand') }}
        <span class="sr-only">{{ group.name }}</span>
        <Icon :name="showPerformance ? 'chevronUp' : 'chevronDown'" size="sm" />
      </button>
    </header>

    <PlazaPerformancePanel v-if="statusOnly && showPerformance" :group-id="group.id" :model="group.models[0]" />
    <template v-if="!statusOnly">
      <PlazaModelPricingTable
        v-if="group.models.length > 0"
        :models="group.models"
        :group="group"
        :price-display="priceDisplay"
        :platform="group.platform"
        :rate-multiplier="group.rate_multiplier"
        :user-rate-multiplier="group.user_rate_multiplier ?? null"
        :image-rate-independent="group.image_rate_independent"
        :image-rate-multiplier="group.image_rate_multiplier"
        :video-rate-independent="group.video_rate_independent"
        :video-rate-multiplier="group.video_rate_multiplier"
        :peak-window="peakWindow"
        :peak-rate-multiplier="group.peak_rate_multiplier"
      />
      <p v-else class="text-ink-muted">{{ t('modelPlaza.detail.noModels') }}</p>
    </template>
  </section>
</template>

<script lang="ts">
import { defineAsyncComponent } from 'vue'

// All expanded groups share one lazy import on first visit to the status tab.
const PlazaPerformancePanel = defineAsyncComponent(() => import('./PlazaPerformancePanel.vue'))
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import PlazaModelPricingTable from './PlazaModelPricingTable.vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import type { PlazaPriceDisplay } from '@/utils/plazaCurrency'
import type { GroupPlatform } from '@/types'
import { hasPeakRate, formatPeakRateWindow, sourcePeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { useAppStore } from '@/stores/app'

const props = defineProps<{
  statusOnly?: boolean
  group: ModelPlazaGroup
  priceDisplay?: PlazaPriceDisplay
}>()

const showPerformance = ref(true)
const { t } = useI18n()
const appStore = useAppStore()

const sourcePeakWindow = computed(() => sourcePeakRateWindow(props.group, appStore.cachedPublicSettings?.server_timezone || serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)))

/** Source-today occurrence displayed with explicit browser-local dates and zone. */
const peakWindow = computed(() => {
  if (!hasPeakRate(props.group)) return ''
  return formatPeakRateWindow(
    props.group,
    appStore.cachedPublicSettings?.server_timezone || serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)
  )
})

const peakNote = computed(() => {
  if (!peakWindow.value) return ''
  return t('modelPlaza.detail.peakNote', {
    window: peakWindow.value,
    multiplier: props.group.peak_rate_multiplier
  })
})

/**
 * 分组关闭了长上下文阶梯、但组内有模型官方带阶梯时提示:实付列只展示基础档,
 * 官方阶梯仅供参考。字段缺失(旧后端)不提示。
 */
const longContextNote = computed(() => {
  if (props.group.long_context_pricing_enabled !== false) return ''
  const hasOfficialLadder = props.group.models.some(
    (m) => (m.official_pricing?.intervals?.length ?? 0) > 1
  )
  return hasOfficialLadder ? t('modelPlaza.detail.longContextDisabledNote') : ''
})
</script>

<style scoped>
.group-section { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 18px; padding: 24px 28px 28px; }
header { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; overflow-wrap: anywhere; }
.group-rate { flex: none; font-size: 1.75rem; }
.group-rate del { margin-right: 6px; color: var(--ritel-muted); font-size: 1rem; }
@media (max-width: 767px) { .group-section { padding: 20px 14px 14px; border-radius: 28px; } header { padding-inline: 6px; gap: 8px; } header > div { flex-basis: 55%; } .group-rate { font-size: 1.25rem; } }
</style>
