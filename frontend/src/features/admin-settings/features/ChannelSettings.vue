<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import ModelPlazaCurrencySettings from '@/components/settings/ModelPlazaCurrencySettings.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import type { SettingsForm } from '../settingsForm'
import { useFeatureCopy } from './featureCopy'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const copy = useFeatureCopy()
const authStore = useAuthStore()
const fieldLabelScope = useId()
const monitor = 'admin.settings.features.channelMonitor'
const plaza = 'admin.settings.features.modelPlaza'
const transit = 'admin.settings.features.publicTransit'
const channelMonitorModes = ['v1', 'v2', 'v3'] as const
const modelPlazaModes = ['v1', 'v2'] as const
</script>

<template>
  <SettingsSection
    anchor="settings-section-features-channel-monitor" :title="t(`${monitor}.title`)"
    :description="t(`${monitor}.description`)" :link="{ to: '/admin/channels/monitor', label: t(`${monitor}.configureLink`) }"
  >
    <SwitchField v-model="form.channel_monitor_enabled" :label="t(`${monitor}.enabled`)" :hint="t(`${monitor}.enabledHint`)" />
    <template v-if="form.channel_monitor_enabled">
      <fieldset>
        <legend class="input-label">{{ t(`${monitor}.mode`) }}</legend>
        <SegmentedControl
          test-id-prefix="settings-monitor-mode" :label="t(`${monitor}.mode`)"
          :model-value="form.channel_monitor_mode || 'v1'"
          :options="channelMonitorModes.map(value => ({ value, label: t(`${monitor}.mode${value.toUpperCase()}`) }))"
          @update:model-value="form.channel_monitor_mode = $event"
        />
        <p class="input-hint">{{ t(`${monitor}.mode${(form.channel_monitor_mode || 'v1').toUpperCase()}Hint`) }}</p>
      </fieldset>
      <template v-if="form.channel_monitor_mode === 'v1'">
        <label class="block">
          <span :id="`field-${fieldLabelScope}-129`" class="input-label">
            {{ t(`${monitor}.defaultInterval`) }} <span class="text-[var(--ritel-danger)]">*</span>
          </span>
          <input
            v-model.number="form.channel_monitor_default_interval_seconds" :aria-labelledby="`field-${fieldLabelScope}-129`"
            type="number" min="15" max="3600" class="input max-w-xs"
          />
          <span class="input-hint block">{{ t(`${monitor}.defaultIntervalHint`) }}</span>
        </label>
        <SwitchField v-model="form.channel_monitor_show_quota" :label="t(`${monitor}.showQuota`)" :hint="t(`${monitor}.showQuotaHint`)" />
      </template>
      <div v-if="form.channel_monitor_mode === 'v2'" class="segmented">
        <SwitchField
          v-model="form.channel_monitor_hide_throughput" class="segmented-row"
          :label="t(`${monitor}.hideThroughput`)" :hint="t(`${monitor}.hideThroughputHint`)"
        />
        <SwitchField
          v-model="form.channel_monitor_hide_user_ranking" class="segmented-row"
          :label="t(`${monitor}.hideUserRanking`)" :hint="t(`${monitor}.hideUserRankingHint`)"
        />
      </div>
    </template>
  </SettingsSection>

  <SettingsSection :title="copy('visibility')">
    <section aria-labelledby="settings-section-features-available-channels">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <AppHeading id="settings-section-features-available-channels" tabindex="-1" variant="subsection" as="h3">
          {{ t('admin.settings.features.availableChannels.title') }}
        </AppHeading>
        <RouterLink class="inline-flex min-h-11 items-center text-sm text-[var(--ritel-primary)] hover:underline" to="/admin/channels/pricing">
          {{ t('admin.settings.features.availableChannels.configureLink') }}
        </RouterLink>
      </div>
      <SwitchField
        v-model="form.available_channels_enabled" class="mt-2"
        :label="t('admin.settings.features.availableChannels.enabled')"
        :hint="t('admin.settings.features.availableChannels.description') + ' ' + t('admin.settings.features.availableChannels.enabledHint')"
      />
    </section>
    <section id="settings-section-features-public-transit" tabindex="-1" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <AppHeading variant="subsection" as="h3">
          {{ t(`${transit}.title`) }}
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.publicTransit" :user-id="authStore.user?.id" />
        </AppHeading>
        <RouterLink class="btn btn-secondary btn-sm" to="/admin/public-transit">{{ t(`${transit}.previewLink`) }}</RouterLink>
      </div>
      <div class="segmented">
        <SwitchField
          v-model="form.public_transit_enabled" class="segmented-row"
          :label="t(`${transit}.apiEnabled`)" :hint="t(`${transit}.apiEnabledHint`)"
        />
        <SwitchField
          v-model="form.public_transit_page_enabled" class="segmented-row" :disabled="!form.public_transit_enabled"
          :label="t(`${transit}.pageEnabled`)" :hint="t(`${transit}.pageEnabledHint`)"
        />
      </div>
    </section>
    <section data-testid="pelican-showcase-moved" class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex-[1_1_18rem]">
        <AppHeading id="settings-section-features-pelican-showcase" tabindex="-1" variant="subsection" as="h3">
          {{ t('admin.settings.features.pelicanShowcase.title') }}
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.pelicanSelfTests" :user-id="authStore.user?.id" />
        </AppHeading>
        <p class="input-hint">{{ t('admin.settings.features.pelicanShowcase.movedHint') }}</p>
      </div>
      <RouterLink class="btn btn-secondary btn-sm" to="/admin/pelican-tests">
        {{ t('admin.settings.features.pelicanShowcase.movedLink') }}
      </RouterLink>
    </section>
  </SettingsSection>

  <SettingsSection anchor="settings-section-features-model-plaza" :title="t(`${plaza}.title`)" :description="t(`${plaza}.description`)">
    <template #badge>
      <template v-if="!form.model_plaza_enabled">
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.modelPlazaMode" :user-id="authStore.user?.id" />
        <NewFeatureBadge v-if="form.model_plaza_mode === 'v2'" :notice-id="NEW_FEATURE_NOTICES.modelPlazaPerformance" :user-id="authStore.user?.id" />
      </template>
    </template>
    <SwitchField id="model-plaza-enabled" v-model="form.model_plaza_enabled" :label="t(`${plaza}.enabled`)" :hint="t(`${plaza}.enabledHint`)" />
    <template v-if="form.model_plaza_enabled">
      <fieldset aria-describedby="model-plaza-mode-hint">
        <legend class="input-label">
          {{ t(`${plaza}.mode`) }}
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.modelPlazaMode" :user-id="authStore.user?.id" />
        </legend>
        <SegmentedControl
          test-id-prefix="settings-model-plaza-mode" :label="t(`${plaza}.mode`)"
          :model-value="form.model_plaza_mode || 'v1'"
          :options="modelPlazaModes.map(value => ({ value, label: t(`${plaza}.mode${value.toUpperCase()}`) }))"
          @update:model-value="form.model_plaza_mode = $event"
        />
        <p id="model-plaza-mode-hint" class="input-hint">{{ t(`${plaza}.mode${(form.model_plaza_mode || 'v1').toUpperCase()}Hint`) }}</p>
      </fieldset>
      <div class="segmented">
        <SwitchField
          v-model="form.model_plaza_require_auth" class="segmented-row"
          :label="t(`${plaza}.requireAuth`)" :hint="t(`${plaza}.requireAuthHint`)"
        />
        <div v-if="form.model_plaza_mode === 'v2'" id="model-plaza-performance">
          <SwitchField
            id="model-plaza-performance-enabled" v-model="form.model_plaza_performance_enabled" class="segmented-row"
            :label="t(`${plaza}.performance`)" :hint="t(`${plaza}.performanceHint`)" hint-id="model-plaza-performance-hint"
          >
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.modelPlazaPerformance" :user-id="authStore.user?.id" />
          </SwitchField>
        </div>
      </div>
      <ModelPlazaCurrencySettings v-model="form.model_plaza_currency" :mode="form.model_plaza_mode" />
      <div>
        <div class="mb-2 flex flex-wrap items-center gap-2">
          <label for="plaza-exchange-rate" class="font-medium">{{ t(`${plaza}.displayExchangeRate`) }}</label>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.modelPlazaCurrency" :user-id="authStore.user?.id" />
        </div>
        <input
          id="plaza-exchange-rate" v-model.number="form.model_plaza_usd_to_cny_rate" type="number"
          min="0.000001" step="any" required aria-describedby="plaza-exchange-rate-help" class="input max-w-xs"
        />
        <p id="plaza-exchange-rate-help" class="input-hint">{{ t(`${plaza}.displayExchangeRateHint`) }}</p>
      </div>
      <label class="block">
        <span class="input-label">{{ t(`${plaza}.priceDescription`) }}</span>
        <textarea v-model="form.model_plaza_description" rows="6" class="input font-mono text-sm" />
        <span class="input-hint block">{{ t(`${plaza}.priceDescriptionHint`) }}</span>
      </label>
    </template>
  </SettingsSection>
</template>
