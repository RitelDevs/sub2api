<template>
  <AdminUsageView v-if="authStore.isObserver" observer-mode />
  <UserUsageView v-else :key="authStore.user?.id" />
</template>

<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { defineAsyncComponent } from 'vue'
import UserUsageView from '@/views/user/UsageView.vue'
const AdminUsageView = defineAsyncComponent(() => import('@/views/admin/UsageView.vue'))

const authStore = useAuthStore()
</script>
