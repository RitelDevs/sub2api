<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ state: boolean | 'mixed'; disabled?: boolean }>()
defineEmits<{ toggle: [selected: boolean] }>()
const { t } = useI18n()
</script>

<template>
  <label class="-my-2 inline-flex w-7 shrink-0 items-center justify-center" :title="t('common.selectAll')" @click.stop>
    <input
      type="checkbox" data-test="select-all" :disabled="disabled" :aria-label="t('common.selectAll')"
      :checked="state === true" :indeterminate="state === 'mixed'" :aria-checked="state"
      @click="$emit('toggle', state !== true)"
    />
  </label>
</template>
