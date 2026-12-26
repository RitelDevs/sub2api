<template>
  <div class="card">
    <div
      class="flex flex-col gap-3 px-6 py-4 lg:flex-row lg:items-start lg:justify-between"
    >
      <div>
        <AppHeading variant="section" as="h2" class="text-ink">
          {{ t("admin.settings.emailTemplates.title") }}
        </AppHeading>
        <p class="mt-1 text-sm text-ink-muted">
          {{ t("admin.settings.emailTemplates.description") }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          :disabled="busy || previewing || !canPreview"
          @click="refreshPreview"
        >
          {{ previewing ? t("admin.settings.emailTemplates.previewing") : t("admin.settings.emailTemplates.preview") }}
        </button>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          :disabled="busy || !baseline || !selectedEvent || !selectedLocale"
          @click="restoreOfficial"
        >
          {{ restoring ? t("admin.settings.emailTemplates.restoring") : t("admin.settings.emailTemplates.restoreOfficial") }}
        </button>
        <button v-if="dirty" type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="discard">{{ t('consoleExperience.discard') }}</button>
        <button
          type="button"
          class="btn btn-tonal btn-sm"
          :disabled="busy || !baseline || !canSave"
          @click="saveTemplate"
        >
          {{ saving ? t("admin.settings.emailTemplates.saving") : t("admin.settings.emailTemplates.save") }}
        </button>
      </div>
    </div>

    <div class="space-y-6 p-6">
      <div v-if="!loadingList && !loadingTemplate && !baseline" role="alert" class="flex flex-wrap items-center gap-3">
        {{ t('admin.settings.failedToLoad') }}
        <button type="button" class="btn btn-secondary" @click="eventOptions.length ? loadTemplate() : loadTemplateList()">{{ t('common.retry') }}</button>
      </div>
      <div
        v-if="loadingList"
        class="flex items-center gap-2 text-sm text-ink-muted"
      >
        <span role="status" :aria-label="t('common.loading')"
          class="h-4 w-4 animate-spin rounded-full border-b-2 border-primary-600"
        ></span>
        {{ t("common.loading") }}
      </div>

      <template v-else>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label class="input-label" for="email-template-event">
              {{ t("admin.settings.emailTemplates.event") }}
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.vipAutoCreditEmail" :user-id="auth.user?.id" />
            </label>
            <select
              id="email-template-event"
              v-model="selectedEvent"
              class="input"
              :disabled="busy || dirty || eventOptions.length === 0"
            >
              <option
                v-for="option in eventOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ formatEventOptionLabel(option) }}
              </option>
            </select>
          </div>
          <div>
            <label class="input-label" for="email-template-locale">
              {{ t("admin.settings.emailTemplates.locale") }}
            </label>
            <select
              id="email-template-locale"
              v-model="selectedLocale"
              class="input"
              :disabled="busy || dirty || localeOptions.length === 0"
            >
              <option
                v-for="localeOption in localeOptions"
                :key="localeOption"
                :value="localeOption"
              >
                {{ formatLocale(localeOption) }}
              </option>
            </select>
          </div>
        </div>

        <div
          v-if="selectedEventMeta"
          class="rounded-2xl border border-primary-100 bg-primary-50/70 p-4 dark:border-primary-900/50 dark:bg-primary-950/20"
        >
          <div class="flex flex-wrap items-center gap-2">
            <div class="text-sm font-semibold text-ink">
              {{ selectedEventMeta.label }}
            </div>
            <span
              class="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink-muted ring-1 ring-gray-200 dark:ring-dark-600"
            >
              {{ selectedEventMeta.categoryLabel }}
            </span>
            <span
              class="rounded-full px-2.5 py-1 text-xs font-medium"
              :class="
                selectedEventMeta.optional
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
              "
            >
              {{ selectedEventMeta.optional ? t('consoleInline.optional_ae4b10') : t('consoleInline.transactional_c00aab') }}
            </span>
          </div>
          <p class="mt-2 text-sm leading-6 text-ink-muted">
            {{ selectedEventMeta.timing }}
          </p>
          <p
            v-if="selectedEventDescription"
            class="mt-1 text-xs text-ink-muted"
          >
            {{ selectedEventDescription }}
          </p>
        </div>

        <div
          v-if="!eventOptions.length || !localeOptions.length"
          class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300"
        >
          {{ t("admin.settings.emailTemplates.empty") }}
        </div>

        <div v-else class="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div class="space-y-4">
            <div>
              <label class="input-label" for="email-template-subject">
                {{ t("admin.settings.emailTemplates.subject") }}
              </label>
              <input
                id="email-template-subject"
                v-model="subject"
                type="text"
                class="input"
                :disabled="busy || !baseline"
                :placeholder="t('admin.settings.emailTemplates.subjectPlaceholder')"
              />
            </div>

            <div>
              <label class="input-label" for="email-template-html">
                {{ t("admin.settings.emailTemplates.html") }}
              </label>
              <textarea
                id="email-template-html"
                v-model="html"
                rows="18"
                class="input min-h-[28rem] resize-y font-mono text-sm leading-6"
                :disabled="busy || !baseline"
                :placeholder="t('admin.settings.emailTemplates.htmlPlaceholder')"
              ></textarea>
            </div>

            <div
              class="rounded-2xl p-4 bg-surface-2"
            >
              <div class="text-sm font-medium text-ink">
                {{ t("admin.settings.emailTemplates.placeholders") }}
              </div>
              <p class="mt-1 text-xs text-ink-muted">
                {{ t("admin.settings.emailTemplates.placeholdersHelp") }}
              </p>
              <div class="mt-3 flex flex-wrap gap-2">
                <button
                  v-for="placeholder in placeholderList"
                  :key="placeholder"
                  type="button"
                  class="rounded-full bg-surface-2 px-3 py-1 font-mono text-xs text-ink transition-colors hover:border-primary-300 hover:text-primary-600 dark:hover:border-primary-500 dark:hover:text-primary-300"
                  @click="copyPlaceholder(placeholder)"
                >
                  {{ placeholder }}
                </button>
              </div>
            </div>
          </div>

          <div class="space-y-4">
            <div
              class="rounded-2xl bg-surface-2"
            >
              <div
                class="flex items-center justify-between px-4 py-3"
              >
                <div>
                  <div class="text-sm font-medium text-ink">
                    {{ t("admin.settings.emailTemplates.livePreview") }}
                  </div>
                  <div class="mt-0.5 text-xs text-ink-muted">
                    {{ previewSubject || t("admin.settings.emailTemplates.noPreview") }}
                  </div>
                </div>
                <span
                  v-if="isCustomTemplate"
                  class="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-medium text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"
                >
                  {{ t("admin.settings.emailTemplates.customized") }}
                </span>
              </div>
              <div class="bg-surface-2 p-3">
                <iframe
                  v-if="active && previewHtml"
                  loading="lazy"
                  class="h-[36rem] w-full rounded-md bg-surface-2"
                  sandbox=""
                  :srcdoc="previewHtml"
                  :title="t('admin.settings.emailTemplates.livePreview')"
                ></iframe>
                <button v-else type="button" class="btn btn-secondary" :disabled="busy || previewing || !canPreview" @click="refreshPreview">{{ t('admin.settings.emailTemplates.preview') }}</button>
              </div>
            </div>

            <p class="text-xs text-ink-muted">
              {{ t("admin.settings.emailTemplates.previewSecurityHint") }}
            </p>
          </div>
        </div>
      </template>
    </div>
  </div>

  <ConfirmationPrompt :confirmation="confirmation" />
</template>

<script setup lang="ts">
import { templatePlaceholders } from './templatePlaceholders'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation } from '@/composables/useConfirmation'

import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import NewFeatureBadge from "@/components/common/NewFeatureBadge.vue";
import { NEW_FEATURE_NOTICES } from "@/constants/newFeatureNotices";
import { useAuthStore } from "@/stores/auth";
import { adminAPI } from "@/api";
import type {
  EmailTemplateEventOption,
  EmailTemplateOption,
} from "@/api/admin/settings";
import { useAppStore } from "@/stores";
import { extractApiErrorMessage } from "@/utils/apiError";

const { t, locale } = useI18n();
const appStore = useAppStore();

withDefaults(defineProps<{ active?: boolean }>(), { active: true });
const baseline = ref<{ subject: string; html: string } | null>(null);
const dirty = computed(() => !!baseline.value && (subject.value !== baseline.value.subject || html.value !== baseline.value.html));
const busy = computed(() => loadingTemplate.value || saving.value || restoring.value);
function discard() {
  if (!baseline.value) return;
  subject.value = baseline.value.subject;
  html.value = baseline.value.html;
  previewHtml.value = '';
  previewSubject.value = '';
}
defineExpose({ dirty, discard, saveTemplate, busy });
const loadingList = ref(true);
const loadingTemplate = ref(false);
const saving = ref(false);
const previewing = ref(false);
const restoring = ref(false);
const eventOptions = ref<EmailTemplateOption[]>([]);
const localeOptions = ref<string[]>([]);
const selectedEvent = ref("");
const selectedLocale = ref("");
const subject = ref("");
const html = ref("");
const isCustomTemplate = ref(false);
const placeholders = ref<string[]>([]);
const previewSubject = ref("");
const previewHtml = ref("");
const initializingSelection = ref(false);

interface EventDisplayMeta {
  label: string;
  timing: string;
  categoryLabel: string;
}


const auth = useAuthStore();

const eventDisplayKeys: Record<string, Record<keyof EventDisplayMeta, string>> = {
  "balance.auto_credit_success": { label: "autoCredit.title", timing: "autoCredit.notifyEmailHelp", categoryLabel: "consoleInline.billing_81f94d" },
  "auth.verify_code": {
    "label": "consoleInline.emailVerificationCode_29c6c7",
    "timing": "consoleInline.sentForRegistrationEmailBindingOAuthPending_70888f",
    "categoryLabel": "consoleInline.auth_fc5119"
  },
  "auth.password_reset": {
    "label": "consoleInline.passwordReset_2586b6",
    "timing": "consoleInline.sentWhenAUserRequestsAPassword_b0d9b8",
    "categoryLabel": "consoleInline.auth_fc5119"
  },
  "notification_email.verify_code": {
    "label": "consoleInline.notificationEmailVerification_1871be",
    "timing": "consoleInline.sentWhenAUserAddsAndVerifies_8e11fd",
    "categoryLabel": "consoleInline.auth_fc5119"
  },
  "subscription.purchase_success": {
    "label": "consoleInline.subscriptionActivated_dbf742",
    "timing": "consoleInline.sentAfterASubscriptionOrderIsPaid_2e30f3",
    "categoryLabel": "consoleInline.subscription_38237b"
  },
  "subscription.expiry_reminder": {
    "label": "consoleInline.subscriptionExpiryReminder_9e72f1",
    "timing": "consoleInline.sentByTheBackgroundJobWhenAn_c2d1cd",
    "categoryLabel": "consoleInline.subscription_38237b"
  },
  "balance.low": {
    "label": "consoleInline.lowBalanceAlert_f322aa",
    "timing": "consoleInline.sentWhenAUserSBalanceDrops_e62b2c",
    "categoryLabel": "consoleInline.billing_81f94d"
  },
  "balance.recharge_success": {
    "label": "consoleInline.balanceRechargeSuccess_94ce1d",
    "timing": "consoleInline.sentAfterABalanceRechargeOrderIs_605361",
    "categoryLabel": "consoleInline.billing_81f94d"
  },
  "account.quota_alert": {
    "label": "consoleInline.accountQuotaAlert_273d98",
    "timing": "consoleInline.sentToAdminNotificationEmailsWhenAn_7ad879",
    "categoryLabel": "consoleInline.admin_95bacc"
  },
  "content_moderation.violation_notice": {
    "label": "consoleInline.riskControlViolationNotice_1c3cae",
    "timing": "consoleInline.sentWhenAUserRequestTriggersContent_071e07",
    "categoryLabel": "consoleInline.riskControl_313e8b"
  },
  "content_moderation.account_disabled": {
    "label": "consoleInline.riskControlAccountDisabled_6a67e2",
    "timing": "consoleInline.sentWhenContentModerationReachesTheBan_8af0e6",
    "categoryLabel": "consoleInline.riskControl_313e8b"
  },
  "ops.alert": {
    "label": "consoleInline.opsAlert_6f519a",
    "timing": "consoleInline.sentToOpsRecipientsWhenAnOps_d9c690",
    "categoryLabel": "consoleInline.ops_474f51"
  },
  "ops.scheduled_report": {
    "label": "consoleInline.opsScheduledReport_95ad38",
    "timing": "consoleInline.sentWhenAConfiguredDailyWeeklyError_0f32a7",
    "categoryLabel": "consoleInline.ops_474f51"
  }
};

function normalizeEventOption(option: EmailTemplateEventOption): EmailTemplateOption {
  if (typeof option === "string") {
    return { value: option };
  }
  return option;
}

function eventMetaFor(option?: EmailTemplateOption | null) {
  if (!option) return null;
  const keys = eventDisplayKeys[option.value];
  const displayMeta = keys ? { label: t(keys.label), timing: t(keys.timing), categoryLabel: t(keys.categoryLabel) } : undefined;
  const label = displayMeta?.label || option.label || option.value;
  const timing = displayMeta?.timing || option.description || "";
  const categoryLabel =
    displayMeta?.categoryLabel || formatCategory(option.category || "");
  return {
    label,
    timing,
    categoryLabel,
    optional: option.optional === true,
  };
}

function formatEventOptionLabel(option: EmailTemplateOption): string {
  const meta = eventMetaFor(option);
  if (!meta) return option.label || option.value;
  return meta.label;
}

function formatCategory(category: string): string {
  const normalized = category.trim().toLowerCase();
  if (!normalized) return t('consoleInline.notification_e9c04d');
  const labels: Record<string, { labelKey: string }> = {
    auth: { labelKey: 'consoleInline.auth_fc5119' },
    subscription: { labelKey: 'consoleInline.subscription_38237b' },
    billing: { labelKey: 'consoleInline.billing_81f94d' },
    admin: { labelKey: 'consoleInline.admin_95bacc' },
    risk_control: { labelKey: 'consoleInline.riskControl_313e8b' },
    ops: { labelKey: 'consoleInline.ops_474f51' },
  };
  const item = labels[normalized];
  return item ? t(item.labelKey) : category;
}

const selectedEventOption = computed(() => {
  return (
    eventOptions.value.find((option) => option.value === selectedEvent.value) ||
    null
  );
});

const selectedEventMeta = computed(() => eventMetaFor(selectedEventOption.value));

const selectedEventDescription = computed(() => {
  return (
    selectedEventOption.value?.description || ""
  );
});

const placeholderList = computed(() => templatePlaceholders(placeholders.value))

const canSave = computed(
  () =>
    Boolean(selectedEvent.value && selectedLocale.value) &&
    subject.value.trim().length > 0 &&
    html.value.trim().length > 0,
);

const canPreview = computed(
  () => Boolean(selectedEvent.value && selectedLocale.value) && html.value.trim().length > 0,
);

function formatLocale(locale: string): string {
  const lower = locale.toLowerCase();
  if (lower === "zh" || lower.startsWith("zh-")) {
    return t("admin.settings.emailTemplates.localeZh");
  }
  if (lower === "en" || lower.startsWith("en-")) {
    return t("admin.settings.emailTemplates.localeEn");
  }
  return locale;
}

function selectInitialLocale(locales: string[]): string {
  const currentLocale = locale.value.toLowerCase();
  const exactMatch = locales.find(
    (availableLocale) => availableLocale.toLowerCase() === currentLocale,
  );
  if (exactMatch) return exactMatch;

  const currentLanguage = currentLocale.split("-")[0];
  const languageMatch = locales.find(
    (availableLocale) => availableLocale.toLowerCase().split("-")[0] === currentLanguage,
  );
  if (languageMatch) return languageMatch;

  return locales[0] || "";
}

function applyTemplate(template: {
  subject: string;
  html: string;
  is_custom?: boolean;
  placeholders?: string[];
}) {
  baseline.value = { subject: template.subject, html: template.html };
  subject.value = template.subject;
  html.value = template.html;
  isCustomTemplate.value = template.is_custom === true;
  placeholders.value = template.placeholders || [];
}

async function loadTemplate() {
  if (!selectedEvent.value || !selectedLocale.value) return;
  loadingTemplate.value = true;
  baseline.value = null;
  subject.value = html.value = previewSubject.value = previewHtml.value = '';
  isCustomTemplate.value = false;
  try {
    const template = await adminAPI.settings.getEmailTemplate(
      selectedEvent.value,
      selectedLocale.value,
    );
    applyTemplate(template);
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    loadingTemplate.value = false;
  }
}

async function loadTemplateList() {
  loadingList.value = true;
  try {
    const response = await adminAPI.settings.getEmailTemplates();
    eventOptions.value = response.events.map(normalizeEventOption);
    localeOptions.value = response.locales;
    placeholders.value = response.placeholders || [];
    initializingSelection.value = true;
    selectedEvent.value = eventOptions.value[0]?.value || "";
    selectedLocale.value = selectInitialLocale(response.locales);
    await loadTemplate();
    initializingSelection.value = false;
  } catch (err: unknown) {
    initializingSelection.value = false;
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    loadingList.value = false;
  }
}

async function saveTemplate() {
  if (busy.value || !baseline.value) return;
  if (!canSave.value) {
    appStore.showError(t("admin.settings.emailTemplates.validationRequired"));
    return;
  }
  saving.value = true;
  try {
    const template = await adminAPI.settings.updateEmailTemplate(
      selectedEvent.value,
      selectedLocale.value,
      {
        subject: subject.value,
        html: html.value,
      },
    );
    applyTemplate(template);
    await refreshPreview();
    appStore.showSuccess(t("admin.settings.emailTemplates.saveSuccess"));
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    saving.value = false;
  }
}

async function refreshPreview() {
  if (!canPreview.value) {
    previewSubject.value = "";
    previewHtml.value = "";
    return;
  }
  previewing.value = true;
  try {
    const preview = await adminAPI.settings.previewEmailTemplate({
      event: selectedEvent.value,
      locale: selectedLocale.value,
      subject: subject.value,
      html: html.value,
    });
    previewSubject.value = preview.subject;
    previewHtml.value = preview.html;
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    previewing.value = false;
  }
}

async function restoreOfficial() {
  if (!selectedEvent.value || !selectedLocale.value) return;
  const event = selectedEvent.value;
  const locale = selectedLocale.value;
  await confirmation.run({ message: t("admin.settings.emailTemplates.restoreConfirm"), title: t('common.reset'), confirmText: t('common.reset'), danger: true }, async (isCurrent) => {
    restoring.value = true;
    try {
      const template = await adminAPI.settings.restoreOfficialEmailTemplate(
        event,
        locale,
      );
      if (!isCurrent()) return
      applyTemplate(template);
      await refreshPreview();
      if (!isCurrent()) return
      appStore.showSuccess(t("admin.settings.emailTemplates.restoreSuccess"));
    } catch (err: unknown) {
      if (!isCurrent()) return
      appStore.showError(extractApiErrorMessage(err, t("common.error")));
    } finally {
      restoring.value = false;
    }
  })
}

async function copyPlaceholder(placeholder: string) {
  try {
    await navigator.clipboard.writeText(placeholder);
    appStore.showSuccess(t("admin.settings.emailTemplates.placeholderCopied"));
  } catch {
    appStore.showError(t("common.error"));
  }
}

watch([selectedEvent, selectedLocale], ([eventValue, localeValue], [oldEvent, oldLocale]) => {
  if (initializingSelection.value) return;
  if (!eventValue || !localeValue) return;
  if (eventValue === oldEvent && localeValue === oldLocale) return;
  void loadTemplate();
});

onMounted(() => {
  void loadTemplateList();
});

// Register after the parent state exists; hidden/replaced callers cancel pending decisions.
const confirmation = useConfirmation(() => ({ active: true, identity: [selectedEvent.value, selectedLocale.value] }))
</script>
