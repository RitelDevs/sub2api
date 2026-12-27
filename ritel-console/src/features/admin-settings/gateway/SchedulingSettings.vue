<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import type { SettingsForm } from '../settingsForm'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import { useI18n } from 'vue-i18n'
import { schedulerWeights } from './schedulerWeights'
import { SCHEDULING_THRESHOLD_PLATFORMS as schedulingThresholdPlatforms } from '@/api/admin/settings'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const authStore = useAuthStore()
const { t } = useI18n()

</script>

<template>
  <!-- Gateway Scheduling Settings -->
  <div class="open-settings-section">
    <div
      class="px-6 py-4"
    >
      <AppHeading variant="section" as="h2" id="settings-section-scheduling" tabindex="-1" class="text-ink">
        {{ t("admin.settings.scheduling.title") }}
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">
        {{ t("admin.settings.scheduling.description") }}
      </p>
    </div>
    <div class="settings-section-fields">
    <div class="space-y-5 p-6">
      <div class="flex items-center justify-between">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.scheduling.allowUngroupedKey") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{ t("admin.settings.scheduling.allowUngroupedKeyHint") }}
          </p>
        </div>
        <Toggle :aria-label="t('admin.settings.scheduling.allowUngroupedKey')" v-model="form.allow_ungrouped_key_scheduling" />
      </div>

      <div class="pt-4">
        <div class="mb-3">
          <label class="font-medium text-ink">
            {{
              t(
                "admin.settings.scheduling.accountSchedulingThresholdsTitle",
              )
            }}
          </label>
          <p class="mt-1 text-sm text-ink-muted">
            {{
              t(
                "admin.settings.scheduling.accountSchedulingThresholdsDescription",
              )
            }}
          </p>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t(
                "admin.settings.scheduling.accountSchedulingThresholdsGlobalHint",
              )
            }}
          </p>
          <p class="mt-0.5 text-xs text-amber-600 dark:text-amber-400">
            {{
              t(
                "admin.settings.scheduling.accountSchedulingThresholdsDisabledHint",
              )
            }}
          </p>
        </div>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div
            v-for="platform in schedulingThresholdPlatforms"
            :key="platform"
            class="open-section"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <label
                  class="font-mono text-sm font-medium text-ink"
                >
                  {{ platform }}
                </label>
                <NewFeatureBadge
                  v-if="platform === 'mistral'"
                  :notice-id="NEW_FEATURE_NOTICES.mistralBudgetUsage"
                  :user-id="authStore.user?.id"
                  class="ml-2"
                />
                <p class="mt-0.5 text-xs text-ink-muted">
                  {{
                    t(
                      "admin.settings.scheduling.accountSchedulingThresholdsRangeHint",
                    )
                  }}
                </p>
              </div>
              <span
                class="rounded bg-surface-2 px-2 py-0.5 text-2xs font-medium text-ink-muted"
              >
                %
              </span>
            </div>
            <label class="block min-w-0"><span class="mb-1 block text-2xs text-ink-muted">{{ t('consoleFields.schedulingThreshold') }}</span><input
              v-model.number="form.account_scheduling_thresholds[platform]"
              type="number"
              min="1"
              max="100"
              step="1"
              class="input mt-3"
              :data-testid="`account-scheduling-threshold-${platform}`"
              placeholder="100"
            /></label>
          </div>
        </div>
      </div>

      <div
        v-if="!form.openai_advanced_scheduler_enabled"
        class="flex items-center justify-between pt-5"
      >
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.openaiExperimentalScheduler.lowRatePriorityTitle") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t("admin.settings.openaiExperimentalScheduler.lowRatePriorityDescription")
            }}
          </p>
        </div>
        <Toggle :aria-label="t('admin.settings.openaiExperimentalScheduler.lowRatePriorityTitle')"
          v-model="form.openai_low_upstream_rate_priority_enabled"
          data-testid="openai-low-rate-priority-toggle"
        />
      </div>

      <div
        v-if="!form.openai_advanced_scheduler_enabled && form.openai_low_upstream_rate_priority_enabled"
        class="flex flex-col items-stretch gap-3 pt-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
      >
        <div class="min-w-0">
          <label
            class="text-sm font-medium text-ink"
            for="openai-oauth-scheduling-rate-multiplier"
          >
            {{ t("admin.settings.openaiExperimentalScheduler.oauthRateTitle") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{ t("admin.settings.openaiExperimentalScheduler.oauthRatePriorityDescription") }}
          </p>
        </div>
        <div class="relative w-full shrink-0 sm:w-32">
          <input
            id="openai-oauth-scheduling-rate-multiplier"
            v-model.number="form.openai_oauth_scheduling_rate_multiplier"
            class="input pr-8"
            data-testid="openai-oauth-scheduling-rate-multiplier"
            min="0"
            step="0.01"
            type="number"
          />
          <span
            class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted"
          >x</span>
        </div>
      </div>

      <div class="flex items-center justify-between pt-5">
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.openaiExperimentalScheduler.title") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t("admin.settings.openaiExperimentalScheduler.description")
            }}
          </p>
        </div>
        <Toggle :aria-label="t('admin.settings.openaiExperimentalScheduler.title')"
          v-model="form.openai_advanced_scheduler_enabled"
          data-testid="openai-advanced-scheduler-toggle"
        />
      </div>

      <div
        v-if="form.openai_advanced_scheduler_enabled"
        class="flex items-center justify-between pt-5"
      >
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.openaiExperimentalScheduler.stickyWeightedTitle") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t("admin.settings.openaiExperimentalScheduler.stickyWeightedDescription")
            }}
          </p>
        </div>
        <Toggle :aria-label="t('admin.settings.openaiExperimentalScheduler.stickyWeightedTitle')" v-model="form.openai_advanced_scheduler_sticky_weighted_enabled" />
      </div>

      <div
        v-if="form.openai_advanced_scheduler_enabled"
        class="flex items-center justify-between pt-5"
      >
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.openaiExperimentalScheduler.subscriptionPriorityTitle") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t("admin.settings.openaiExperimentalScheduler.subscriptionPriorityDescription")
            }}
          </p>
        </div>
        <Toggle :aria-label="t('admin.settings.openaiExperimentalScheduler.subscriptionPriorityTitle')" v-model="form.openai_advanced_scheduler_subscription_priority_enabled" />
      </div>

      <div
        v-if="form.openai_advanced_scheduler_enabled"
        class="flex flex-col items-stretch gap-3 pt-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
      >
        <div class="min-w-0">
          <label
            class="text-sm font-medium text-ink"
            for="openai-oauth-scheduling-rate-multiplier"
          >
            {{ t("admin.settings.openaiExperimentalScheduler.oauthRateTitle") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{ t("admin.settings.openaiExperimentalScheduler.oauthRateWeightedDescription") }}
          </p>
        </div>
        <div class="relative w-full shrink-0 sm:w-32">
          <input
            id="openai-oauth-scheduling-rate-multiplier"
            v-model.number="form.openai_oauth_scheduling_rate_multiplier"
            class="input pr-8"
            data-testid="openai-oauth-scheduling-rate-multiplier"
            min="0"
            step="0.01"
            type="number"
          />
          <span
            class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted"
          >x</span>
        </div>
      </div>

      <div
        v-if="form.openai_advanced_scheduler_enabled"
        class="pt-5"
      >
        <div>
          <label
            class="text-sm font-medium text-ink"
          >
            {{ t("admin.settings.openaiExperimentalScheduler.weightsTitle") }}
          </label>
          <p class="mt-0.5 text-xs text-ink-muted">
            {{
              t("admin.settings.openaiExperimentalScheduler.weightsDescription")
            }}
          </p>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          <label
            v-for="field in schedulerWeights"
            :key="field.key"
            class="block"
          >
            <span class="text-xs font-medium text-ink-muted">
              {{ t(field.label) }}
            </span>
            <input
              v-model="form[field.key]"
              class="input mt-1"
              inputmode="decimal"
              :placeholder="t('admin.settings.openaiExperimentalScheduler.defaultPlaceholder', { value: form[field.effective]?.trim() || field.fallback })"
              type="text"
            />
          </label>
        </div>
      </div>
    </div>

    </div>
  </div>
</template>
