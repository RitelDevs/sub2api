<template>
  <AppLayout>
    <template #actions>
      <select v-if="jumpTargets.length > 1" class="settings-picker settings-jump" @focus="refreshJumpTargets" @pointerdown="refreshJumpTargets" :aria-label="t('admin.settings.jumpTo')" @change="jumpToSetting">
        <option value="">{{ t('admin.settings.jumpTo') }}</option>
        <option v-for="(target, i) in jumpTargets" :key="i" :value="i">{{ target.label }}</option>
      </select>
    </template>
    <div class="open-page admin-settings-workspace">
      <!-- Loading State -->
      <LoadingSpinner v-if="loading" size="lg" class="mx-auto my-12" />

      <div v-else-if="loadFailed" class="open-section flex flex-wrap items-center justify-between gap-3" role="alert">
        <span>{{ t('admin.settings.failedToLoad') }}</span>
        <button type="button" class="btn btn-secondary" @click="loadSettings">{{ t('common.retry') }}</button>
      </div>

      <!-- Settings Form -->
      <form v-else ref="settingsForm" :data-dirty="hasUnsavedSettings || undefined" @submit.prevent="panels[activeTab] && saveSection(activeTab)" novalidate>
        <fieldset :aria-busy="sectionSaving !== null || !panels[activeTab]" :disabled="sectionSaving !== null" class="settings-body min-w-0">
        <!-- Tab Navigation -->
        <div ref="toolbar" class="settings-tabs-shell">
          <nav
            class="settings-tabs-scroll"
            role="tablist"
            :aria-label="t('admin.settings.title')"
          >
            <div class="settings-tabs">
              <div v-for="tab in settingsTabs" :key="tab.key" class="min-w-0">
              <button
                :id="`settings-tab-${tab.key}`"
                type="button"
                role="tab"
                :aria-controls="`settings-panel-${tab.key}`"
                :aria-selected="activeTab === tab.key"
                :tabindex="activeTab === tab.key ? 0 : -1"
                :class="[
                  'settings-tab',
                  activeTab === tab.key && 'settings-tab-active',
                ]"
                @click="switchSettingsTab(tab.key)"
                @keydown="handleSettingsTabKeydown($event, tab.key)"
              >
                <span class="settings-tab-icon">
                  <Icon :name="tab.icon" size="sm" />
                </span>
                <span class="settings-tab-label">{{
                  t(`admin.settings.tabs.${tab.key}`)
                }}</span><span v-if="sectionDirty(tab.key)" class="draft-dot"><span class="sr-only">{{ t('consoleExperience.unsaved') }}</span></span>
                <span v-if="pendingNotices(tab.key).length" class="settings-notice-count" :aria-label="`${t('common.newFeature')} ${pendingNotices(tab.key).length}`">{{ pendingNotices(tab.key).length }}</span>
              </button>
              </div>
            </div>
          </nav>
          <div class="settings-tools">
            <select class="settings-picker settings-mobile" :value="activeTab" :aria-label="t('admin.settings.title')" @change="switchSettingsTab(($event.target as HTMLSelectElement).value as SettingsTab)">
              <option v-for="tab in settingsTabs" :key="tab.key" :value="tab.key">
                {{ t(`admin.settings.tabs.${tab.key}`) }}{{ sectionDirty(tab.key) && activeTab !== tab.key ? ` · ${t('consoleExperience.unsaved')}` : '' }}
              </option>
            </select>
            <SettingsSaveBar :label="t(`admin.settings.tabs.${activeTab}`)" :dirty="sectionDirty(activeTab)" :busy="sectionSaving !== null && !checkingPayment" :disabled="!panels[activeTab] || cannotSave(activeTab)" @save="saveSection(activeTab)" @discard="discardSection(activeTab)" />
          </div>
          <div v-if="paymentIssue" role="alert" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2 px-4 py-2 text-sm">
            <span class="flex-1 basis-48">{{ t(`admin.settings.payment.${paymentIssue}`) }}</span>
            <button type="button" class="btn btn-secondary btn-sm min-h-11" data-testid="recheck-payment" @click="recheckPayment">
              {{ t(checkingPayment ? 'common.loading' : 'admin.settings.payment.recheck') }}
            </button>
          </div>
        </div>

        <details
          v-for="section in noticeSections"
          v-show="activeTab === section && pendingNotices(section).length"
          :key="section"
          class="settings-notices"
          :data-notices="section"
        >
          <summary class="py-3 text-sm font-medium">{{ t('common.newFeature') }} · {{ pendingNotices(section).length }}</summary>
          <ul>
            <li v-for="notice in pendingNotices(section)" :key="notice.id" class="flex items-center justify-between gap-3 py-2 text-sm" @click.capture="restoreNoticeFocus($event, section)">
              <span>{{ notice.label }}</span>
              <NewFeatureBadge
                :notice-id="notice.id"
                :user-id="authStore.user?.id"
                :aria-label="`${t('common.dismissNewFeature')} · ${notice.label}`"
                :data-notice="notice.id === NEW_FEATURE_NOTICES.apiKeyMultiGroupPolicy ? 'api-key-multi-group' : undefined"
                class="min-h-8"
              />
            </li>
          </ul>
        </details>
        <div v-if="failed.has(activeTab)" role="alert" class="open-section flex items-center justify-between gap-3">
          {{ t('admin.settings.failedToLoad') }}
          <button type="button" class="btn btn-secondary" @click="retry">{{ t('common.retry') }}</button>
        </div>
        <LoadingSpinner v-else-if="!panels[activeTab]" class="mx-auto my-10" />
        <SettingsTabPanel v-for="{ key } in settingsTabs" v-show="activeTab === key" :key="key" :tab="key">
          <component
            :is="panels[key]" v-if="panels[key]" :ref="editorRefs[key]"
            v-bind="panelInputs[key]"
          />
        </SettingsTabPanel>
        </fieldset>
      </form>
      <TotpStepUpDialog :controller="settingsStepUp" />
    </div>
  </AppLayout>
  <ConfirmationPrompt :confirmation="leaveConfirmation" />
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch, type ComponentPublicInstance } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SettingsSaveBar from '@/components/settings/SettingsSaveBar.vue'
import { useSettingsNavigation, focusSetting } from '@/composables/useSettingsNavigation'
import { SETTINGS_SECTIONS, SETTINGS_TABS, type SettingsTab } from '@/utils/settingsSearch'
import { SETTINGS_TAB_REGISTRY as settingsTabs, type SettingsTabEditor } from '@/features/admin-settings/settingsTabRegistry'
import { useSettingsSession } from '@/features/admin-settings/useSettingsSession'
import { useSettingsPanels } from '@/features/admin-settings/useSettingsPanels'
import SettingsTabPanel from '@/features/admin-settings/SettingsTabPanel.vue'

const { t, locale } = useI18n()
const { activeTab, selectSettingsTab, focusLinkedSection } = useSettingsNavigation()
const { panels, failed, retry } = useSettingsPanels(activeTab)
const {
  form, filters, gateway, authSourceDefaults, tablePageSizeOptionsInput, smtpPasswordManuallyEdited, savedPaymentFeeRate,
  loading, loadFailed, loadSettings, editors, sectionDirty, cannotSave, sectionSaving, saveSection, discardSection,
  paymentIssue, checkingPayment, recheckPayment,
  hasUnsavedSettings, leaveConfirmation, settingsStepUp,
} = useSettingsSession(activeTab)

const panelInputs = computed(() => ({
  general: { form, tablePageSizeOptionsInput: tablePageSizeOptionsInput.value,
    'onUpdate:tablePageSizeOptionsInput': (value: string) => { tablePageSizeOptionsInput.value = value } },
  agreement: { form },
  features: { form, active: activeTab.value === 'features' },
  security: { form, filters, active: activeTab.value === 'security' },
  users: { form, authSourceDefaults },
  gateway: { form, edit: gateway, active: activeTab.value === 'gateway' },
  payment: { form, savedPaymentFeeRate: savedPaymentFeeRate.value, active: activeTab.value === 'payment' },
  email: { form, active: activeTab.value === 'email', smtpPasswordManuallyEdited: smtpPasswordManuallyEdited.value,
    'onUpdate:smtpPasswordManuallyEdited': (value: boolean) => { smtpPasswordManuallyEdited.value = value } },
  backup: { managed: true },
} satisfies Record<SettingsTab, object>))
const editorRefs = Object.fromEntries(SETTINGS_TABS.map(tab => [tab, (editor: ComponentPublicInstance | Element | null) => {
  if (editor) editors[tab] = editor as SettingsTabEditor
  else delete editors[tab]
}]))
const toolbar = ref<HTMLElement>()
function measureToolbar() {
  settingsForm.value?.style.setProperty('--settings-sticky-top', `${toolbar.value?.offsetHeight ?? 0}px`)
}
useResizeObserver(toolbar, measureToolbar)
watch([activeTab, loading, () => panels[activeTab.value], () => locale.value], async ([tab], _, cleanup) => {
  if (loading.value || loadFailed.value || !panels[tab]) return
  let cancelled = false
  cleanup(() => { cancelled = true })
  refreshJumpTargets()
  // Rendering the jump picker can add a second toolbar row. Measure before scrolling.
  await nextTick()
  if (cancelled) return
  measureToolbar()
  focusLinkedSection(settingsForm.value)
}, { flush: 'post' })
const authStore = useAuthStore();
const noticeStore = useNewFeatureNoticeStore();
const noticeSections = ['general', 'features', 'gateway', 'email', 'security', 'payment'] as const;
const groupedNotices = computed(() => ({
  general: [{ id: NEW_FEATURE_NOTICES.oauthApplications, label: t('admin.settings.customMenu.title') }],
  email: [{ id: NEW_FEATURE_NOTICES.resendEmailProvider, label: 'Resend' }],
  security: [
    { id: NEW_FEATURE_NOTICES.qqConnectLogin, label: 'QQ Connect' },
    { id: NEW_FEATURE_NOTICES.emailCodeProtection, label: t('admin.settings.emailCodeProtection.title') },
  ],
  payment: [
    { id: NEW_FEATURE_NOTICES.wanfubaoPayment, label: t('payment.methods.qufu') },
    { id: NEW_FEATURE_NOTICES.rechargeFeeWaiver, label: t('admin.settings.payment.waiverTitle') },
    { id: NEW_FEATURE_NOTICES.bepusdtPayment, label: 'BEpusdt' },
    { id: NEW_FEATURE_NOTICES.catfkRecharge, label: t('admin.settings.payment.catfkEnabled') },
  ],
  features: [
    { id: NEW_FEATURE_NOTICES.protocolFeatureSwitches, label: t('consoleInline.protocolFeatures_782e70') },
    { id: NEW_FEATURE_NOTICES.sidebarVisibility, label: t('admin.settings.features.smartOpsSidebar.title') },
    { id: NEW_FEATURE_NOTICES.groupFailover, label: t('admin.settings.features.groupFailover.title') },
    { id: NEW_FEATURE_NOTICES.apiKeyMultiGroupPolicy, label: t('admin.settings.features.apiKeyMultiGroup.title') },
    { id: NEW_FEATURE_NOTICES.publicTransit, label: t('admin.settings.features.publicTransit.title') },
    { id: NEW_FEATURE_NOTICES.modelPlazaMode, label: t('admin.settings.features.modelPlaza.mode') },
    { id: NEW_FEATURE_NOTICES.modelPlazaCurrency, label: t('admin.settings.features.modelPlaza.customerCurrency') },
    ...(form.model_plaza_mode === 'v2' ? [{ id: NEW_FEATURE_NOTICES.modelPlazaPerformance, label: t('admin.settings.features.modelPlaza.performance') }] : []),
  ],
  gateway: [
    { id: NEW_FEATURE_NOTICES.errorRequestInsights, label: t('admin.settings.user_error_view.label') },
    { id: NEW_FEATURE_NOTICES.openai409OmitEncryptedHistory, label: t('admin.settings.gatewayForwarding.omitEncryptedHistory409') },
    { id: NEW_FEATURE_NOTICES.betaPolicyAllowlists, label: t('admin.settings.betaPolicy.allowlist') },
    { id: NEW_FEATURE_NOTICES.openaiSameUserContinuation, label: t('admin.settings.gatewayForwarding.sameUserContinuation') },
    { id: NEW_FEATURE_NOTICES.openaiWebSocketIngress, label: t('admin.settings.openaiWebSocketIngress.title') },
    { id: NEW_FEATURE_NOTICES.deepSeekSearch, label: `DeepSeek · ${t('admin.settings.webSearchEmulation.title')}` },
    { id: NEW_FEATURE_NOTICES.exaSearch, label: `Exa · ${t('admin.settings.webSearchEmulation.title')}` },
    { id: NEW_FEATURE_NOTICES.serverlessIPRouting, label: t('consoleInline.serverlessManagement_0f494d') },
    { id: NEW_FEATURE_NOTICES.balanceMergeSettlement, label: t('admin.settings.balanceMergeSettlement.title') },
  ],
}));
function pendingNotices(section: SettingsTab) {
  const userId = authStore.user?.id;
  if (userId == null) return [];
  const key = noticeSections.find(name => name === section);
  return key ? groupedNotices.value[key].filter(notice => !noticeStore.isDismissed(userId, notice.id)) : [];
}
function restoreNoticeFocus(event: MouseEvent, section: SettingsTab) {
  if (!(event.target instanceof Element) || !event.target.closest('button')) return;
  const item = event.currentTarget as HTMLElement;
  const adjacent = item.nextElementSibling ?? item.previousElementSibling;
  void nextTick(() => {
    if (activeTab.value !== section) return;
    const next = adjacent?.querySelector('button');
    if (next?.isConnected) next.focus();
    else focusSettingsTab(section);
  });
}
// Read the rendered headings so optional cards and child editors appear in document order.
const settingsForm = ref<HTMLFormElement>();
const jumpTargets = shallowRef<{ label: string; element: HTMLElement }[]>([]);
function refreshJumpTargets() {
  const panel = settingsForm.value?.querySelector(`#settings-panel-${activeTab.value}`)
  const headings = panel?.querySelectorAll<HTMLElement>(
    'h2, [id^="settings-section-"], .open-section h3, details.open-section > summary',
  )
  jumpTargets.value = Array.from(headings ?? []).flatMap(element => {
    const section = SETTINGS_SECTIONS.find(item => element.id === `settings-section-${item.id}`)
    // A heading can be inside a closed details. It still belongs in the jump list.
    if (!section && !element.getClientRects().length && !element.closest('.settings-group')) return []
    const label = section ? t(section.titleKey) : element.textContent?.split('\n')[0]?.trim()
    return label ? [{ element, label }] : []
  })
}
function switchSettingsTab(tab: SettingsTab) {
  selectSettingsTab(tab);
  if (settingsForm.value && settingsForm.value.getBoundingClientRect().top < 0) {
    settingsForm.value.scrollIntoView({ block: 'start' });
  }
}
function jumpToSetting(event: Event) {
  const select = event.target as HTMLSelectElement;
  const target = select.value && jumpTargets.value[Number(select.value)]?.element;
  select.value = '';
  if (!target) return;
  focusSetting(target)
}

const settingsTabKeyboardActions = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
  Home: "first",
  End: "last",
} as const;

function focusSettingsTab(tab: SettingsTab): void {
  window.requestAnimationFrame(() => {
    const mobile = settingsForm.value?.querySelector<HTMLSelectElement>('.settings-mobile');
    const target = mobile?.getClientRects().length ? mobile : document.getElementById(`settings-tab-${tab}`);
    target?.focus();
  });
}

function handleSettingsTabKeydown(event: KeyboardEvent, tab: SettingsTab): void {
  const action =
    settingsTabKeyboardActions[
      event.key as keyof typeof settingsTabKeyboardActions
    ];
  if (action === undefined) {
    return;
  }

  event.preventDefault();
  const currentIndex = settingsTabs.findIndex((item) => item.key === tab);
  let nextIndex = currentIndex < 0 ? 0 : currentIndex;

  if (action === "first") {
    nextIndex = 0;
  } else if (action === "last") {
    nextIndex = settingsTabs.length - 1;
  } else {
    nextIndex =
      (nextIndex + action + settingsTabs.length) % settingsTabs.length;
  }

  const nextTab = settingsTabs[nextIndex]?.key;
  if (!nextTab) {
    return;
  }

  switchSettingsTab(nextTab);
  focusSettingsTab(nextTab);
}
</script>

<style scoped>
.admin-settings-workspace {
  --settings-sticky-top: 72px;
  overflow-wrap: anywhere;
}
.admin-settings-workspace :deep(:is(h2, h3, summary, [id^="settings-section-"])),
.admin-settings-workspace :deep(:is(input, textarea, select, button):not([role="tab"])) {
  scroll-margin-top: calc(var(--settings-sticky-top) + 16px);
}
.admin-settings-workspace :deep(h2[id^="settings-section-"]:target) {
  outline: 2px solid var(--ritel-focus);
  outline-offset: 6px;
  border-radius: 2px;
}

.settings-body { display: flex; flex-direction: column; gap: var(--ritel-gap); }
.settings-body > [role=tabpanel] { display: grid; gap: var(--ritel-gap); grid-template-columns: minmax(0, 1fr); }


.settings-tabs-shell {
  position: sticky;
  z-index: 10;
  top: 0;
  min-width: 0;
  padding-block: 6px;
  background: var(--ritel-bg);
}
.settings-tabs { display: flex; gap: 4px; }
.settings-tabs-scroll { overflow-x: auto; scrollbar-width: thin; }
.settings-tabs > div { flex: 1 0 auto; }
.settings-tab {
  width: 100%; display: flex; align-items: center; justify-content: center; gap: 5px;
  min-height: 48px; height: 100%; padding: 8px 4px; border-radius: 16px;
  background: var(--ritel-surface-2); color: var(--ritel-fg); font-size: 14px; font-weight: 550;
}
.settings-tab:hover { background: var(--ritel-surface-3); }
.settings-mobile { border-radius: var(--ritel-radius-pill); background-color: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.settings-tab-active, .settings-tab-active:hover {
  border-radius: var(--ritel-radius-pill); background-color: var(--ritel-primary); color: var(--ritel-on-primary);
}
.settings-tab:focus-visible { outline: 2px solid var(--ritel-focus); outline-offset: -3px; }
.settings-tab-icon { flex: none; }
.settings-tab-label { line-height: 1.3; white-space: nowrap; }
.settings-notice-count {
  display: inline-grid; place-items: center; min-width: 20px; height: 20px; flex: none;
  border-radius: var(--ritel-radius-pill); background: var(--ritel-surface-1); color: var(--ritel-muted); font-size: 13px;
}
.draft-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--ritel-dot); }
.settings-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.settings-tools:not(:empty) { margin-top: 6px; }
.settings-picker { min-height: 44px; padding-inline-start: 14px; font-size: 15px; font-weight: 550; }
.settings-jump { border-radius: var(--ritel-radius-pill); background-color: var(--ritel-surface-2); width: 13rem; }
.settings-mobile { display: none; }
.settings-notices { color: var(--ritel-muted); padding-inline: 18px; background: var(--ritel-surface-1); border-radius: 24px; }
.settings-notices summary { margin-inline: -18px; padding-inline-start: 18px; max-inline-size: none; }
.settings-body :deep(fieldset) { min-width: 0; }
.settings-body :deep(.flex.items-center.justify-between) { gap: 12px; }
.settings-body :deep(.grid > *), .settings-body :deep(.flex > :not(.shrink-0, .flex-shrink-0, .switch, .toggle, button, svg)) { min-width: 0; }
.settings-body :deep(.text-xs) { font-size: 13px; line-height: 1.5; }
.settings-body :deep(.btn) { white-space: normal; }
.settings-body :deep(.input) { max-width: 100%; }
@media (max-width: 1599px) { .settings-tab-icon { display: none; } }
@media (max-width: 1230px) {
  .settings-tabs-scroll { display: none; }
  .settings-mobile { display: block; width: 12rem; }
  .settings-tools:not(:empty) { margin-top: 0; }
  .settings-picker { flex: 1 1 0; font-size: 16px; }
}
@media (max-width: 767px) {
  .settings-body :deep(.btn) { min-height: 44px; }
  .settings-body :deep(.input) { font-size: 16px; }
  .settings-body :deep(.flex.justify-between:not(:has(> .switch, > .toggle))) { flex-wrap: wrap; }
  .settings-body :deep(.flex:has(> .input + .btn)) { flex-wrap: wrap; }
  .settings-body :deep(.flex > .input.flex-1) { flex-basis: 9rem; }
  .settings-body :deep(.grid.grid-cols-2) { grid-template-columns: minmax(0, 1fr); }
}
</style>
<style>
.admin-settings-workspace .settings-body > [role=tabpanel]:has(> .settings-group) { gap: 5px; }
.admin-settings-workspace { width: 100%; }
.admin-settings-workspace .open-settings-section { display: grid; align-items: start; gap: 1.25rem 2rem; }
.admin-settings-workspace .open-settings-section > :first-child { padding: 0; border: 0; background: transparent; min-width: 0; }
.admin-settings-workspace .settings-section-fields { min-width: 0; max-width: 72rem; }
.admin-settings-workspace .settings-section-fields > div { padding-inline: 0; }
.admin-settings-workspace .settings-section-fields > :first-child { padding-top: 0; }
.admin-settings-workspace .settings-section-fields > :last-child { padding-bottom: 0; }
.admin-settings-workspace .open-settings-section > :first-child p { max-width: 38ch; margin-top: .75rem; line-height: 1.6; }
@media (min-width: 1120px) { .admin-settings-workspace .open-settings-section { grid-template-columns: minmax(13rem, .72fr) minmax(0, 2.28fr); } }
@media (max-width: 1119px) {
  .admin-settings-workspace .open-settings-section { grid-template-columns: minmax(0, 1fr); }
  .admin-settings-workspace .open-settings-section > * { grid-column: auto; }
  .admin-settings-workspace .open-settings-section > :first-child p { max-width: none; }
}
</style>
