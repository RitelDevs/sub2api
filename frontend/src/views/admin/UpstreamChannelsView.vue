<template>
  <AppLayout>
    <template #actions>
      <RouterLink class="btn btn-secondary" to="/admin/accounts">{{ t('upstreamEntities.accountManagement') }}</RouterLink>
      <RouterLink class="btn btn-tonal" to="/admin/profit-operations">{{ t('profitOps.title') }}</RouterLink>
    </template>
    <UpstreamChannelManager expanded />
  </AppLayout>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import UpstreamChannelManager from '@/components/admin/operations/UpstreamChannelManager.vue'
const { t } = useI18n()
</script>
