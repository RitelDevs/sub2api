<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Toggle from '@/components/common/Toggle.vue'
import AccountRpmSettings from '@/components/account/AccountRpmSettings.vue'
import QuotaLimitCard from '@/components/account/QuotaLimitCard.vue'
import type { Account } from '@/types'
import { supportsAccountQuota } from '@/utils/accountQuota'
import { usesAnthropicQuota } from './accountQuotaSettings'
import type { useAccountQuotaForm } from './useAccountQuotaForm'

const props = defineProps<{
  account: Pick<Account, 'platform' | 'type'>
  fields: ReturnType<typeof useAccountQuotaForm>['fields']
}>()
const { limits, anthropic, profiles, notify, notifyEnabled } = props.fields
const isAnthropicOAuth = computed(() => usesAnthropicQuota(props.account))
const showQuotaHint = computed(() => isAnthropicOAuth.value || (
  props.account.platform === 'anthropic' && (props.account.type === 'apikey' || props.account.type === 'bedrock')
))
const { t } = useI18n()
const fieldLabelScope = useId()

const umqModeOptions = computed(() => [
  { value: '', label: t('admin.accounts.quotaControl.rpmLimit.umqModeOff') },
  { value: 'throttle', label: t('admin.accounts.quotaControl.rpmLimit.umqModeThrottle') },
  { value: 'serialize', label: t('admin.accounts.quotaControl.rpmLimit.umqModeSerialize') },
])
</script>

<template>
  <div v-if="supportsAccountQuota(account.type) || isAnthropicOAuth" class="space-y-4">
    <div class="mb-3">
      <AppHeading as="h3" variant="subsection" class="mb-0">{{ t('admin.accounts.quotaControl.title') }}</AppHeading>
      <p class="mt-1 text-xs text-ink-muted">{{ t(showQuotaHint ? 'admin.accounts.quotaControl.hint' : 'admin.accounts.quotaLimitHint') }}</p>
    </div>
    <QuotaLimitCard
      v-if="!isAnthropicOAuth"
      v-model:total-limit="limits.totalLimit"
      v-model:daily-limit="limits.dailyLimit"
      v-model:weekly-limit="limits.weeklyLimit"
      v-model:daily-reset-mode="limits.dailyResetMode"
      v-model:daily-reset-hour="limits.dailyResetHour"
      v-model:weekly-reset-mode="limits.weeklyResetMode"
      v-model:weekly-reset-day="limits.weeklyResetDay"
      v-model:weekly-reset-hour="limits.weeklyResetHour"
      v-model:reset-timezone="limits.resetTimezone"
      :quota-notify-global-enabled="notifyEnabled"
      v-model:quota-notify-daily-enabled="notify.daily.enabled"
      v-model:quota-notify-daily-threshold="notify.daily.threshold"
      v-model:quota-notify-daily-threshold-type="notify.daily.thresholdType"
      v-model:quota-notify-weekly-enabled="notify.weekly.enabled"
      v-model:quota-notify-weekly-threshold="notify.weekly.threshold"
      v-model:quota-notify-weekly-threshold-type="notify.weekly.thresholdType"
      v-model:quota-notify-total-enabled="notify.total.enabled"
      v-model:quota-notify-total-threshold="notify.total.threshold"
      v-model:quota-notify-total-threshold-type="notify.total.thresholdType"
    />
    <template v-else>
      <div>
        <div class="mb-3 flex items-center justify-between gap-4">
          <div>
            <label class="input-label mb-0">{{ t('admin.accounts.quotaControl.windowCost.label') }}</label>
            <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.windowCost.hint') }}</p>
          </div>
          <Toggle v-model="anthropic.windowCostEnabled" :aria-label="t('admin.accounts.quotaControl.windowCost.label')" />
        </div>
        <div v-if="anthropic.windowCostEnabled" class="grid gap-4 sm:grid-cols-2">
          <div>
            <label :id="`field-${fieldLabelScope}-window-cost-limit`" class="input-label">{{ t('admin.accounts.quotaControl.windowCost.limit') }}</label>
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted">$</span>
              <input :aria-labelledby="`field-${fieldLabelScope}-window-cost-limit`" v-model.number="anthropic.windowCostLimit" type="number" min="0" step="1" class="input pl-7" :placeholder="t('admin.accounts.quotaControl.windowCost.limitPlaceholder')" />
            </div>
            <p class="input-hint">{{ t('admin.accounts.quotaControl.windowCost.limitHint') }}</p>
          </div>
          <div>
            <label :id="`field-${fieldLabelScope}-window-cost-reserve`" class="input-label">{{ t('admin.accounts.quotaControl.windowCost.stickyReserve') }}</label>
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted">$</span>
              <input :aria-labelledby="`field-${fieldLabelScope}-window-cost-reserve`" v-model.number="anthropic.windowCostStickyReserve" type="number" min="0" step="1" class="input pl-7" :placeholder="t('admin.accounts.quotaControl.windowCost.stickyReservePlaceholder')" />
            </div>
            <p class="input-hint">{{ t('admin.accounts.quotaControl.windowCost.stickyReserveHint') }}</p>
          </div>
        </div>
      </div>

      <div>
        <div class="mb-3 flex items-center justify-between gap-4">
          <div>
            <label class="input-label mb-0">{{ t('admin.accounts.quotaControl.sessionLimit.label') }}</label>
            <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.sessionLimit.hint') }}</p>
          </div>
          <Toggle v-model="anthropic.sessionLimitEnabled" :aria-label="t('admin.accounts.quotaControl.sessionLimit.label')" />
        </div>
        <div v-if="anthropic.sessionLimitEnabled" class="grid gap-4 sm:grid-cols-2">
          <div>
            <label :id="`field-${fieldLabelScope}-max-sessions`" class="input-label">{{ t('admin.accounts.quotaControl.sessionLimit.maxSessions') }}</label>
            <input :aria-labelledby="`field-${fieldLabelScope}-max-sessions`" v-model.number="anthropic.maxSessions" type="number" min="1" step="1" class="input" :placeholder="t('admin.accounts.quotaControl.sessionLimit.maxSessionsPlaceholder')" />
            <p class="input-hint">{{ t('admin.accounts.quotaControl.sessionLimit.maxSessionsHint') }}</p>
          </div>
          <div>
            <label :id="`field-${fieldLabelScope}-session-idle-timeout`" class="input-label">{{ t('admin.accounts.quotaControl.sessionLimit.idleTimeout') }}</label>
            <div class="relative">
              <input :aria-labelledby="`field-${fieldLabelScope}-session-idle-timeout`" v-model.number="anthropic.sessionIdleTimeout" type="number" min="1" step="1" class="input pr-12" :placeholder="t('admin.accounts.quotaControl.sessionLimit.idleTimeoutPlaceholder')" />
              <span class="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted">{{ t('common.minutes') }}</span>
            </div>
            <p class="input-hint">{{ t('admin.accounts.quotaControl.sessionLimit.idleTimeoutHint') }}</p>
          </div>
        </div>
      </div>

      <AccountRpmSettings
        v-model:enabled="anthropic.rpmLimitEnabled"
        v-model:base-rpm="anthropic.baseRpm"
        v-model:strategy="anthropic.rpmStrategy"
        v-model:sticky-buffer="anthropic.rpmStickyBuffer"
      />

      <div>
        <label class="input-label">{{ t('admin.accounts.quotaControl.rpmLimit.userMsgQueue') }}</label>
        <p class="mt-1 mb-2 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.rpmLimit.userMsgQueueHint') }}</p>
        <SegmentedControl v-model="anthropic.userMsgQueueMode" :options="umqModeOptions" :label="t('admin.accounts.quotaControl.rpmLimit.userMsgQueue')" />
      </div>

      <div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <label class="input-label mb-0">{{ t('admin.accounts.quotaControl.tlsFingerprint.label') }}</label>
            <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.tlsFingerprint.hint') }}</p>
          </div>
          <Toggle v-model="anthropic.tlsFingerprintEnabled" :aria-label="t('admin.accounts.quotaControl.tlsFingerprint.label')" />
        </div>
        <div v-if="anthropic.tlsFingerprintEnabled" class="mt-3">
          <label class="block min-w-0">
            <span class="mb-1 block text-xs text-ink-muted">{{ t('consoleFields.fingerprintProfile') }}</span>
            <select v-model="anthropic.tlsFingerprintProfileId" class="input">
              <option :value="null">{{ t('admin.accounts.quotaControl.tlsFingerprint.defaultProfile') }}</option>
              <option v-if="profiles.length > 0" :value="-1">{{ t('admin.accounts.quotaControl.tlsFingerprint.randomProfile') }}</option>
              <option v-for="profile in profiles" :key="profile.id" :value="profile.id">{{ profile.name }}</option>
            </select>
          </label>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <label class="input-label mb-0">{{ t('admin.accounts.quotaControl.sessionIdMasking.label') }}</label>
            <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.sessionIdMasking.hint') }}</p>
          </div>
          <Toggle v-model="anthropic.sessionIdMaskingEnabled" :aria-label="t('admin.accounts.quotaControl.sessionIdMasking.label')" />
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <label class="input-label mb-0">{{ t('admin.accounts.quotaControl.cacheTTLOverride.label') }}</label>
            <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.cacheTTLOverride.hint') }}</p>
          </div>
          <Toggle v-model="anthropic.cacheTTLOverrideEnabled" :aria-label="t('admin.accounts.quotaControl.cacheTTLOverride.label')" />
        </div>
        <div v-if="anthropic.cacheTTLOverrideEnabled" class="mt-3">
          <label :id="`field-${fieldLabelScope}-cache-ttl-target`" class="input-label text-xs">{{ t('admin.accounts.quotaControl.cacheTTLOverride.target') }}</label>
          <select :aria-labelledby="`field-${fieldLabelScope}-cache-ttl-target`" v-model="anthropic.cacheTTLOverrideTarget" class="input mt-1 block bg-surface-2 text-sm">
            <option value="5m">5m</option>
            <option value="1h">1h</option>
          </select>
          <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.cacheTTLOverride.targetHint') }}</p>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <label class="input-label mb-0">{{ t('admin.accounts.quotaControl.customBaseUrl.label') }}</label>
            <p class="mt-1 text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.customBaseUrl.hint') }}</p>
          </div>
          <Toggle v-model="anthropic.customBaseUrlEnabled" :aria-label="t('admin.accounts.quotaControl.customBaseUrl.label')" />
        </div>
        <div v-if="anthropic.customBaseUrlEnabled" class="mt-3">
          <label class="block min-w-0">
            <span class="mb-1 block text-xs text-ink-muted">{{ t('admin.accounts.quotaControl.customBaseUrl.urlHint') }}</span>
            <input v-model="anthropic.customBaseUrl" type="url" class="input" :placeholder="t('admin.accounts.quotaControl.customBaseUrl.urlHint')" />
          </label>
        </div>
      </div>
    </template>
  </div>
</template>
