<template>
  <SwitchField
    v-model="value" class="rounded-[18px] bg-surface-2 p-4"
    :label="t(`admin.riskControl.${field}`)" :hint="t(`admin.riskControl.${field}Hint`)"
  />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SwitchField from '@/components/common/SwitchField.vue'

defineProps<{ field: 'enabled' | 'preHashCheck' | 'emailOnHit' | 'autoBan' | 'cyberPolicyExcludeBan' | 'recordNonHits' }>()
const value = defineModel<boolean>({ required: true })
const { t } = useI18n()
</script>
