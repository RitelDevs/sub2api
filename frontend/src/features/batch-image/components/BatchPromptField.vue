<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const text = defineModel<string>({ required: true })
const { t } = useI18n()
const input = ref<HTMLTextAreaElement>()
defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <label class="block min-w-0">
    <span class="mb-2 block font-semibold">{{ t('batchImage.create.prompt') }}</span>
    <textarea ref="input" v-model="text" class="input min-h-28 resize-y text-base" rows="4" :placeholder="t('batchImage.create.promptPlaceholder')" />
  </label>
</template>
