<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/common/StatusBadge.vue'
import type { StateProbeVerdict } from '@/utils/intelligenceTest'

const props = defineProps<{ verdict?: StateProbeVerdict | null; status?: string }>()
const { t } = useI18n()
const states = {
  healthy: ['success', 'probe.verdictHealthy'],
  degraded: ['danger', 'probe.verdictDegraded'],
  inconclusive: ['neutral', 'probe.verdictInconclusive'],
  running: ['warning', 'runningShort'],
  success: ['success', 'success'],
  error: ['danger', 'failed']
} as const
const state = computed(() => props.verdict ?? (props.status === 'running' || props.status === 'success' ? props.status : 'error'))
</script>

<template>
  <StatusBadge :status="state" :tone="states[state][0]" :label="t(`admin.accounts.pelicanTest.${states[state][1]}`)" />
</template>
