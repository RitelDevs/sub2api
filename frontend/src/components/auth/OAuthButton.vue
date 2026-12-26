<template>
  <button type="button" class="btn btn-secondary w-full" :disabled="disabled" :aria-label="compact ? label : undefined">
    <ProviderMark :id="provider" :name="name" />
    <span class="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{{ compact ? name : label }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserAuthProvider } from '@/types'
import ProviderMark from './ProviderMark.vue'

const props = defineProps<{ provider: UserAuthProvider; name: string; disabled?: boolean; compact?: boolean }>()
const { t } = useI18n()
const label = computed(() => t('auth.oidc.signIn', { providerName: props.name }))
</script>
