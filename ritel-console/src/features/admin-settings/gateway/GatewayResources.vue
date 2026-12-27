<script setup lang="ts">
import SettingsGroup from '../SettingsGroup.vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import OpenAIWebSocketIngressSettings from '@/components/settings/OpenAIWebSocketIngressSettings.vue'
import AccountPerformanceSettings from '@/components/settings/AccountPerformanceSettings.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import RequestPolicies from './resources/RequestPolicies.vue'
import ResourceNumber from './resources/ResourceNumber.vue'
import ResourceSection from './resources/ResourceSection.vue'
import UsageSchedule from './resources/UsageSchedule.vue'
import { failoverInputs } from './resources/requestFailover'
import { useGatewayResources } from './resources/useGatewayResources'

const { t } = useI18n()
const authStore = useAuthStore()
const { sources, imageGroups, performanceSettings, pendingFailover, validation, dirty, save, discard } = useGatewayResources()
const { requestFailover, overload, rateLimit429, streamTimeout, headerTimeout, ingress } = sources

defineExpose({ dirty, save, discard, validation })
</script>

<template>
  <SettingsGroup task="limits" :failed="requestFailover.failed || overload.failed || rateLimit429.failed || streamTimeout.failed || headerTimeout.failed || ingress.failed">
    <ResourceSection v-if="!requestFailover.unavailable" id="settings-section-request-failover" :source="requestFailover"
      :locked="requestFailover.saving || !!pendingFailover" toggle-test-id="request-failover-enabled" retry-test-id="request-failover-retry" load-error="admin.settings.requestFailover.loadFailed">
      <template #badge>
        <NewFeatureBadge v-if="requestFailover.ready" :notice-id="NEW_FEATURE_NOTICES.requestFailover" :user-id="authStore.user?.id" />
      </template>
      <template #actions>
        <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ResourceNumber v-for="field in failoverInputs" :id="`request-failover-${field.id}`" :key="field.key"
            v-model="requestFailover.form[field.key]" :label="`${requestFailover.prefix}.${field.id}`" :min="field.min" :max="field.max" />
        </div>
        <p v-if="validation" class="input-error-text" role="alert">{{ validation }}</p>
      </template>
      <template #recovery>
        <div v-if="pendingFailover && !requestFailover.saving" role="alert" class="flex flex-wrap items-center gap-3">
          {{ t('admin.settings.requestFailover.unverified') }}
          <button type="button" class="btn btn-secondary" data-testid="request-failover-check" @click="requestFailover.saveOnly()">
            {{ t('admin.settings.requestFailover.recheck') }}
          </button>
        </div>
      </template>
    </ResourceSection>

    <ResourceSection id="settings-section-overload-cooldown" :source="overload">
      <ResourceNumber
        id="overload-cooldown-minutes"
        v-model="overload.form.cooldown_minutes"
        label="admin.settings.overloadCooldown.cooldownMinutes"
        :max="120"
      />
    </ResourceSection>

    <ResourceSection id="settings-section-rate-limit429cooldown" :source="rateLimit429">
      <ResourceNumber
        id="rate-limit429-cooldown-seconds"
        v-model="rateLimit429.form.cooldown_seconds"
        label="admin.settings.rateLimit429Cooldown.cooldownSeconds"
        :max="7200"
      />
    </ResourceSection>

    <ResourceSection id="settings-section-stream-timeout" :source="streamTimeout">
      <div>
        <label for="stream-timeout-action" class="input-label">{{ t('admin.settings.streamTimeout.action') }}</label>
        <select id="stream-timeout-action" v-model="streamTimeout.form.action" class="input w-64 max-w-full">
          <option value="temp_unsched">{{ t('admin.settings.streamTimeout.actionTempUnsched') }}</option>
          <option value="error">{{ t('admin.settings.streamTimeout.actionError') }}</option>
          <option value="none">{{ t('admin.settings.streamTimeout.actionNone') }}</option>
        </select>
        <p class="input-hint">{{ t('admin.settings.streamTimeout.actionHint') }}</p>
      </div>
      <ResourceNumber
        v-if="streamTimeout.form.action === 'temp_unsched'"
        id="stream-timeout-temp-unsched-minutes"
        v-model="streamTimeout.form.temp_unsched_minutes"
        label="admin.settings.streamTimeout.tempUnschedMinutes"
        :max="60"
      />
      <ResourceNumber
        id="stream-timeout-threshold-count"
        v-model="streamTimeout.form.threshold_count"
        label="admin.settings.streamTimeout.thresholdCount"
        :max="10"
      />
      <ResourceNumber
        id="stream-timeout-threshold-window-minutes"
        v-model="streamTimeout.form.threshold_window_minutes"
        label="admin.settings.streamTimeout.thresholdWindowMinutes"
        :max="60"
      />
    </ResourceSection>

    <ResourceSection
      id="settings-section-openai-websocket-ingress" :source="ingress" retry-test-id="openai-ws-ingress-retry"
      load-error="admin.settings.openaiWebSocketIngress.loadFailed"
    >
      <template #badge>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.openaiWebSocketIngress" :user-id="authStore.user?.id" />
      </template>
      <OpenAIWebSocketIngressSettings
        v-model="ingress.form.mode" :dirty="ingress.dirty" :saving="ingress.saving"
        :feedback="ingress.feedback" @save="ingress.saveOnly()"
      />
    </ResourceSection>

    <ResourceSection
      id="settings-section-openai-response-header-timeout"
      :source="headerTimeout"
      toggle-test-id="openai-header-timeout-enabled"
      load-error="admin.settings.openaiResponseHeaderTimeout.loadFailed"
      card
    >
      <ResourceNumber
        id="openai-header-timeout-seconds"
        v-model="headerTimeout.form.seconds"
        test-id="openai-header-timeout-seconds"
        label="admin.settings.openaiResponseHeaderTimeout.seconds"
        :max="600"
      />
      <div>
        <AppHeading as="h3" variant="subsection" class="flex flex-wrap items-center gap-2 text-ink">
          {{ t('admin.settings.openaiResponseHeaderTimeout.imageTitle') }}
          <NewFeatureBadge
            :notice-id="NEW_FEATURE_NOTICES.openaiImageHeaderTimeoutGroups"
            :user-id="authStore.user?.id"
          />
        </AppHeading>
        <p class="input-hint">{{ t('admin.settings.openaiResponseHeaderTimeout.imageHint') }}</p>
      </div>
      <GroupSelector
        v-model="headerTimeout.form.image_group_ids"
        data-testid="openai-image-header-timeout-groups"
        :groups="imageGroups"
        :label="t('admin.settings.openaiResponseHeaderTimeout.imageGroups')"
        platform="openai"
      />
      <ResourceNumber
        id="openai-image-header-timeout-seconds"
        v-model="headerTimeout.form.image_seconds"
        test-id="openai-image-header-timeout-seconds"
        label="admin.settings.openaiResponseHeaderTimeout.imageSeconds"
        :max="600"
      />
      <template #actions>
        <div class="flex justify-end pt-4">
          <button
            data-testid="openai-header-timeout-save"
            type="button"
            :disabled="headerTimeout.saving"
            class="btn btn-tonal btn-sm"
            @click="headerTimeout.saveOnly()"
          >
            <LoadingSpinner v-if="headerTimeout.saving" size="sm" />
            {{ t(headerTimeout.saving ? 'common.saving' : 'common.save') }}
          </button>
        </div>
      </template>
    </ResourceSection>
  </SettingsGroup>
  <SettingsGroup task="policy" :failed="sources.rectifier.failed || sources.betaPolicy.failed">
    <RequestPolicies :rectifier="sources.rectifier" :beta-policy="sources.betaPolicy" />

    <slot />
  </SettingsGroup>
  <SettingsGroup task="probes" :failed="sources.upstreamBillingProbe.failed || sources.ollamaCloudUsage.failed || sources.opencodeGoUsage.failed">
    <div class="card">
      <div class="px-6 py-4">
        <AppHeading as="h2" variant="section" id="settings-section-account-performance" tabindex="-1" class="text-ink">
          {{ t('accountPerformance.settings.title') }}
        </AppHeading>
        <p class="mt-1 text-sm text-ink-muted">{{ t('accountPerformance.settings.description') }}</p>
      </div>
      <AccountPerformanceSettings ref="performanceSettings" />
    </div>

    <UsageSchedule
      id="settings-section-upstream-billing-probe"
      :source="sources.upstreamBillingProbe"
      :min-interval="5"
    />
    <UsageSchedule
      id="settings-section-ollama-cloud-usage"
      :source="sources.ollamaCloudUsage"
      :min-interval="15"
    />
    <UsageSchedule
      id="settings-section-opencode-go-usage"
      :source="sources.opencodeGoUsage"
      :min-interval="5"
    />
  </SettingsGroup>
</template>
