<template>
  <div v-if="loading" class="channels" role="status" :aria-label="t('common.loading')"><i v-for="n in 3" :key="n" class="skeleton h-52 rounded-[36px]" /></div>
  <EmptyState v-else-if="!rows.length" icon="inbox" :title="t('availableChannels.empty')" />
  <div v-else class="channels">
    <section v-for="(channel, index) in rows" :key="`${channel.name}-${index}`" class="card card-body" data-testid="channel">
      <AppHeading as="h2" variant="section">{{ channel.name }}</AppHeading>
      <p v-if="channel.description" class="text-ink-muted [overflow-wrap:anywhere]">{{ channel.description }}</p>
      <div class="segmented mt-4">
        <div v-for="section in channel.platforms" :key="section.platform" class="platform" data-testid="channel-platform">
          <h3><BrandShape v-bind="markFor(section.platform)" :size="40"><PlatformIcon :platform="section.platform as GroupPlatform" size="md" /></BrandShape>{{ platformLabel(section.platform) }}</h3>
          <dl>
            <dt>{{ t('availableChannels.columns.groups') }}</dt>
            <dd>
              <span v-for="group in sorted(section.groups)" :key="group.id" class="group" data-testid="channel-group" :title="t(group.is_exclusive ? 'availableChannels.exclusiveTooltip' : 'availableChannels.publicTooltip')">
                {{ group.name }}
                <b><del v-if="customRate(group) !== null">{{ group.rate_multiplier }}×</del>{{ customRate(group) ?? group.rate_multiplier }}×</b>
                <em v-if="group.is_exclusive">{{ t('availableChannels.exclusive') }}</em>
                <small v-if="hasPeakRate(group)" :title="peakRateTitle(group)"><Icon name="clock" size="xs" />{{ peakRateLabel(group) }}</small>
              </span>
              <span v-if="!section.groups.length" class="text-ink-muted">-</span>
            </dd>
            <dt>{{ t('availableChannels.columns.supportedModels') }}</dt>
            <dd>
              <SupportedModelChip
                v-for="model in section.supported_models" :key="model.name" :model="model" :no-pricing-label="t('availableChannels.noPricing')"
                :show-platform="false" :platform-hint="section.platform"
              />
              <span v-if="!section.supported_models.length" class="text-ink-muted">{{ t('availableChannels.noModels') }}</span>
            </dd>
          </dl>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import type { UserAvailableChannel, UserAvailableGroup } from '@/api/channels'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'
import type { GroupPlatform } from '@/types'
import { formatPeakRateWindow, hasPeakRate, serverTimezoneLabel, sourcePeakRateWindow } from '@/utils/peak-rate'
import { platformLabel } from '@/utils/platformColors'
import SupportedModelChip from './SupportedModelChip.vue'

const props = defineProps<{
  rows: UserAvailableChannel[]
  loading: boolean
  /** 用户专属倍率（group_id → multiplier）；没有时只显示默认倍率。 */
  userGroupRates: Record<number, number>
}>()
const { t } = useI18n()
const appStore = useAppStore()

/** 专属分组排在前面。 */
const sorted = (groups: UserAvailableGroup[]) => [...groups].sort((a, b) => Number(b.is_exclusive) - Number(a.is_exclusive))
const customRate = (group: UserAvailableGroup) => {
  const rate = props.userGroupRates[group.id]
  return rate == null || rate === group.rate_multiplier ? null : rate
}
const zone = () => appStore.cachedPublicSettings?.server_timezone || serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)
const peakRateLabel = (group: UserAvailableGroup) => formatPeakRateWindow(group, zone())
const peakRateTitle = (group: UserAvailableGroup) => t('common.peakRateTooltip', { window: peakRateLabel(group) }) + ' · ' + sourcePeakRateWindow(group, zone()) + t('common.peakRateImageNote')
</script>

<style scoped>
.channels { display: grid; min-width: 0; gap: var(--ritel-gap); }
.platform { display: grid; grid-template-columns: 180px minmax(0, 1fr); gap: 16px 24px; padding: 20px 22px; }
h3 { display: flex; align-items: center; align-self: start; gap: 12px; font-family: var(--ritel-ui); font-size: 1rem; font-weight: 600; }
dl { display: grid; min-width: 0; grid-template-columns: max-content minmax(0, 1fr); gap: 14px 20px; }
dt { padding-top: 6px; color: var(--ritel-muted); font-size: .9375rem; }
dd { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 6px; }
.group { display: inline-flex; max-width: 100%; min-height: 36px; flex-wrap: wrap; align-items: center; gap: 2px 8px; padding: 4px 14px; border-radius: 18px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); font-size: .9375rem; overflow-wrap: anywhere; }
.group b { font-weight: 650; font-variant-numeric: tabular-nums; }
.group del { margin-right: 4px; font-weight: 400; opacity: .7; }
.group em { font-size: .8125rem; font-style: normal; font-weight: 600; }
.group small { display: inline-flex; align-items: center; gap: 4px; font-size: .8125rem; }
@media (max-width: 767px) {
  .platform { grid-template-columns: minmax(0, 1fr); padding: 18px; }
  dl { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  dd + dt { margin-top: 8px; }
}
</style>
