<template>
  <div v-if="loading" class="channels" role="status" :aria-label="t('common.loading')"><i v-for="n in 3" :key="n" class="skeleton h-52 rounded-[36px]" /></div>
  <EmptyState v-else-if="!rows.length" icon="inbox" :title="t('availableChannels.empty')" />
  <div v-else class="channels">
    <section v-for="(channel, index) in rows" :key="`${channel.name}-${index}`" class="card channel" data-testid="channel">
      <header class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <AppHeading as="h2" variant="section">{{ channel.name }}</AppHeading>
        <p v-if="channel.description" class="text-ink-muted">{{ channel.description }}</p>
      </header>
      <div v-for="section in channel.platforms" :key="section.platform" class="platform" data-testid="channel-platform">
        <h3>
          <BrandShape v-bind="markFor(section.platform)" :size="36"><PlatformIcon :platform="section.platform as GroupPlatform" size="md" /></BrandShape>
          {{ platformLabel(section.platform) }}
        </h3>
        <dl>
          <dt class="sr-only">{{ t('availableChannels.columns.groups') }}</dt>
          <dd class="groups">
            <span v-for="group in sorted(section.groups)" :key="group.id" class="group" data-testid="channel-group" :title="t(group.is_exclusive ? 'availableChannels.exclusiveTooltip' : 'availableChannels.publicTooltip')">
              {{ group.name }}
              <b><del v-if="customRate(group) !== null">{{ group.rate_multiplier }}×</del>{{ customRate(group) ?? group.rate_multiplier }}×</b>
              <StatusBadge v-if="group.is_exclusive" status="exclusive" tone="violet" :label="t('availableChannels.exclusive')" />
              <StatusBadge v-if="group.subscription_type === 'subscription'" status="subscription" tone="info" :label="t('modelPlaza.badges.subscription')" />
              <small v-if="hasPeakRate(group)" :title="peakRateTitle(group)"><Icon name="clock" size="xs" />{{ peakRateLabel(group) }}</small>
            </span>
            <span v-if="!section.groups.length" class="text-ink-muted" :title="text('noGroup')">-</span>
          </dd>
          <dt class="sr-only">{{ t('availableChannels.columns.supportedModels') }}</dt>
          <dd class="segmented">
            <div v-for="model in section.supported_models" :key="JSON.stringify([model.platform, model.name])" class="model-row">
              <SupportedModelChip :model="model" :no-pricing-label="t('availableChannels.noPricing')" :show-platform="false" :platform-hint="section.platform" />
              <ChannelModelPrice :model="model" />
              <div class="model-actions">
                <ModelCopyButton :name="model.name" />
                <RouterLink v-if="hasPlaza" class="btn btn-ghost btn-sm" :to="{ path: '/model-plaza', query: { embedded: '1', model: model.name, platform: model.platform || section.platform } }">
                  {{ text('groupPrice') }}
                </RouterLink>
                <ModelSetupButton v-if="section.groups.length" :name="model.name" :platform="model.platform || section.platform" :groups="sorted(section.groups)" />
                <span v-else class="text-sm text-ink-muted">{{ text('noGroup') }}</span>
              </div>
            </div>
            <span v-if="!section.supported_models.length" class="p-4 text-ink-muted">{{ t('availableChannels.noModels') }}</span>
          </dd>
        </dl>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'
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
import StatusBadge from '@/components/common/StatusBadge.vue'
import ModelCopyButton from '@/components/modelPlaza/ModelCopyButton.vue'
import ModelSetupButton from '@/components/modelPlaza/ModelSetupButton.vue'
import { useModelText } from '@/components/modelPlaza/useModelText'
import ChannelModelPrice from './ChannelModelPrice.vue'
import SupportedModelChip from './SupportedModelChip.vue'

const props = defineProps<{
  rows: UserAvailableChannel[]
  loading: boolean
  /** 用户专属倍率（group_id → multiplier）；没有时只显示默认倍率。 */
  userGroupRates: Record<number, number>
}>()
const { t } = useI18n()
const text = useModelText()
const appStore = useAppStore()
const { sections } = useConsoleNav()
const hasPlaza = computed(() => sections.value.some(section => section.tabs.some(tab => tab.path === '/model-plaza?embedded=1')))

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
.channels, .channel { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); }
.channel { padding: 22px 24px 24px; overflow-wrap: anywhere; }
.platform { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 10px 20px; align-items: center; }
h3 { display: flex; align-items: center; gap: 10px; font-family: var(--ritel-ui); font-size: 1rem; font-weight: 600; }
dl { display: contents; }
.groups, .group, .group small, .model-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.groups { gap: 4px 20px; }
.group { font-size: .9375rem; }
.group b { font-weight: 650; font-variant-numeric: tabular-nums; }
.group del { margin-right: 4px; font-weight: 400; color: var(--ritel-muted); }
.group small { font-size: .875rem; color: var(--ritel-orange-deep); }
.segmented { grid-column: 1 / -1; }
.model-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr) max-content; gap: 4px 20px; align-items: center; padding: 6px 14px; }
.model-actions { justify-content: flex-end; }
.model-actions :deep(.model-copy) { color: var(--ritel-fg); }
@media (max-width: 1119px) {
  .model-row { grid-template-columns: minmax(0, 1fr) auto; padding-inline: 18px; }
  .model-actions { grid-column: 2; grid-row: 1 / 3; }
}
@media (max-width: 720px) {
  .channel { padding: 18px 14px 14px; border-radius: 28px; }
  .channel header, .groups, h3 { padding-inline: 6px; }
  .platform { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .model-row { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 4px 16px; }
  .model-actions .btn { padding-inline: 6px; }
  .model-actions:lang(en) :deep(.model-copy span) { display: none; }
  .model-actions:lang(en) :deep(.model-copy) { width: 44px; }
  .model-actions { grid-column: auto; grid-row: auto; justify-content: space-between; margin: 4px -8px 0; }
}
</style>
