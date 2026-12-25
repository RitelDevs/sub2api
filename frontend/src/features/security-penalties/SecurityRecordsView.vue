<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :disabled="records?.busy" @click="records?.refresh()" />
    </template>
    <SecurityRecords ref="records" :heading="false" />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { ref } from 'vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import SecurityRecords from './SecurityRecords.vue'

const records = ref<InstanceType<typeof SecurityRecords> | null>(null)
</script>
