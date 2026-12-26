<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import Select from '@/components/common/Select.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import SettingsUserSelector from '../SettingsUserSelector.vue'
import { useI18n } from 'vue-i18n'
import { computed, useId } from 'vue'
import type { OpenAIFastPolicyRule } from '@/api/admin/settings'

const props = defineProps<{ available: boolean; policy: { rules: OpenAIFastPolicyRule[] } }>()
const fieldLabelScope = useId()
const { t } = useI18n()
const openaiFastPolicyForm = props.policy

const openaiFastPolicyTierOptions = computed(() => [
  { value: "all", label: t("admin.settings.openaiFastPolicy.tierAll") },
  {
    value: "priority",
    label: t("admin.settings.openaiFastPolicy.tierPriority"),
  },
  {
    value: "ultrafast",
    label: t("admin.settings.openaiFastPolicy.tierUltrafast"),
  },
  { value: "flex", label: t("admin.settings.openaiFastPolicy.tierFlex") },
  { value: "missing", label: t("admin.settings.openaiFastPolicy.tierMissing") },
]);

const openaiFastPolicyActionOptions = computed(() => [
  { value: "pass", label: t("admin.settings.openaiFastPolicy.actionPass") },
  { value: "filter", label: t("admin.settings.openaiFastPolicy.actionFilter") },
  {
    value: "force_priority",
    label: t("admin.settings.openaiFastPolicy.actionForcePriority"),
  },
  { value: "block", label: t("admin.settings.openaiFastPolicy.actionBlock") },
]);

function openaiFastPolicyActionSummary(
  action: OpenAIFastPolicyRule["action"],
) {
  return t(`admin.settings.openaiFastPolicy.summaryAction.${action}`);
}

function hasOpenAIFastPolicyTargetModels(rule: OpenAIFastPolicyRule) {
  return Boolean(rule.model_whitelist?.some((pattern) => pattern.trim() !== ""));
}

const openaiFastPolicyScopeOptions = computed(() => [
  { value: "all", label: t("admin.settings.openaiFastPolicy.scopeAll") },
  { value: "oauth", label: t("admin.settings.openaiFastPolicy.scopeOAuth") },
  { value: "apikey", label: t("admin.settings.openaiFastPolicy.scopeAPIKey") },
  {
    value: "bedrock",
    label: t("admin.settings.openaiFastPolicy.scopeBedrock"),
  },
]);

function addOpenAIFastPolicyRule() {
  openaiFastPolicyForm.rules.push({
    service_tier: "priority",
    action: "filter",
    scope: "all",
    user_ids: [],
    error_message: "",
    model_whitelist: [],
    fallback_action: "pass",
    fallback_error_message: "",
  });
}

function removeOpenAIFastPolicyRule(index: number) {
  openaiFastPolicyForm.rules.splice(index, 1);
}

function addOpenAIFastPolicyModelPattern(rule: OpenAIFastPolicyRule) {
  if (!rule.model_whitelist) rule.model_whitelist = [];
  rule.model_whitelist.push("");
}

function removeOpenAIFastPolicyModelPattern(
  rule: OpenAIFastPolicyRule,
  idx: number,
) {
  rule.model_whitelist?.splice(idx, 1);
}

</script>

<template>
  <!-- OpenAI Fast/Flex Policy Settings -->
  <div class="open-settings-section">
    <div
      class="px-6 py-4"
    >
      <AppHeading variant="section" as="h2" id="settings-section-openai-fast-policy" tabindex="-1" class="text-ink">
        {{ t("admin.settings.openaiFastPolicy.title") }}
      </AppHeading>
      <p class="mt-1 text-sm text-ink-muted">
        {{ t("admin.settings.openaiFastPolicy.description") }}
      </p>
    </div>
    <div class="settings-section-fields">
    <p v-if="!available" class="text-sm text-ink-muted" role="status">{{ t('admin.settings.fastPolicyUnavailable') }}</p>
    <div v-else class="space-y-5 p-6">
      <div
        v-if="openaiFastPolicyForm.rules.length === 0"
        class="open-section border-dashed text-center text-sm text-ink-muted"
      >
        {{ t("admin.settings.openaiFastPolicy.empty") }}
      </div>
      <div
        v-for="(rule, ruleIndex) in openaiFastPolicyForm.rules"
        :key="ruleIndex"
        class="open-section"
      >
        <div class="mb-3 flex items-center justify-between">
          <span
            class="text-sm font-medium text-ink"
          >
            {{
              t("admin.settings.openaiFastPolicy.ruleHeader", {
                index: ruleIndex + 1,
              })
            }}
          </span>
          <button
            type="button"
            @click="removeOpenAIFastPolicyRule(ruleIndex)"
            class="btn btn-ghost btn-icon btn-sm text-[var(--ritel-danger)]"
            :title="t('admin.settings.openaiFastPolicy.removeRule')"
          >
            <Icon name="x" size="sm" />
          </button>
        </div>

        <div
          class="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted"
          :data-testid="`openai-fast-policy-summary-${ruleIndex}`"
        >
          <span class="font-medium text-ink">
            {{
              t(
                hasOpenAIFastPolicyTargetModels(rule)
                  ? "admin.settings.openaiFastPolicy.summaryTargetModels"
                  : "admin.settings.openaiFastPolicy.summaryAllModels",
              )
            }}
          </span>
          <span aria-hidden="true">→</span>
          <span
            class="inline-flex items-center rounded bg-primary-50 px-2 py-0.5 font-medium text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"
          >
            {{ openaiFastPolicyActionSummary(rule.action) }}
          </span>
          <template v-if="hasOpenAIFastPolicyTargetModels(rule)">
            <span aria-hidden="true">·</span>
            <span class="font-medium text-ink">
              {{
                t(
                  "admin.settings.openaiFastPolicy.summaryOtherModels",
                )
              }}
            </span>
            <span aria-hidden="true">→</span>
            <span
              class="inline-flex items-center rounded bg-surface-2 px-2 py-0.5 font-medium text-ink dark:bg-dark-600"
            >
              {{
                openaiFastPolicyActionSummary(
                  rule.fallback_action || "pass",
                )
              }}
            </span>
          </template>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label :id="'field-' + fieldLabelScope + '-12' + '-' + ruleIndex"
              class="mb-1 block text-xs font-medium text-ink-muted"
            >
              {{ t("admin.settings.openaiFastPolicy.serviceTier") }}
            </label>
            <Select :aria-labelledby="'field-' + fieldLabelScope + '-12' + '-' + ruleIndex" :aria-label="t('admin.settings.openaiFastPolicy.serviceTier')"
              :modelValue="rule.service_tier"
              @update:modelValue="
                rule.service_tier = $event as
                  | 'all'
                  | 'priority'
                  | 'flex'
                  | 'missing'
              "
              :options="openaiFastPolicyTierOptions"
            />
          </div>
          <div>
            <label :id="'field-' + fieldLabelScope + '-13' + '-' + ruleIndex"
              class="mb-1 block text-xs font-medium text-ink-muted"
            >
              {{ t("admin.settings.openaiFastPolicy.action") }}
            </label>
            <Select :aria-labelledby="'field-' + fieldLabelScope + '-13' + '-' + ruleIndex" :aria-label="t('admin.settings.openaiFastPolicy.action')"
              :modelValue="rule.action"
              @update:modelValue="
                rule.action = $event as
                  | 'pass'
                  | 'filter'
                  | 'block'
                  | 'force_priority'
              "
              :options="openaiFastPolicyActionOptions"
            />
          </div>
          <div>
            <label :id="'field-' + fieldLabelScope + '-14' + '-' + ruleIndex"
              class="mb-1 block text-xs font-medium text-ink-muted"
            >
              {{ t("admin.settings.openaiFastPolicy.scope") }}
            </label>
            <Select :aria-labelledby="'field-' + fieldLabelScope + '-14' + '-' + ruleIndex" :aria-label="t('admin.settings.openaiFastPolicy.scope')"
              :modelValue="rule.scope"
              @update:modelValue="
                rule.scope = $event as
                  | 'all'
                  | 'oauth'
                  | 'apikey'
                  | 'bedrock'
              "
              :options="openaiFastPolicyScopeOptions"
            />
          </div>
        </div>
        <div class="mt-3">
          <label
            class="mb-1 block text-xs font-medium text-ink-muted"
          >
            {{ t("admin.settings.openaiFastPolicy.userIds") }}
          </label>
          <p class="mb-2 text-xs text-ink-muted">
            {{ t("admin.settings.openaiFastPolicy.userIdsHint") }}
          </p>
          <SettingsUserSelector
            :model-value="rule.user_ids || []"
            @update:model-value="rule.user_ids = $event"
          />
        </div>
        <div v-if="rule.action === 'block'" class="mt-3">
          <label :id="'field-' + fieldLabelScope + '-15' + '-' + ruleIndex"
            class="mb-1 block text-xs font-medium text-ink-muted"
          >
            {{ t("admin.settings.openaiFastPolicy.errorMessage") }}
          </label>
          <input :aria-labelledby="'field-' + fieldLabelScope + '-15' + '-' + ruleIndex"
            v-model="rule.error_message"
            type="text"
            class="input"
            :placeholder="
              t(
                'admin.settings.openaiFastPolicy.errorMessagePlaceholder',
              )
            "
          />
          <p class="mt-1 text-xs text-ink-muted">
            {{ t("admin.settings.openaiFastPolicy.errorMessageHint") }}
          </p>
        </div>
        <div
          class="mt-3"
          role="group"
          :aria-labelledby="`openai-fast-policy-models-label-${ruleIndex}`"
          :aria-describedby="`openai-fast-policy-models-hint-${ruleIndex}`"
        >
          <label
            :id="`openai-fast-policy-models-label-${ruleIndex}`"
            class="mb-1 block text-xs font-medium text-ink-muted"
          >
            {{ t("admin.settings.openaiFastPolicy.modelWhitelist") }}
          </label>
          <p
            :id="`openai-fast-policy-models-hint-${ruleIndex}`"
            class="mb-2 text-xs text-ink-muted"
          >
            {{
              t("admin.settings.openaiFastPolicy.modelWhitelistHint")
            }}
          </p>
          <div
            v-for="(_, patternIdx) in rule.model_whitelist || []"
            :key="patternIdx"
            class="mb-1.5 flex items-center gap-2"
          >
            <input :aria-labelledby="`openai-fast-policy-models-label-${ruleIndex}`"
              v-model="rule.model_whitelist![patternIdx]"
              type="text"
              class="input input-sm flex-1"
              :placeholder="
                t(
                  'admin.settings.openaiFastPolicy.modelPatternPlaceholder',
                )
              "
            />
            <button :aria-label="t('consoleFields.remove')"
              type="button"
              @click="
                removeOpenAIFastPolicyModelPattern(rule, patternIdx)
              "
              class="shrink-0 rounded p-1 text-red-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"
            >
              <Icon name="x" size="sm" />
            </button>
          </div>
          <button
            type="button"
            @click="addOpenAIFastPolicyModelPattern(rule)"
            class="mb-2 inline-flex items-center gap-1 text-xs text-primary-600 transition-colors hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300"
          >
            <Icon name="plus" size="sm" />
            {{ t("admin.settings.openaiFastPolicy.addModelPattern") }}
          </button>
        </div>

        <!-- Other Models Action (only when target models are non-empty) -->
        <div
          v-if="hasOpenAIFastPolicyTargetModels(rule)"
          class="mt-3"
        >
          <label :id="'field-' + fieldLabelScope + '-16' + '-' + ruleIndex"
            class="mb-1 block text-xs font-medium text-ink-muted"
          >
            {{ t("admin.settings.openaiFastPolicy.fallbackAction") }}
          </label>
          <Select :aria-labelledby="'field-' + fieldLabelScope + '-16' + '-' + ruleIndex" :aria-label="t('admin.settings.openaiFastPolicy.fallbackAction')"
            :modelValue="rule.fallback_action || 'pass'"
            @update:modelValue="
              rule.fallback_action = $event as
                | 'pass'
                | 'filter'
                | 'block'
                | 'force_priority'
            "
            :options="openaiFastPolicyActionOptions"
          />
          <p class="mt-1 text-xs text-ink-muted">
            {{
              t("admin.settings.openaiFastPolicy.fallbackActionHint")
            }}
          </p>
          <div v-if="rule.fallback_action === 'block'" class="mt-2">
            <input :aria-labelledby="'field-' + fieldLabelScope + '-16' + '-' + ruleIndex"
              v-model="rule.fallback_error_message"
              type="text"
              class="input"
              :placeholder="
                t(
                  'admin.settings.openaiFastPolicy.fallbackErrorMessagePlaceholder',
                )
              "
            />
          </div>
        </div>
      </div>
      <div>
        <button
          type="button"
          @click="addOpenAIFastPolicyRule"
          class="btn btn-secondary btn-sm inline-flex items-center gap-1"
        >
          <Icon name="plus" size="sm" />
          {{ t("admin.settings.openaiFastPolicy.addRule") }}
        </button>
        <p class="mt-2 text-xs text-ink-muted">
          {{ t("admin.settings.openaiFastPolicy.saveHint") }}
        </p>
      </div>
    </div>

    </div>
  </div>
</template>
