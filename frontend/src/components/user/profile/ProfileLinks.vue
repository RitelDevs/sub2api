<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useConsoleNav } from '@/navigation/useConsoleNavSource'

defineProps<{ actions?: boolean; contact?: string }>()
const { t } = useI18n()
const { sections, activeLocation } = useConsoleNav()
const available = (path: string) => sections.value.some(section =>
  section !== activeLocation.value?.section && section.tabs.some(tab => tab.path === path)
)
</script>

<template>
  <template v-if="actions">
    <RouterLink v-if="available('/settings/app-grants')" to="/settings/app-grants" class="btn btn-tonal">
      <Icon name="grid" size="sm" aria-hidden="true" />{{ t('apps.grants') }}
    </RouterLink>
    <RouterLink v-if="available('/security-records')" to="/security-records" class="btn btn-secondary">
      <Icon name="clock" size="sm" aria-hidden="true" />{{ t('securityRecords.title') }}
    </RouterLink>
  </template>
  <div v-else-if="available('/coupons') || contact" class="extras">
    <RouterLink v-if="available('/coupons')" to="/coupons" class="btn btn-ghost">
      <Icon name="gift" size="md" aria-hidden="true" />{{ t('coupon.title') }}
    </RouterLink>
    <div v-if="contact" class="flex min-w-0 flex-wrap items-center gap-x-3 px-3.5 py-2">
      <Icon name="chat" size="md" aria-hidden="true" /><strong>{{ t('common.contactSupport') }}</strong>
      <span class="select-all text-ink-muted [overflow-wrap:anywhere]">{{ contact }}</span>
    </div>
  </div>
</template>

<style scoped>
.extras { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; }
</style>
