<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :spinning="records?.busy" :disabled="records?.busy" @click="records?.refresh()" />
    </template>
    <SecurityRecords :key="auth.user?.id" ref="records" :heading="false" />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import AppLayout from '@/components/layout/AppLayout.vue'
import SecurityRecords from './SecurityRecords.vue'

const auth = useAuthStore()
const records = ref<InstanceType<typeof SecurityRecords> | null>(null)
</script>
