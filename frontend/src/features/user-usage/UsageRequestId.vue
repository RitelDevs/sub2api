<template>
  <div class="usage-reference">
    <div class="min-w-0">
      <span class="text-sm text-ink-muted">{{ label }}</span>
      <code :data-testid="gateway ? 'error-request-id' : 'usage-request-id'">{{ requestId || `#${recordId}` }}</code>
    </div>
    <button v-if="requestId" type="button" class="btn btn-icon btn-ghost" :aria-label="`${t('common.copy')} · ${label}`"
      :data-testid="gateway ? 'copy-error-request-id' : 'copy-usage-request-id'" @click="copyToClipboard(requestId)">
      <Icon :name="copied ? 'check' : 'copy'" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'

const props = defineProps<{ requestId?: string; recordId: number; gateway?: boolean }>()
const { t } = useI18n()
const { copied, copyToClipboard } = useClipboard()
const label = computed(() => props.requestId
  ? t(props.gateway ? 'usage.troubleshooting.gatewayRequestId' : 'usage.troubleshooting.requestId')
  : t(props.gateway ? 'usage.troubleshooting.noRequestId' : 'usage.personal.recordId'))
</script>

<style scoped>
.usage-reference { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.usage-reference code { display: block; font-size: .875rem; overflow-wrap: anywhere; user-select: all; }
.usage-reference button { flex: none; }
</style>
