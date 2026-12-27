<template>
  <PublicHeader>
    <template #action>
      <RouterLink v-if="isAuthenticated" :to="backTarget" class="btn btn-primary">{{ t('modelPlaza.nav.backToDashboard') }}</RouterLink>
      <RouterLink v-else :to="loginTarget" class="btn btn-primary">{{ t('modelPlaza.nav.login') }}</RouterLink>
    </template>
  </PublicHeader>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import PublicHeader from '@/components/layout/PublicHeader.vue'

defineProps<{ loginTarget: RouteLocationRaw }>()
const { t } = useI18n()
const authStore = useAuthStore()
const isAuthenticated = computed(() => authStore.isAuthenticated)
const backTarget = computed(() => (authStore.isAdmin ? '/admin/dashboard' : '/dashboard'))
</script>
