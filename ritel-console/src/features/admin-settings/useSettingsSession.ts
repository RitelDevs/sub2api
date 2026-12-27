import { computed, onMounted, onUnmounted, provide, reactive, ref, shallowReactive, shallowRef, type Ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import {
  appendAuthSourceDefaultsToUpdateRequest, buildAuthSourceDefaultsState,
  type SystemSettings, type UpdateSettingsRequest,
} from '@/api/admin/settings'
import { useAppStore } from '@/stores'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { cloneDraft, sameDraft, SETTINGS_LEAVE_GUARD, useSettingsDrafts } from '@/composables/useSettingsDrafts'
import { useStepUp, isStepUpBlocked, isStepUpCancelled, stepUpBlockReason } from '@/composables/useStepUp'
import { useConfirmation } from '@/composables/useConfirmation'
import { extractApiErrorMessage } from '@/utils/apiError'
import { directSettings, sectionEdits, optionalPreferences, securitySwitchKeys, SETTINGS_SECTION_FIELDS } from './settingsSections'
import { normalizeRegistrationEmailSuffixDomains } from '@/utils/registrationEmailPolicy'
import { SETTINGS_TABS, type SettingsTab } from '@/utils/settingsSearch'
import { useSettingsForm, type SettingsForm } from './settingsForm'
import { hydrateSettings, secretFields } from './hydrateSettings'
import { InvalidSettings } from './validation'
import { SETTINGS_FORM_TABS, type SettingsTabEditor } from './settingsTabRegistry'
import { useSecurityFilters } from './security/useSecurityFilters'
import { useAuthSourceDefaultsMeta } from './users/useAuthSourceDefaultsMeta'
import { useGatewayDraft } from './gateway/gatewayDraft'
import { generalPayload, formatTablePageSizeOptions } from './general/generalPayload'
import { agreementPayload } from './general/agreementPayload'
import { usersPayload } from './users/usersPayload'
import { featuresPayload } from './features/featuresPayload'
import { ticketConfigForEdit } from './features/supportTicketConfig'
import { usePaymentSave } from './payment/paymentSave'
import { paymentPayload } from './payment/paymentPayload'
import { gatewayPayload } from './gateway/gatewayPayload'
import { fallbackEffort } from './gateway/reasoningEffortFallback'
import { emailPayload } from './email/emailPayload'
import { securityPayload } from './security/securityPayload'

export function useSettingsSession(activeTab: Ref<SettingsTab>) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const adminSettingsStore = useAdminSettingsStore()
  const loading = ref(true)
  const loadFailed = ref(false)
  const settingsStepUp = useStepUp()
  const form = useSettingsForm()
  const filters = useSecurityFilters(form)
  const gateway = useGatewayDraft()
  const authSourceDefaults = reactive(buildAuthSourceDefaultsState({}))
  const authSources = useAuthSourceDefaultsMeta()
  const tablePageSizeOptionsInput = ref('')
  const smtpPasswordManuallyEdited = ref(false)
  const savedPaymentFeeRate = ref<number>()
  const checkingPayment = ref(false)
  const drafts = useSettingsDrafts()
  const sectionSaving = ref<SettingsTab | null>(null)
  const saved = shallowRef<SettingsForm>()
  let loadedKeys = new Set<string>()
  const editors = shallowReactive<Partial<Record<SettingsTab, SettingsTabEditor>>>({})
  const { registrationEmailSuffixWhitelistDraft, forwardedClientIpHeaderDraft } = filters

  const updateSettings = (payload: UpdateSettingsRequest) => settingsStepUp.run(() => adminAPI.settings.updateSettings(payload))
  const payment = usePaymentSave(drafts, updateSettings, (observed, patch) => {
    for (const key of Object.keys(observed)) loadedKeys.add(key)
    Object.assign(saved.value!, cloneDraft(observed))
    Object.assign(form, patch)
    if (typeof observed.payment_recharge_fee_rate === 'number') savedPaymentFeeRate.value = observed.payment_recharge_fee_rate
  }, t)

  function mainSnapshot(tab: SettingsTab) {
    const value: Record<string, unknown> = {}
    for (const key of SETTINGS_SECTION_FIELDS[tab]) value[key] = (form as unknown as Record<string, unknown>)[key]
    if (tab === 'general') value.__tableOptions = tablePageSizeOptionsInput.value
    if (tab === 'security') {
      value.__registrationDraft = registrationEmailSuffixWhitelistDraft.value
      value.__forwardedDraft = forwardedClientIpHeaderDraft.value
    }
    if (tab === 'users') appendAuthSourceDefaultsToUpdateRequest(value as UpdateSettingsRequest, authSourceDefaults)
    if (tab === 'gateway') Object.assign(value, gateway.snapshot())
    return value
  }

  function applyMainSnapshot(tab: SettingsTab, value: Record<string, unknown>) {
    for (const key of SETTINGS_SECTION_FIELDS[tab]) {
      if (key in value && key !== 'auth_source_defaults') (form as unknown as Record<string, unknown>)[key] = cloneDraft(value[key])
    }
    if (tab === 'general') tablePageSizeOptionsInput.value = String(value.__tableOptions ?? '')
    if (tab === 'security') {
      registrationEmailSuffixWhitelistDraft.value = String(value.__registrationDraft ?? '')
      forwardedClientIpHeaderDraft.value = String(value.__forwardedDraft ?? '')
    }
    if (tab === 'users') Object.assign(authSourceDefaults, buildAuthSourceDefaultsState(value as Partial<SystemSettings>))
    if (tab === 'gateway') gateway.reset(form, value)
  }
  for (const tab of SETTINGS_FORM_TABS) {
    drafts.register(tab, { read: () => mainSnapshot(tab), write: value => applyMainSnapshot(tab, value) })
  }
  async function loadSettings() {
    loading.value = true
    loadFailed.value = false
    try {
      const settings = await adminAPI.settings.getSettings()
      loadedKeys = hydrateSettings(form, settings, t)
      Object.assign(authSourceDefaults, buildAuthSourceDefaultsState(settings))
      tablePageSizeOptionsInput.value = formatTablePageSizeOptions(form.table_page_size_options)
      gateway.reset(form, form as unknown as Record<string, unknown>)
      savedPaymentFeeRate.value = settings.payment_recharge_fee_rate ?? 0
      saved.value = cloneDraft(form)
      for (const tab of SETTINGS_FORM_TABS) drafts.mark(tab)
    } catch (error) {
      loadFailed.value = true
      appStore.showError(extractApiErrorMessage(error, t('admin.settings.failedToLoad')))
    } finally { loading.value = false }
  }
  onMounted(loadSettings)

  // Only run the current tab's validators. Neither unvisited tabs nor unrelated drafts can block a save.
  function payloadFor(tab: SettingsTab, snapshot: Record<string, unknown>): UpdateSettingsRequest {
    const baseline = saved.value!
    const draft = { ...baseline, ...snapshot } as SettingsForm
    const build = {
      general: () => generalPayload(draft, t, String(snapshot.__tableOptions)),
      agreement: () => agreementPayload(draft, t),
      features: () => featuresPayload(draft, t, baseline),
      gateway: () => gatewayPayload(draft, t, baseline, String(snapshot.__balanceMergeUserIDsText)),
      users: () => usersPayload(draft, t, cloneDraft(authSourceDefaults), authSources.value),
      security: () => securityPayload(draft, t, baseline),
      payment: () => paymentPayload(draft, t),
      email: () => emailPayload(draft, window.location.origin),
      backup: () => ({}),
    }
    const payload = { ...directSettings(tab, snapshot), ...build[tab]() }
    const allowed = SETTINGS_SECTION_FIELDS[tab]
    // The tab snapshot also contains flattened auth-source defaults that aren't on the form.
    const original = drafts.baseline<Record<string, unknown>>(tab)
    const allowedPayload = Object.fromEntries(Object.entries(payload).filter(([key, value]) => {
      const sourceDefault = tab === 'users' && key.startsWith('auth_source_default_')
      if (value === undefined || (!sourceDefault && !allowed.includes(key))) return false
      if (!sourceDefault && !optionalPreferences.has(key)) return true
      return loadedKeys.has(key) || !sameDraft(snapshot[key], original[key])
    }))
    return sectionEdits(tab, snapshot, original, allowedPayload)
  }

  // A full response can reflect changes from another admin. Do not absorb local drafts.
  function refreshSecuritySwitches(updated: SystemSettings, payload: UpdateSettingsRequest) {
    const baseline = saved.value!
    const changes: Record<string, boolean> = {}
    for (const key of securitySwitchKeys) {
      const value = updated[key]
      if (key in payload || typeof value !== 'boolean' || form[key] !== baseline[key] || value === baseline[key]) continue
      form[key] = value
      baseline[key] = value
      changes[key] = value
    }
    if (Object.keys(changes).length) drafts.rebase('security', changes)
  }

  function acceptMainResult(tab: SettingsTab, submitted: Record<string, unknown>, updated: SystemSettings, payload: UpdateSettingsRequest) {
    if (payload.paofu_ops_enabled !== undefined && updated.paofu_ops_enabled !== payload.paofu_ops_enabled) {
      throw new InvalidSettings(t('admin.settings.features.supplierMenu.unconfirmed'))
    }
    const result = cloneDraft(submitted)
    const response = updated as unknown as Record<string, unknown>
    for (const key of Object.keys(payload)) {
      loadedKeys.add(key)
      if (secretFields.has(key)) result[key] = ''
      else if (response[key] !== undefined) result[key] = response[key]
    }
    for (const key of SETTINGS_SECTION_FIELDS[tab]) {
      if (key.endsWith('_configured') && key in updated) result[key] = response[key]
    }
    if (tab === 'features') {
      if (payload.sidebar_hidden_menu_items) result.sidebar_hidden_menu_items = updated.sidebar_hidden_menu_items ?? payload.sidebar_hidden_menu_items
      if (payload.smart_ops_hidden_menu_items) result.smart_ops_hidden_menu_items = updated.smart_ops_hidden_menu_items ?? payload.smart_ops_hidden_menu_items
      if (payload.support_ticket_config) {
        result.support_ticket_config = ticketConfigForEdit({
          ...payload.support_ticket_config, ...updated.support_ticket_config,
          ai_review: { ...payload.support_ticket_config.ai_review, ...updated.support_ticket_config?.ai_review },
        })
      }
      // Hidden V2 drafts and concurrently changed modes take the acknowledged server value.
      result.model_plaza_mode = updated.model_plaza_mode === 'v2' ? 'v2' : 'v1'
      result.model_plaza_performance_enabled = updated.model_plaza_performance_enabled === true
    }
    if (tab === 'gateway' && payload.reasoning_effort_fallback_default !== undefined) {
      result.reasoning_effort_fallback_default = fallbackEffort(updated.reasoning_effort_fallback_default ?? payload.reasoning_effort_fallback_default)
    }
    if (tab === 'general') result.__tableOptions = formatTablePageSizeOptions((result.table_page_size_options as number[]) ?? form.table_page_size_options)
    if (tab === 'gateway' && payload.balance_merge_settlement_user_ids !== undefined) {
      result.__balanceMergeUserIDsText = (updated.balance_merge_settlement_user_ids ?? payload.balance_merge_settlement_user_ids).join(', ')
    }
    if (tab === 'security') {
      result.registration_email_suffix_whitelist = normalizeRegistrationEmailSuffixDomains(result.registration_email_suffix_whitelist as string[])
      // The policy PUT and its readback may both be partial. Keep the matching revision and untouched limits.
      result.email_code_protection = {
        ...saved.value!.email_code_protection,
        ...payload.email_code_protection,
        ...(payload.email_code_protection && updated.email_code_protection),
      }
    }
    const baseline = saved.value! as unknown as Record<string, unknown>
    for (const key of SETTINGS_SECTION_FIELDS[tab]) if (key in result) baseline[key] = cloneDraft(result[key])
    drafts.accept(tab, submitted, result)
    refreshSecuritySwitches(updated, payload)
    for (const other of SETTINGS_FORM_TABS) {
      if (other === tab) continue
      const shared = Object.keys(payload).filter(key => SETTINGS_SECTION_FIELDS[other].includes(key))
      if (shared.length) drafts.rebase(other, Object.fromEntries(shared.map(key => [key, result[key]])))
    }
  }

  async function refreshSettings() {
    await appStore.fetchPublicSettings(true)
    await adminSettingsStore.fetch(true)
  }

  async function recheckPayment() {
    const tab = activeTab.value
    if (!payment.issueFor(tab) || sectionSaving.value) return
    sectionSaving.value = tab
    checkingPayment.value = true
    try {
      if (!await payment.recheck(tab)) return
      await refreshSettings()
      if (!sectionDirty(tab)) appStore.showSuccess(t('admin.settings.settingsSaved'))
    } finally {
      checkingPayment.value = false
      sectionSaving.value = null
    }
  }

  async function saveMain(section: SettingsTab) {
    try {
      const submitted = drafts.capture<Record<string, unknown>>(section)
      const payload = payloadFor(section, submitted)
      if (!Object.keys(payload).length) {
        if (section === 'payment') { payment.discard(section); drafts.discard(section) }
        else drafts.mark(section)
        return true
      }
      if (section === 'payment' || (section === 'features' && payload.payment_balance_disabled !== undefined)) {
        await payment.save(section, submitted, payload)
      } else {
        acceptMainResult(section, submitted, await updateSettings(payload), payload)
      }
      if (section === 'features') {
        if (payload.paofu_ops_enabled !== undefined) adminSettingsStore.paofuOpsEnabled = saved.value!.paofu_ops_enabled
        if (payload.sidebar_hidden_menu_items) adminSettingsStore.sidebarHiddenMenuItems = [...saved.value!.sidebar_hidden_menu_items]
        if (payload.smart_ops_hidden_menu_items) adminSettingsStore.smartOpsHiddenMenuItems = [...saved.value!.smart_ops_hidden_menu_items]
      }
      if (section === 'general' && payload.custom_menu_items) adminSettingsStore.customMenuItems = cloneDraft(saved.value!.custom_menu_items)
      if (section === 'email') smtpPasswordManuallyEdited.value = false
      await refreshSettings()
      return true
    } catch (error) {
      if (error instanceof InvalidSettings) appStore.showError(error.message)
      else if ((error as { reason?: string })?.reason === 'EMAIL_CODE_PROTECTION_CHANGED') appStore.showError(t('admin.settings.emailCodeProtection.conflict'))
      else if (isStepUpCancelled(error)) return false
      else if (isStepUpBlocked(error)) appStore.showError(t(stepUpBlockReason(error) === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN' ? 'stepUp.adminApiKeyForbidden' : 'stepUp.notEnabled'))
      else if ((error as { reason?: string })?.reason === 'STEP_UP_ENABLE_REQUIRES_TOTP') appStore.showError(t('admin.settings.security.stepUpEnableRequiresTotp'))
      else appStore.showError(extractApiErrorMessage(error, t('admin.settings.failedToSave')))
      return false
    }
  }

  // Memoize each tab independently. Typing into a menu item should not serialize every other tab.
  const paymentIssue = computed(() => payment.issueFor(activeTab.value))
  const status = new Map(SETTINGS_TABS.map(tab => [tab, computed(() =>
    drafts.dirty(tab) || !!editors[tab]?.dirty || payment.issueFor(tab) === 'unverified',
  )]))
  function sectionDirty(tab: SettingsTab) { return status.get(tab)!.value }
  function discardSection(tab: SettingsTab) {
    if (sectionSaving.value) return
    payment.discard(tab)
    drafts.discard(tab)
    if (tab === 'email') smtpPasswordManuallyEdited.value = false
    editors[tab]?.discard?.()
  }
  const cannotSave = (tab: SettingsTab) => !!editors[tab]?.busy || editors[tab]?.valid === false ||
    payment.issueFor(tab) === 'unverified'
  async function saveSection(tab: SettingsTab) {
    if (sectionSaving.value || loadFailed.value || loading.value || !sectionDirty(tab) || cannotSave(tab)) return
    sectionSaving.value = tab
    try {
      const editor = editors[tab]
      const error = editor?.validate?.()
      if (error) { appStore.showError(error); return }
      if (tab === 'security') {
        filters.email.commit()
        filters.headers.commit()
        if (registrationEmailSuffixWhitelistDraft.value.trim() || forwardedClientIpHeaderDraft.value.trim()) return
      }
      const mainDirty = drafts.dirty(tab)
      if (mainDirty && !(await saveMain(tab))) return
      if (editor?.dirty && await editor.save?.() === false) return
      if (mainDirty && !sectionDirty(tab)) appStore.showSuccess(t('admin.settings.settingsSaved'))
    } finally { sectionSaving.value = null }
  }
  const hasUnsavedSettings = computed(() => SETTINGS_TABS.some(sectionDirty))
  const leaveConfirmation = useConfirmation(() => ({ active: true, identity: activeTab.value }));
  async function confirmLeaveSettings() {
    if (sectionSaving.value) return false;
    return !hasUnsavedSettings.value || await leaveConfirmation.run({ title: t('consoleExperience.leave'), message: t('consoleExperience.leaveMessage'), confirmText: t('consoleExperience.discard'), danger: true }, () => {
      SETTINGS_TABS.forEach(discardSection)
    });
  }
  onBeforeRouteLeave(confirmLeaveSettings);
  provide(SETTINGS_LEAVE_GUARD, confirmLeaveSettings);
  function warnBeforeUnload(event: BeforeUnloadEvent) {
    if (!hasUnsavedSettings.value) return;
    event.preventDefault(); event.returnValue = '';
  }
  onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload));
  onUnmounted(() => window.removeEventListener('beforeunload', warnBeforeUnload));

  return {
    form, filters, gateway: gateway.edit, authSourceDefaults, tablePageSizeOptionsInput, smtpPasswordManuallyEdited, savedPaymentFeeRate,
    loading, loadFailed, loadSettings, editors, sectionDirty, cannotSave, sectionSaving, saveSection, discardSection,
    paymentIssue, checkingPayment, recheckPayment,
    hasUnsavedSettings, leaveConfirmation, settingsStepUp,
  }
}
