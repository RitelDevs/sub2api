import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { Account, AccountPlatform, AccountType, NativeIpv6Status, Proxy } from '@/types'

export interface AccountNativeIpv6 {
  userId?: number
  currentProxyId?: number | null
  status: NativeIpv6Status | null
  allocating: boolean
  allocate: () => Promise<number | null>
}

// Keep new exits for the lifetime of the dialog, including the return from OAuth step two.
export function useAccountProxies(props: { show: boolean; proxies: Proxy[]; account?: Account | null }) {
  const auth = useAuthStore()
  const enabled = computed(() => props.show && auth.isAdmin && props.account !== null && props.account?.parent_account_id == null)
  const status = ref<NativeIpv6Status | null>(null)
  const allocated = ref<Proxy[]>([])
  const allocating = ref(false)
  let generation = 0
  let pending: Promise<void> | undefined

  async function ensureStatus(refresh = false) {
    if (!enabled.value || (status.value && !refresh)) return
    if (pending) return pending
    const current = generation
    pending = adminAPI.proxies.getNativeIpv6Status().then(result => {
      if (generation === current) status.value = result
    }).finally(() => {
      if (generation === current) pending = undefined
    })
    return pending
  }

  watch([enabled, () => props.account?.id], ([active], _, onCleanup) => {
    onCleanup(() => { generation++ })
    status.value = null
    allocated.value = []
    allocating.value = false
    pending = undefined
    // The regular proxy picker must still work if the status endpoint is unavailable.
    if (active) void ensureStatus().catch(() => {})
  }, { immediate: true })

  async function allocate() {
    if (!enabled.value || !status.value?.available || allocating.value) return null
    const current = generation
    allocating.value = true
    try {
      const proxy = await adminAPI.proxies.allocateNativeIpv6()
      if (generation !== current) return null
      if (!allocated.value.some(item => item.id === proxy.id)) allocated.value.unshift(proxy)
      return proxy.id
    } catch (error) {
      if (generation !== current) return null
      throw error
    } finally {
      if (generation === current) allocating.value = false
    }
  }

  const proxyOptions = computed(() => {
    const own = props.account?.proxy
    const additions = allocated.value.filter(p => !props.proxies.some(item => item.id === p.id))
    if (own?.protocol === 'ipv6' && own.id === props.account?.proxy_id && !props.proxies.some(p => p.id === own.id)) {
      additions.push(own)
    }
    return additions.length ? [...additions, ...props.proxies] : props.proxies
  })
  const nativeIpv6 = computed<AccountNativeIpv6 | undefined>(() => enabled.value ? {
    userId: auth.user?.id,
    currentProxyId: props.account?.proxy_id,
    status: status.value,
    allocating: allocating.value,
    allocate
  } : undefined)

  return { proxyOptions, nativeIpv6, ensureStatus }
}

// New OAuth accounts need the same exit before login, at exchange and when saved.
// API key creation leaves the automatic assignment to the server.
export function useCreateAccountProxies(
  props: { show: boolean; proxies: Proxy[] },
  form: { platform: AccountPlatform; type: AccountType; proxy_id: number | null },
  mode: Ref<'single' | 'request'>,
  authorizing: () => boolean
) {
  const { t } = useI18n()
  const app = useAppStore()
  const { proxyOptions, nativeIpv6, ensureStatus } = useAccountProxies(props)
  const requestMode = computed(() => form.platform === 'openai' && form.type === 'oauth' && mode.value === 'request')
  const autoAssignIpv6 = computed(() => {
    const status = nativeIpv6.value?.status
    return !!status?.configured && status.auto_assign && form.type !== 'gateway' && !requestMode.value &&
      !(form.type === 'oauth' && status.static_pool_platform === form.platform)
  })
  watch(autoAssignIpv6, enabled => {
    if (!enabled && form.proxy_id === 0) form.proxy_id = null
  })

  const preparing = ref(false)
  const proxyError = ref('')
  let attempt = 0
  watch([() => props.show, authorizing, () => form.platform, () => form.type, mode], (_, __, cleanup) => {
    cleanup(() => { attempt++ })
    preparing.value = false
    proxyError.value = ''
  }, { immediate: true, flush: 'sync' })

  async function prepareOAuthProxy() {
    if (!nativeIpv6.value || requestMode.value || form.proxy_id !== null) return true
    if (preparing.value || nativeIpv6.value.allocating || !authorizing()) return false
    const current = ++attempt
    const retry = !!proxyError.value
    preparing.value = true
    proxyError.value = ''
    try {
      await ensureStatus(retry)
      if (current !== attempt || !nativeIpv6.value) return false
      const status = nativeIpv6.value.status
      if (!status) throw new Error(t('admin.proxies.nativeIpv6.loadFailed'))
      if (!autoAssignIpv6.value) return true
      if (!status.available) throw new Error(status.error || t('admin.proxies.nativeIpv6.unavailable'))
      const id = await nativeIpv6.value.allocate()
      if (current !== attempt || id === null) return false
      form.proxy_id = id
      return true
    } catch (error) {
      if (current === attempt) {
        const key = nativeIpv6.value?.status ? 'allocateFailed' : 'loadFailed'
        proxyError.value = extractApiErrorMessage(error, t(`admin.proxies.nativeIpv6.${key}`))
        app.showError(proxyError.value)
      }
      return false
    } finally {
      if (current === attempt) preparing.value = false
    }
  }

  return { proxyOptions, nativeIpv6, autoAssignIpv6, preparing, proxyError, prepareOAuthProxy }
}
