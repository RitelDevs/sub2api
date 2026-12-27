<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const rate = defineModel<number | null>({ required: true })
defineProps<{ groupName: string; defaultRate: number }>()

function update(event: Event) {
  const input = event.target as HTMLInputElement
  rate.value = input.value === '' ? null : input.valueAsNumber
}
</script>

<template>
  <label class="flex w-full flex-wrap items-center justify-end gap-3 text-sm font-medium text-ink-muted sm:w-auto">
    <span>{{ t('admin.users.customRate') }}<span class="sr-only"> · {{ groupName }}</span></span>
    <input type="number" min="0" step="0.0001" class="input w-24" :placeholder="String(defaultRate)"
      :value="rate ?? ''" @input="update" />
  </label>
</template>
