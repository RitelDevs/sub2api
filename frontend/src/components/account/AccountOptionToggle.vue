<template>
  <SwitchField v-model="enabled" :label="label" :hint="t(`${labelKey}Desc`)"
    :label-id="labelId" :data-testid="testId" :disabled="disabled">
    <slot />
  </SwitchField>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ labelKey: string; labelId?: string; testId?: string; disabled?: boolean }>()
const enabled = defineModel<boolean>({ required: true })
const { t } = useI18n()
const label = computed(() => t(props.labelKey))
</script>
