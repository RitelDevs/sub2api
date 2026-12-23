<template>
  <nav :aria-label="t(ADMIN_LINKS.securityAudit.label)" class="button-group mb-4 flex-wrap">
    <RouterLink
      v-for="item in items"
      :key="item.path"
      :to="item.path"
      :aria-current="active === item.path ? 'page' : undefined"
    >
      {{ t(item.label) }}
    </RouterLink>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ADMIN_LINKS, securityAuditItems } from '@/navigation/adminNavigation'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'

defineProps<{ active: string }>()
const { t } = useI18n()
const items = computed(() => securityAuditItems(isFeatureFlagEnabled(FeatureFlags.riskControl)))
</script>
