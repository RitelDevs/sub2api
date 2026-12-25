import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import { storeToRefs } from 'pinia'
import {
  updateQualityPreset,
  createQualityPreset,
  createQualityTemplate,
  updateQualityTemplate,
  type QualityRuleTemplate
} from '@/api/admin/accountQuality'
import scheduledTests from '@/api/admin/scheduledTests'
import { STATE_PROBE_QUESTION, DEFAULT_STATE_PROBE_CRON } from '@/utils/intelligenceTest'
import { copyQualityRuleConfig, type QualityRuleField } from '@/utils/qualityRulePatch'
import type { ScheduledTestPlan } from '@/types'
import { isAdmission, ruleScope } from './qualityRules'
import { useQualityAccounts, supportsStateProbeAccount } from './useQualityAccounts'
import { useQualityDraft, type RuleForm } from './useQualityDraft'
import { useQualityReuse } from './useQualityReuse'
import { useQualityPresentation } from './useQualityPresentation'
import type { QualitySession } from './useQualitySession'

type EditorMode =
  | { kind: 'create' | 'bulk' }
  | { kind: 'edit' | 'template'; id: number }
  | { kind: 'copy'; sourceAccount: number | null }
  | { kind: 'preset'; id?: number }

export function useQualityEditor(session: QualitySession, onOpen: () => void, confirming: () => boolean) {
  const { t, te } = useI18n()
  const store = useAccountQualityStore()
  const { plans, presets } = storeToRefs(store)
  const { name, selectedRuleIds, selectedRulesPending, pending, busy, canCopyRules, error, notice } = session
  const { message } = useQualityPresentation()
  const showForm = ref(false),
    discardPrompt = ref(false),
    initialForm = ref('')
  const mode = ref<EditorMode>({ kind: 'create' })
  const editing = computed(() => (mode.value.kind === 'edit' ? mode.value.id : null))
  const editingTemplate = computed(() => (mode.value.kind === 'template' ? mode.value.id : null))
  const editingPreset = computed(() => (mode.value.kind === 'preset' ? mode.value.id : undefined))
  const savingPreset = computed(() => mode.value.kind === 'preset')
  const copying = computed(() => mode.value.kind === 'copy')
  const copySourceAccountId = computed(() => (mode.value.kind === 'copy' ? mode.value.sourceAccount : null))
  const bulkEditing = computed(() => mode.value.kind === 'bulk')
  const presetName = ref('')
  const bulkRuleIds = ref<number[]>([]),
    bulkFields = ref<QualityRuleField[]>([]),
    bulkProgress = ref('')
  const ownershipBlocked = ref(false),
    ownershipWorking = ref(false)
  const draft = useQualityDraft(error)
  const { form, defaults, isProbe, removeModelsInput, reusedForm, loadJudgeModels, payload } = draft
  const picker = useQualityAccounts(session, {
    visible: () => showForm.value && !editing.value && !savingPreset.value,
    action: () => form.value.pelican_config.quality.action,
    editingTemplate,
    bulkEditing,
    bulkRuleIds,
    copying,
    isProbe
  })
  const { selectedAccounts, selectingAccounts, accountScope, knownAccounts, existingAccountIds, templateFilter } =
    picker
  const reuse = useQualityReuse(session, form, bulkEditing, bulkRuleIds, bulkFields)
  const {
    sourceAccountId,
    sourceRuleId,
    selectedPresetId,
    sourceRules,
    reuseSourceLabel,
    reusedBulkPatch,
    reuseConfirmed
  } = reuse
  const formSnapshot = () =>
    JSON.stringify([
      form.value,
      removeModelsInput.value,
      presetName.value,
      selectedAccounts.value,
      bulkRuleIds.value,
      bulkFields.value,
      editingTemplate.value
        ? [picker.accountGroup.value, picker.accountType.value, picker.search.value, picker.accountStatuses.value]
        : null
    ])

  function reset() {
    discardPrompt.value = false
    ownershipWorking.value = ownershipBlocked.value = false
    draft.cancelJudgeModels()
    picker.invalidateAccountRequests()
    reuse.resetReuse()
    error.value = presetName.value = bulkProgress.value = ''
    selectedAccounts.value = []
    bulkRuleIds.value = []
    bulkFields.value = []
  }
  watch(
    session.revision,
    () => {
      showForm.value = false
      reset()
      mode.value = { kind: 'create' }
      form.value = defaults()
    },
    { flush: 'sync' }
  )
  watch(
    showForm,
    (visible) => {
      if (!visible) draft.cancelJudgeModels()
    },
    { flush: 'sync' }
  )
  function open(next: EditorMode, init: () => void) {
    if (busy.value || confirming()) return
    onOpen()
    reset()
    mode.value = next
    init()
    showForm.value = true
    initialForm.value = formSnapshot()
    if (!editing.value && !savingPreset.value) void picker.searchAccounts()
    if (!store.groups.length) void store.refreshGroups()
    void loadJudgeModels()
  }
  function newPlan() {
    open({ kind: 'create' }, () => {
      form.value = defaults()
      picker.setFilter({ statuses: ['active'] })
    })
  }
  function edit(plan: ScheduledTestPlan) {
    if (pending.value[plan.id] || isAdmission(plan)) return
    open({ kind: 'edit', id: plan.id }, () => draft.loadPlan(plan))
  }
  function editTemplate(tpl: QualityRuleTemplate) {
    if (busy.value) return
    try {
      const next = reusedForm(tpl)
      open({ kind: 'template', id: tpl.id }, () => {
        form.value = next
        picker.setFilter(tpl.account_filter || {})
      })
    } catch (cause) {
      importError(cause)
    }
  }
  function editSelectedRules() {
    if (busy.value || selectedRulesPending.value) return
    const selected = plans.value.filter((plan) => selectedRuleIds.value.includes(plan.id) && !isAdmission(plan))
    open({ kind: 'bulk' }, () => {
      // The first target seeds the draft. Only checked fields are applied.
      if (selected[0]) draft.loadPlan(selected[0])
      else form.value = defaults()
      picker.bulkSourceScope.value = ruleScope(form.value.pelican_config.quality.action)
      bulkRuleIds.value = selected.map((plan) => plan.id)
      picker.setFilter({})
    })
  }
  function importError(cause: unknown) {
    error.value = t(cause instanceof Error ? cause.message : 'qualityOps.copyUnsupported')
  }
  function copyRule(plan: ScheduledTestPlan) {
    if (busy.value || pending.value[plan.id]) return
    if (!canCopyRules.value) {
      error.value = t('qualityOps.copyPermission')
      return
    }
    try {
      const next = reusedForm(plan)
      open({ kind: 'copy', sourceAccount: plan.account_id }, () => {
        form.value = next
        sourceAccountId.value = String(plan.account_id)
        sourceRuleId.value = String(plan.id)
        selectedAccounts.value = [plan.account_id]
        picker.setFilter({}, 'manual')
      })
    } catch (cause) {
      importError(cause)
    }
  }
  function openPreset(next: RuleForm, label: string, id?: number) {
    open({ kind: 'preset', id }, () => {
      form.value = next
      presetName.value = label
    })
  }
  function saveRuleAsPreset(plan: ScheduledTestPlan) {
    if (busy.value || pending.value[plan.id]) return
    if (!canCopyRules.value) {
      error.value = t('qualityOps.reusePermission')
      return
    }
    try {
      openPreset(reusedForm(plan), plan.pelican_config?.rule_name || '')
    } catch (cause) {
      importError(cause)
    }
  }
  function editPreset() {
    if (busy.value || !canCopyRules.value || store.presetsLoading) return
    const preset = presets.value.find((item) => String(item.id) === selectedPresetId.value)
    if (!preset) {
      error.value = t('qualityOps.presetUnavailable')
      return
    }
    try {
      openPreset(reusedForm(preset), preset.name, preset.id)
    } catch (cause) {
      importError(cause)
    }
  }
  function prefillReusable(
    rule: Parameters<typeof reusedForm>[0],
    label: string,
    sourceAccount: number | null,
    sourceRule: number | null
  ) {
    const next = reusedForm(rule)
    const ruleName = form.value.pelican_config.rule_name
    reuse.previewImport(label, sourceRule, sourceAccount)
    if (!editing.value && !bulkEditing.value) {
      mode.value = { kind: 'copy', sourceAccount }
      accountScope.value = 'manual'
    }
    form.value = next
    form.value.pelican_config.rule_name = ruleName
    error.value = ''
    void loadJudgeModels()
  }
  function applySourceRule() {
    if (busy.value || editingTemplate.value || savingPreset.value || !canCopyRules.value) return
    const plan = sourceRules.value.find((rule) => String(rule.id) === sourceRuleId.value)
    if (!plan) {
      error.value = t('qualityOps.sourceUnavailable')
      return
    }
    if (pending.value[plan.id]) return
    if (plan.id === editing.value || (bulkEditing.value && bulkRuleIds.value.includes(plan.id))) {
      error.value = t('qualityOps.reuseSourceIsTarget')
      return
    }
    try {
      prefillReusable(plan, `${name(plan)} · ${t('qualityOps.rule')} #${plan.id}`, plan.account_id, plan.id)
    } catch (cause) {
      importError(cause)
    }
  }
  function applyPreset() {
    if (busy.value || editingTemplate.value || savingPreset.value || !canCopyRules.value || store.presetsLoading)
      return
    const preset = presets.value.find((item) => String(item.id) === selectedPresetId.value)
    if (!preset) {
      error.value = t('qualityOps.presetUnavailable')
      return
    }
    try {
      prefillReusable(preset, preset.name, null, null)
    } catch (cause) {
      importError(cause)
    }
  }
  function closeForm() {
    if (busy.value || confirming()) return
    if (initialForm.value !== formSnapshot()) {
      discardPrompt.value = true
      return
    }
    showForm.value = false
  }
  // 新建规则选「开启 BPS」时默认勾上满血后自动关闭，改回其它处理方式时回到默认不勾（移出分组等仍需手动开启恢复）；
  // 编辑已有规则或批量修改时保留原值。sync：打开表单时的替换在记录 initialForm 前就处理完。
  watch(
    () => form.value.pelican_config.quality.action,
    (next, prev) => {
      if (mode.value.kind !== 'create') return
      if (next === 'enable_bps' || prev === 'enable_bps')
        form.value.pelican_config.quality.auto_restore = next === 'enable_bps'
      if (next === 'observe_only') form.value.pelican_config.quality.auto_restore = false
      selectedAccounts.value = selectedAccounts.value.filter((id) => !existingAccountIds.value.has(id))
    },
    { flush: 'sync' }
  )
  function selectQuestionKind() {
    picker.cancelSelection()
    const config = form.value.pelican_config
    if (config.question_kind === STATE_PROBE_QUESTION) {
      config.test_channel = 'account'
      config.parallel_count = 1
      config.model_ids = []
      if (
        !copying.value &&
        !editing.value &&
        !editingTemplate.value &&
        !bulkEditing.value &&
        form.value.cron_expression === defaults().cron_expression
      )
        form.value.cron_expression = DEFAULT_STATE_PROBE_CRON
      if (!editing.value && !editingTemplate.value && !bulkEditing.value)
        selectedAccounts.value = selectedAccounts.value.filter((id) => {
          const account = knownAccounts.get(id)
          return account && supportsStateProbeAccount(account)
        })
      return
    }
    // Switching auto-BPS rules to candy means observing BPS, not controlling it.
    const hadBPSAction =
      config.quality.action === 'enable_bps' ||
      (bulkEditing.value &&
        !bulkFields.value.includes('action') &&
        plans.value.some(
          (plan) => bulkRuleIds.value.includes(plan.id) && plan.pelican_config?.quality?.action === 'enable_bps'
        ))
    if (hadBPSAction) {
      config.test_channel = 'bps'
      selectTestChannel()
    }
    config.quality.judge ||= defaults().pelican_config.quality.judge
    if (config.question_kind === 'random_reasoning') {
      config.prompt = ''
      config.quality.expected_answer = ''
      return
    }
    if (config.question_kind === 'ciallo') {
      config.prompt = 'ciallo'
      config.quality.expected_answer = ''
      return
    }
    if (!config.prompt.trim() || config.prompt === 'ciallo') draft.useCandy()
  }
  function selectTestChannel() {
    if (form.value.pelican_config.test_channel !== 'bps') return
    form.value.pelican_config.quality.action = 'observe_only'
    form.value.pelican_config.quality.auto_restore = false
    if (bulkEditing.value)
      bulkFields.value = [...new Set<QualityRuleField>([...bulkFields.value, 'action', 'restore'])]
  }
  async function save() {
    if (!showForm.value || confirming() || busy.value || ownershipWorking.value || selectingAccounts.value) return
    if ((copying.value || savingPreset.value) && !canCopyRules.value) {
      error.value = t(savingPreset.value ? 'qualityOps.reusePermission' : 'qualityOps.copyPermission')
      return
    }
    if (editing.value && ownershipBlocked.value) {
      error.value = t('qualityOps.scopeConflictHelp')
      return
    }
    if (bulkEditing.value) {
      await saveBulkRules()
      return
    }
    busy.value = true
    error.value = ''
    notice.value = ''
    const current = session.capture()
    let changed = false
    try {
      if (copying.value) {
        if (!selectedAccounts.value.length) throw new Error(t('qualityOps.copyAccountRequired'))
        if (selectedAccounts.value.some((id) => existingAccountIds.value.has(id)))
          throw new Error(t('qualityOps.copyAccountConflict'))
      }
      if (savingPreset.value) {
        const name = presetName.value.trim()
        if (!name || Array.from(name).length > 100) throw new Error(t('qualityOps.presetNameRequired'))
        const { model_id, cron_expression, enabled, max_results, pelican_config } = payload()
        const config = copyQualityRuleConfig(pelican_config)
        delete config.rule_name
        const presetBody = { name, model_id, cron_expression, enabled, max_results, pelican_config: config }
        if (editingPreset.value) await updateQualityPreset(editingPreset.value, presetBody)
        else await createQualityPreset(presetBody)
        if (!current()) return
        showForm.value = false
        notice.value = t('qualityOps.presetSaved')
        await store.refreshPresets()
        if (current() && store.presetsError) error.value = t('qualityOps.presetsLoadFailed')
        return
      }
      if (editingTemplate.value || (!copying.value && !editing.value && accountScope.value === 'all')) {
        // 「所有匹配账户」保存为分组规则：后端给现在和之后匹配的账户各建一条规则，已有同类规则或不支持的自动跳过。
        const { model_id, cron_expression, enabled, max_results, pelican_config } = payload()
        const body = {
          model_id,
          cron_expression,
          enabled,
          max_results,
          pelican_config,
          account_filter: templateFilter()
        }
        if (editingTemplate.value) {
          const result = await updateQualityTemplate(editingTemplate.value, body)
          changed = true
          if (!current()) return
          if (result.failed) {
            // 分组规则本身已保存，没同步上的账号规则再保存一次即可重试。
            error.value = t('qualityOps.templateUpdatePartial', { failed: result.failed, updated: result.updated })
            initialForm.value = formSnapshot()
            await store.refreshRules(true)
            return
          }
          notice.value = t('qualityOps.templateUpdated', { updated: result.updated, created: result.created })
        } else {
          const result = await createQualityTemplate(body)
          changed = true
          if (!current()) return
          notice.value = result.created
            ? t('qualityOps.templateCreated', { count: result.created })
            : t('qualityOps.templateCreatedNone')
        }
        showForm.value = false
        await store.refreshRules(true)
        return
      }
      if (isProbe.value && !editing.value) {
        if (
          !selectedAccounts.value.length ||
          selectedAccounts.value.some((id) => {
            const account = knownAccounts.get(id)
            // The copied account can be outside the current picker page. Let the
            // create API validate it without fetching credential-bearing details.
            return account
              ? !supportsStateProbeAccount(account)
              : !copying.value || id !== copySourceAccountId.value
          })
        )
          throw new Error(t('qualityOps.probeAccountUnsupported'))
      }
      const body = payload()
      if (editing.value) {
        await scheduledTests.update(
          editing.value,
          reuseSourceLabel.value ? { ...body, preserve_quality_state: true } : body
        )
        changed = true
      } else {
        for (const id of [...selectedAccounts.value]) {
          await scheduledTests.create({ ...body, account_id: id })
          changed = true
          if (!current()) return
          selectedAccounts.value = selectedAccounts.value.filter((value) => value !== id)
        }
      }
      if (!current()) return
      showForm.value = false
      notice.value = t('qualityOps.saved')
      await store.refreshRules(true)
    } catch (e) {
      if (current()) {
        error.value = savingPreset.value
          ? `${t('qualityOps.presetSaveFailed')} ${message(e)}`
          : copying.value
            ? `${t('qualityOps.copyFailed')} ${message(e)}`
            : message(e)
        if (changed) await store.refreshRules(true)
      }
    } finally {
      busy.value = false
    }
  }
  async function saveBulkRules() {
    if (plans.value.some((plan) => bulkRuleIds.value.includes(plan.id) && reuse.sourceIsTarget(plan))) {
      error.value = t('qualityOps.reuseSourceIsTarget')
      return
    }
    if (reuseSourceLabel.value && !reuseConfirmed.value) {
      error.value = t('qualityOps.reuseConfirmRequired')
      return
    }
    if (!bulkRuleIds.value.length || !bulkFields.value.length) return
    busy.value = true
    error.value = ''
    notice.value = ''
    bulkProgress.value = ''
    const current = session.capture(),
      ids = [...bulkRuleIds.value]
    const failed: number[] = [],
      failures: string[] = []
    let completed = 0
    try {
      // Refresh before merging nested config, then validate the whole batch before
      // issuing any writes. A deleted rule must not silently disappear from a save.
      await store.refreshRules(true)
      if (!current()) return
      if (store.rulesError) throw new Error(store.rulesError)
      if (reuseSourceLabel.value && !reuseConfirmed.value) throw new Error(t('qualityOps.reuseConfirmRequired'))
      const requests = ids.map((id) => {
        const plan = plans.value.find((item) => item.id === id)
        if (!plan || isAdmission(plan)) throw new Error(t('qualityOps.ruleUnavailable', { id }))
        try {
          return { id, body: reusedBulkPatch(plan) }
        } catch (e) {
          const detail = message(e)
          throw new Error(`${t('qualityOps.rule')} #${id}: ${te(detail) ? t(detail) : detail}`)
        }
      })
      for (const { id, body } of requests) {
        if (!current()) return
        try {
          await scheduledTests.update(
            id,
            reuseSourceLabel.value ? { ...body, preserve_quality_state: true } : body
          )
          if (!current()) return
          selectedRuleIds.value = selectedRuleIds.value.filter((value) => value !== id)
          bulkRuleIds.value = bulkRuleIds.value.filter((value) => value !== id)
        } catch (e) {
          if (!current()) return
          failed.push(id)
          failures.push(`#${id}: ${message(e)}`)
        }
        completed++
        bulkProgress.value = t('qualityOps.bulkProgress', { completed, total: ids.length })
      }
      if (failed.length) {
        bulkRuleIds.value = failed
        error.value = `${t('qualityOps.bulkPartial', { saved: ids.length - failed.length, failed: failed.length })} ${failures.join(' / ')}`
      } else {
        showForm.value = false
        notice.value = t('qualityOps.bulkSaved', { count: ids.length })
      }
      await store.refreshRules(true)
    } catch (e) {
      if (current()) {
        const detail = message(e)
        error.value = te(detail) ? t(detail) : detail
      }
    } finally {
      busy.value = false
    }
  }

  function removeDeleted(ids: number[]) {
    bulkRuleIds.value = bulkRuleIds.value.filter((id) => !ids.includes(id))
  }
  function closeAfterDelete() {
    showForm.value = false
  }
  return {
    draft,
    picker,
    reuse,
    editing,
    editingTemplate,
    editingPreset,
    savingPreset,
    presetName,
    copying,
    bulkEditing,
    bulkFields,
    bulkRuleIds,
    bulkProgress,
    ownershipBlocked,
    ownershipWorking,
    showForm,
    discardPrompt,
    initialForm,
    formSnapshot,
    newPlan,
    edit,
    editTemplate,
    editSelectedRules,
    copyRule,
    saveRuleAsPreset,
    editPreset,
    applySourceRule,
    applyPreset,
    selectQuestionKind,
    selectTestChannel,
    save,
    closeForm,
    removeDeleted,
    closeAfterDelete
  }
}
