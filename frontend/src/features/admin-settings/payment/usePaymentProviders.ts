import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type PaymentProviderDialog from '@/components/payment/PaymentProviderDialog.vue'
import { normalizeVisibleMethod } from '@/components/payment/paymentFlow'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAppStore } from '@/stores'
import type { ProviderInstance } from '@/types/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { SettingsForm } from '../settingsForm'

// Checkout labels differ from instance labels. gelv_alipay is a method of gelv.
const paymentTypes = [
  { value: 'gelv_alipay', label: 'gelv.alipayName' },
  { value: 'gelv', label: 'gelv.name' },
  { value: 'binance_pay', label: 'admin.settings.payment.providerBinancePay', notice: NEW_FEATURE_NOTICES.binanceUIDPayment },
  { value: 'okx_pay', label: 'admin.settings.payment.providerOKXPay', notice: NEW_FEATURE_NOTICES.okxUIDPayment },
  { value: 'bepusdt', label: 'admin.settings.payment.providerBEpusdt', notice: NEW_FEATURE_NOTICES.bepusdtPayment },
  { value: 'easypay', label: 'payment.methods.easypay', provider: 'admin.settings.payment.providerEasypay' },
  { value: 'alipay', label: 'payment.methods.alipay', provider: 'admin.settings.payment.providerAlipay' },
  { value: 'wxpay', label: 'payment.methods.wxpay', provider: 'admin.settings.payment.providerWxpay' },
  { value: 'stripe', label: 'payment.methods.stripe', provider: 'admin.settings.payment.providerStripe' },
  { value: 'airwallex', label: 'payment.methods.airwallex', provider: 'admin.settings.payment.providerAirwallex' },
  { value: 'squarespace', label: 'squarespaceProvider.name' },
]

type ProviderField = 'enabled' | 'refund_enabled' | 'allow_user_refund'
type Candidate = Pick<ProviderInstance, 'id' | 'provider_key' | 'supported_types' | 'enabled'>

function visibleMethods(provider: Candidate) {
  const { provider_key: key, supported_types: types, enabled } = provider
  if (!enabled) return []
  const supported = Array.isArray(types) ? types : []
  if (key === 'alipay' || key === 'wxpay') {
    return !supported.length || supported.some(type => normalizeVisibleMethod(type) === key) ? [key] : []
  }
  if (key !== 'easypay') return []
  return supported.map(normalizeVisibleMethod).filter(method => method === 'alipay' || method === 'wxpay')
}

export function usePaymentProviders(form: SettingsForm, active: () => boolean) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const providers = ref<ProviderInstance[]>([])
  const loading = ref(false)
  const loadFailed = ref(false)
  const updating = ref(false)
  const saving = ref(false)
  const dialog = ref<InstanceType<typeof PaymentProviderDialog> | null>(null)
  const editing = ref<ProviderInstance | null>(null)
  const showEditor = ref(false)
  const deleting = ref<Pick<ProviderInstance, 'id' | 'name'> | null>(null)
  const canManage = () => active() && form.payment_enabled
  const deletion = useConfirmedAction(() => ({ active: canManage() }))
  const busy = computed(() => loading.value || updating.value || saving.value || deletion.busy.value)

  const allPaymentTypes = computed(() => paymentTypes.map(({ value, label, notice }) => ({
    value, label: t(label), notice,
  })))
  const providerKeyOptions = computed(() => paymentTypes
    .filter(({ value }) => value !== 'gelv_alipay')
    .map(({ value, provider, label }) => ({ value, label: t(provider ?? label) })))
  const enabledProviderKeyOptions = computed(() => providerKeyOptions.value.filter(
    option => form.payment_enabled_types.includes(option.value),
  ))

  function hasConflict(candidate: Candidate): boolean {
    const methods = visibleMethods(candidate)
    if (!methods.length) return false
    for (const other of providers.value) {
      if (other.id === candidate.id) continue
      const claimed = visibleMethods(other)
      const method = methods.find(item => claimed.includes(item))
      if (method) {
        appStore.showError(t('admin.settings.payment.enableConflict', {
          method: t(`payment.methods.${method}`), provider: other.name,
        }))
        return true
      }
    }
    return false
  }

  function reportError(error: unknown) {
    appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
  }

  let disposed = false
  onScopeDispose(() => { disposed = true })
  onMounted(loadProviders)

  async function loadProviders() {
    if (disposed || loading.value) return
    loading.value = true
    try {
      const { data } = await adminAPI.payment.getProviders()
      // Empty Go slices can arrive as null. Provider cards always need an array.
      providers.value = (data ?? []).map(provider => ({
        ...provider,
        supported_types: Array.isArray(provider.supported_types) ? provider.supported_types : [],
      }))
      loadFailed.value = false
    } catch (error) {
      loadFailed.value = true
      if (!disposed) reportError(error)
    } finally {
      loading.value = false
    }
  }

  // Changing the enabled gateway types edits a draft. Do not disable live instances
  // until the settings PUT succeeds. Only failed instance writes survive a retry.
  const pendingDisables = ref(new Map<number, string>())
  const pendingNames = computed(() => providers.value.filter(provider => pendingDisables.value.has(provider.id)).map(item => item.name))
  const dirty = computed(() => pendingDisables.value.size > 0)
  const discard = () => pendingDisables.value.clear()
  function togglePaymentType(type: string) {
    if (busy.value || !canManage()) return
    const enabled = form.payment_enabled_types
    if (!enabled.includes(type)) {
      form.payment_enabled_types = [...enabled, type]
      for (const [id, key] of pendingDisables.value) if (key === type) pendingDisables.value.delete(id)
      return
    }
    if (loadFailed.value) return
    form.payment_enabled_types = enabled.filter(item => item !== type)
    for (const provider of providers.value) {
      if (provider.provider_key === type && provider.enabled) pendingDisables.value.set(provider.id, type)
    }
  }

  async function save() {
    if (!dirty.value || busy.value) return
    updating.value = true
    try {
      for (const [id, key] of pendingDisables.value) {
        const instance = providers.value.find(item => item.id === id && item.provider_key === key)
        if (instance?.enabled && !form.payment_enabled_types.includes(key)) {
          await adminAPI.payment.updateProvider(id, { enabled: false })
          instance.enabled = false
        }
        pendingDisables.value.delete(id)
      }
    } catch (error) {
      reportError(error)
    } finally {
      updating.value = false
    }
  }

  function openCreateProvider() {
    if (busy.value) return
    editing.value = null
    dialog.value?.reset(enabledProviderKeyOptions.value[0]?.value ?? 'easypay')
    showEditor.value = true
  }

  function openEditProvider(provider: ProviderInstance) {
    if (busy.value) return
    editing.value = provider
    dialog.value?.loadProvider(provider)
    showEditor.value = true
  }

  async function saveProvider(payload: Partial<ProviderInstance>) {
    if (busy.value || !showEditor.value) return
    const current = editing.value
    if (hasConflict({
      id: current?.id ?? 0,
      provider_key: payload.provider_key ?? current?.provider_key ?? '',
      supported_types: payload.supported_types ?? current?.supported_types ?? [],
      enabled: payload.enabled ?? current?.enabled ?? false,
    })) return

    saving.value = true
    try {
      if (current) await adminAPI.payment.updateProvider(current.id, payload)
      else await adminAPI.payment.createProvider(payload)
      showEditor.value = false
      await loadProviders()
    } catch (error) {
      reportError(error)
    } finally {
      saving.value = false
    }
  }

  async function updateProvider(provider: ProviderInstance, patch: Partial<ProviderInstance>) {
    if (busy.value) return
    if ((patch.enabled || patch.supported_types) && hasConflict({ ...provider, ...patch })) return
    updating.value = true
    try {
      await adminAPI.payment.updateProvider(provider.id, patch)
      await loadProviders()
    } catch (error) {
      reportError(error)
    } finally {
      updating.value = false
    }
  }

  function toggleField(provider: ProviderInstance, field: ProviderField) {
    const value = !provider[field]
    const patch = field === 'refund_enabled' && !value
      ? { refund_enabled: false, allow_user_refund: false }
      : { [field]: value }
    return updateProvider(provider, patch)
  }

  function toggleType(provider: ProviderInstance, type: string) {
    const types = provider.supported_types ?? []
    return updateProvider(provider, {
      supported_types: types.includes(type) ? types.filter(item => item !== type) : [...types, type],
    })
  }

  async function reorderProviders(updates: Pick<ProviderInstance, 'id' | 'sort_order'>[]) {
    if (busy.value) return
    updating.value = true
    try {
      // Wait for every write before reconciling even a partially successful drag.
      const results = await Promise.allSettled(updates.map(({ id, sort_order }) =>
        adminAPI.payment.updateProvider(id, { sort_order }),
      ))
      const failure = results.find(result => result.status === 'rejected')
      if (failure?.status === 'rejected') reportError(failure.reason)
      await loadProviders()
    } finally {
      updating.value = false
    }
  }

  watch(canManage, () => {
    deleting.value = null
    showEditor.value = false
  }, { flush: 'sync' })

  function confirmDeleteProvider({ id, name }: ProviderInstance) {
    if (busy.value || deleting.value || !canManage()) return
    deleting.value = { id, name }
  }

  async function deleteProvider() {
    const id = deleting.value?.id
    if (!id) return
    await deletion.run(async isCurrent => {
      try {
        await adminAPI.payment.deleteProvider(id)
        if (!isCurrent()) return
        appStore.showSuccess(t('common.deleted'))
        deleting.value = null
        await loadProviders()
      } catch (error) {
        if (isCurrent()) reportError(error)
      }
    })
  }

  return {
    providers, loading, loadFailed, busy, loadProviders, pendingNames, dirty, discard, save,
    allPaymentTypes, providerKeyOptions, enabledProviderKeyOptions, togglePaymentType,
    dialog, editing, showEditor, saving, openCreateProvider, openEditProvider, saveProvider,
    toggleField, toggleType, reorderProviders,
    deleting, deletingBusy: deletion.busy, confirmDeleteProvider, deleteProvider,
  }
}
