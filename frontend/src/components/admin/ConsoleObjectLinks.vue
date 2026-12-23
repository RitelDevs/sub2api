<template>
  <nav class="flex flex-wrap items-center gap-2" :aria-label="contextLabel">
    <span v-if="context" class="text-sm font-medium">{{ contextLabel }}</span>
    <RouterLink
      v-for="link in links"
      :key="link.path"
      :to="{ path: link.path, query: { [scopeKey]: id } }"
      class="btn btn-secondary text-sm"
      @click="$emit('navigate')"
    >{{ t(link.label) }}</RouterLink>
    <RouterLink
      v-if="auth.isAdmin && kind === 'account' && proxyId"
      :to="{ path: ADMIN_LINKS.proxies.path, query: { proxy_id: proxyId } }"
      class="btn btn-secondary text-sm"
      @click="$emit('navigate')"
    >{{ t(ADMIN_LINKS.proxies.label) }}</RouterLink>
    <button v-if="context" type="button" class="btn btn-secondary text-sm" @click="clearContext">{{ t('common.clear') }}</button>
  </nav>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useMerchantTestPaymentAccess } from '@/composables/useMerchantTestPaymentAccess'
import { SMART_OPS } from '@/constants/smartOpsMenu'
import { ADMIN_LINKS, adminOrdersAvailable } from '@/navigation/adminNavigation'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'

const props = defineProps<{ kind: 'user' | 'account'; id: number; proxyId?: number | null; context?: boolean }>()
defineEmits<{ navigate: [] }>()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const app = useAppStore()
const settings = useAdminSettingsStore()
const { merchantTestPaymentAccess } = useMerchantTestPaymentAccess()

const contextLabel = computed(() => `${t(props.kind === 'user' ? 'admin.users.columns.user' : 'priorityScheduling.account')} #${props.id}`)
const scopeKey = computed(() => props.kind === 'user' ? 'user_id' : 'account_id')
const paymentAvailable = computed(() => adminOrdersAvailable(
  app.cachedPublicSettings?.payment_enabled, settings.paymentEnabled, merchantTestPaymentAccess.value,
))

const links = computed(() => {
  if (!auth.isAdmin) return []
  const scopedLinks = props.kind === 'user'
    ? [
        ...(!auth.isSimpleMode && isFeatureFlagEnabled(FeatureFlags.subscription) ? [ADMIN_LINKS.subscriptions] : []),
        // The user shortcut keeps its own label and remains available in simple mode.
        ...(paymentAvailable.value ? [{ path: ADMIN_LINKS.orders.path, label: 'payment.admin.orders' }] : []),
      ]
    : [SMART_OPS.accountQuality, SMART_OPS.priorityScheduling, SMART_OPS.accountOps]
  return [ADMIN_LINKS.usage, ...scopedLinks].filter(item => item.path !== route?.path)
})

function clearContext() {
  const query = { ...route.query }
  delete query[scopeKey.value]
  void router.replace({ path: route.path, query, hash: route.hash })
}
</script>
