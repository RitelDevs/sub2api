<template>
  <div>
    <span class="input-label">{{ t('admin.accounts.cnProviders.apiProtocol.title') }}</span>
    <SegmentedControl v-model="protocol" :label="t('admin.accounts.cnProviders.apiProtocol.title')" :options="options" />
    <p class="input-hint">{{ t(`admin.accounts.cnProviders.apiProtocol.${description}Desc`) }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { CnApiProtocol } from './credentialsBuilder'
import type { nativeEndpoints } from './providerRouting'

const props = defineProps<{ endpoints: ReturnType<typeof nativeEndpoints> }>()
const protocol = defineModel<CnApiProtocol>({ required: true })
const { t } = useI18n()
const options = computed(() => [
  { value: 'adaptive' as const, label: t('admin.accounts.cnProviders.apiProtocol.adaptive') },
  ...props.endpoints.map(({ value, labelKey }) => ({ value, label: t(`admin.accounts.cnProviders.apiProtocol.${labelKey}`) }))
])
const description = computed(() => protocol.value === 'adaptive' ? 'adaptive'
  : props.endpoints.find(item => item.value === protocol.value)?.labelKey ?? 'chatCompletions')
</script>
