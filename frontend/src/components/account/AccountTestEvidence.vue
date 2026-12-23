<template>
  <dl class="space-y-1 rounded-[18px] p-3 text-xs bg-surface-2" data-testid="upstream-evidence">
    <div class="flex gap-2"><dt>HTTP</dt><dd class="font-mono">{{ evidence.status }}</dd></div>
    <div v-if="evidence.model" class="flex gap-2"><dt>Model</dt><dd class="font-mono">{{ evidence.model }}</dd></div>
    <div v-if="evidence.requestId" class="flex gap-2 break-all"><dt>Request ID</dt><dd class="font-mono">{{ evidence.requestId }}</dd></div>
    <div v-if="evidence.errorCode" class="flex gap-2 break-all"><dt>Error code</dt><dd class="font-mono">{{ evidence.errorCode }}</dd></div>
  </dl>
</template>
<script setup lang="ts">
import type { AccountTestUpstreamEvidence } from '@/types/accountTestEvidence'
defineProps<{ evidence: AccountTestUpstreamEvidence }>()
</script>
