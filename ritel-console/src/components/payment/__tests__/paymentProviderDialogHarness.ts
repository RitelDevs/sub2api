import { mount } from '@vue/test-utils'
import { h, ref } from 'vue'
import PaymentProviderDialog from '../PaymentProviderDialog.vue'
import { PROVIDER_SUPPORTED_TYPES } from '../providerConfig'
import type { ProviderInstance } from '@/types/payment'

export function providerFactory(overrides: Partial<ProviderInstance> = {}): ProviderInstance {
  return {
    id: 1, provider_key: 'airwallex', name: 'Airwallex', config: {},
    supported_types: ['airwallex'], enabled: true, payment_mode: '',
    refund_enabled: false, allow_user_refund: false, limits: '', sort_order: 0,
    ...overrides,
  }
}

// Open via the same parent ref and prop sequence as usePaymentProviders.
export function mountDialog(options: { editing?: ProviderInstance; defaultKey?: string; globalFeeRate?: number } = {}) {
  const editor = ref<InstanceType<typeof PaymentProviderDialog> | null>(null)
  const editing = ref<ProviderInstance | null>(null)
  const saving = ref(false)
  const show = ref(false)
  const keys = Object.keys(PROVIDER_SUPPORTED_TYPES).map(value => ({ value, label: value }))
  const host = mount({
    setup: () => () => h(PaymentProviderDialog, {
      ref: editor, show: show.value, saving: saving.value, editing: editing.value,
      globalFeeRate: options.globalFeeRate,
      allKeyOptions: keys,
      enabledKeyOptions: keys.filter(option => option.value !== 'stripe'),
      allPaymentTypes: [{ value: 'alipay', label: 'Alipay' }, { value: 'wxpay', label: 'WeChat Pay' }],
      redirectLabel: 'Redirect',
      onClose: () => { show.value = false },
    }),
  }, { global: { stubs: {
    BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
  } } })

  function reset(key: string) {
    editing.value = null
    editor.value!.reset(key)
    show.value = true
  }
  function loadProvider(provider: ProviderInstance) {
    editing.value = provider
    editor.value!.loadProvider(provider)
    show.value = true
  }
  if (options.editing) loadProvider(options.editing)
  else reset(options.defaultKey ?? 'easypay')
  return { wrapper: host.getComponent(PaymentProviderDialog), reset, loadProvider, saving }
}
