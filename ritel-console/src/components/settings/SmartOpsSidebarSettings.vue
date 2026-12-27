<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { SystemSettings } from '@/api/admin/settings'
import AppHeading from '@/components/common/AppHeading.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import Icon from '@/components/icons/Icon.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { ADMIN_SIDEBAR_ITEMS, SMART_OPS_MENU_ITEMS, USER_SIDEBAR_ITEMS } from '@/constants/smartOpsMenu'
import SettingsSection from '@/features/admin-settings/SettingsSection.vue'
import { useAppStore, useAuthStore } from '@/stores'
import { settingsLocation } from '@/utils/settingsSearch'

type FeatureSettings = Pick<SystemSettings, 'catfk_enabled' | 'affiliate_enabled' | 'agent_reseller_enabled'
  | 'support_ticket_enabled' | 'channel_monitor_enabled' | 'available_channels_enabled' | 'payment_enabled'
  | 'subscription_enabled' | 'plugin_management_enabled' | 'risk_control_enabled' | 'request_capture_enabled'>
const props = defineProps<{ settings: FeatureSettings }>()
const smartOps = defineModel<string[]>({ required: true })
const hidden = defineModel<string[]>('hidden', { required: true })
const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const key = 'admin.settings.features.smartOpsSidebar'
const groups = [
  { title: 'user', items: USER_SIDEBAR_ITEMS },
  { title: 'admin', items: ADMIN_SIDEBAR_ITEMS },
] as const
const smartPaths = new Set<string>(SMART_OPS_MENU_ITEMS.map(item => item.path))
const visibleCount = computed(() => SMART_OPS_MENU_ITEMS.filter(item => !smartOps.value.includes(item.path)).length)
const toggleId = (path: string) => `smart-ops-sidebar-${path.split('/').pop()}`
function setVisible(items: string[], path: string, visible: boolean) {
  return visible ? items.filter(item => item !== path) : [...new Set([...items, path])]
}
function setAllVisible(visible: boolean) {
  const otherPaths = smartOps.value.filter(path => !smartPaths.has(path))
  smartOps.value = visible ? otherPaths : [...otherPaths, ...smartPaths]
}

// Keep the section anchor as a fallback if the target field is not rendered.
function settingsLink(section: string, field?: string) {
  const hash = `#settings-section-${section}`
  const { tab } = settingsLocation(undefined, hash)
  return `/admin/settings?tab=${tab}${field ? `&field=${field}` : ''}${hash}`
}
const linked = computed(() => {
  const s = props.settings
  const site = appStore.cachedPublicSettings
  const affiliateField = s.agent_reseller_enabled && !s.affiliate_enabled ? 'features.affiliate.agentReseller' : 'features.affiliate.enabled'
  return [
    { label: 'billing.catfk.title', enabled: s.catfk_enabled, to: settingsLink('payment-catfk', 'payment.catfkEnabled') },
    { label: 'nav.pelicanShowcase', enabled: site?.pelican_showcase_enabled, to: '/admin/pelican-tests', external: true },
    { label: 'nav.affiliate', enabled: s.affiliate_enabled || s.agent_reseller_enabled, to: settingsLink('features-affiliate', affiliateField) },
    { label: 'nav.supportTickets', enabled: s.support_ticket_enabled, to: settingsLink('features-support-tickets', 'features.supportTickets.enabled') },
    { label: 'nav.availableChannels', enabled: s.available_channels_enabled, to: settingsLink('features-available-channels', 'features.availableChannels.enabled') },
    { label: 'nav.channelStatus', enabled: s.channel_monitor_enabled, to: settingsLink('features-channel-monitor', 'features.channelMonitor.enabled') },
    { label: 'admin.settings.payment.title', enabled: s.payment_enabled, to: settingsLink('payment', 'payment.enabled') },
    { label: 'nav.mySubscriptions', enabled: s.subscription_enabled, to: settingsLink('features-site-billing-mode') },
    { label: 'nav.plugins', enabled: s.plugin_management_enabled, to: settingsLink('features-plugin-management', 'features.pluginManagement.enabled') },
    { label: 'admin.settings.features.riskControl.title', enabled: s.risk_control_enabled, to: settingsLink('features-risk-control', 'features.riskControl.enabled') },
    { label: 'admin.requestCapture.title', enabled: s.request_capture_enabled, to: settingsLink('request-capture', 'admin.requestCapture.enabled') },
    { label: 'lottery.title', enabled: site?.lottery_enabled, to: '/admin/lottery', external: true },
    { label: 'teams.title', enabled: site?.teams_enabled, to: '/admin/collaboration', external: true },
    { label: 'companySites.title', enabled: site?.subsites_enabled, to: '/admin/collaboration', external: true },
  ]
})
</script>

<template>
  <SettingsSection
    anchor="settings-section-smart-ops-sidebar" data-testid="smart-ops-sidebar-settings"
    :title="t(`${key}.title`)" :description="t(`${key}.description`)"
    :link="{ to: settingsLink('custom-menu'), label: t('admin.settings.customMenu.title') }"
  >
    <template #badge>
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.sidebarVisibility" :user-id="authStore.user?.id" />
    </template>
    <div class="grid gap-x-8 gap-y-5 md:grid-cols-2">
      <div v-for="group in groups" :key="group.title">
        <AppHeading as="h3" variant="subsection" class="mb-2">{{ t(`${key}.${group.title}`) }}</AppHeading>
        <SwitchField
          v-for="item in group.items" :id="toggleId(item.path)" :key="item.path"
          :label="t(item.label)" :model-value="!hidden.includes(item.path)"
          @update:model-value="hidden = setVisible(hidden, item.path, $event)"
        />
      </div>
    </div>
    <details>
      <summary class="flex flex-wrap items-center gap-2 py-3 font-medium">
        {{ t('accountOps.smartTitle') }}
        <span class="ml-auto text-sm font-normal text-ink-muted" aria-live="polite">
          {{ t(`${key}.count`, { visible: visibleCount, total: SMART_OPS_MENU_ITEMS.length }) }}
        </span>
      </summary>
      <div class="my-3 flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-ink-muted">{{ t(`${key}.hint`) }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-secondary" @click="setAllVisible(true)">{{ t(`${key}.showAll`) }}</button>
          <button type="button" class="btn btn-secondary" @click="setAllVisible(false)">{{ t(`${key}.hideAll`) }}</button>
        </div>
      </div>
      <div class="grid gap-x-8 md:grid-cols-2">
        <SwitchField
          v-for="item in SMART_OPS_MENU_ITEMS" :id="toggleId(item.path)" :key="item.path"
          :label="t(item.label)" :model-value="!smartOps.includes(item.path)"
          @update:model-value="smartOps = setVisible(smartOps, item.path, $event)"
        />
      </div>
    </details>
    <details>
      <summary class="py-3 font-medium">{{ t(`${key}.linked`) }}</summary>
      <p class="input-hint">{{ t(`${key}.linkedHint`) }}</p>
      <ul class="grid gap-x-8 2xl:grid-cols-2">
        <li v-for="item in linked" :key="item.label" class="flex min-h-11 flex-wrap items-center gap-x-3 text-sm">
          <span>{{ t(item.label) }}</span>
          <StatusBadge class="ml-auto" :status="item.enabled ? 'active' : 'inactive'" :tone="item.enabled ? 'success' : 'neutral'"
            :label="t(item.enabled == null ? 'common.unknown' : item.enabled ? 'common.enabled' : `${key}.off`)" />
          <RouterLink
            :to="item.to" :target="item.external ? '_blank' : undefined" rel="noopener"
            class="inline-flex min-h-11 items-center gap-1 font-medium text-[var(--ritel-primary)] hover:underline"
            :aria-label="t(`${key}.configure`) + ' · ' + t(item.label)"
          >
            {{ t(`${key}.configure`) }}
            <Icon :name="item.external ? 'externalLink' : 'arrowRight'" size="xs" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>
    </details>
  </SettingsSection>
</template>
