<template>
  <NewFeatureBadge v-if="auth.isAdmin" :notice-id="NEW_FEATURE_NOTICES.apiKeyDailyQuota" :user-id="auth.user?.id" />
</template>

<script setup lang="ts">
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>
