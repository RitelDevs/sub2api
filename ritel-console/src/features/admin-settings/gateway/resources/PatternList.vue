<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

const patterns = defineModel<string[]>()
defineProps<{ label: string; placeholder: string; addLabel: string }>()
const { t } = useI18n()
</script>

<template>
  <div class="space-y-2">
    <div>
      <p class="font-medium text-ink">{{ t(label) }}</p>
      <p class="text-sm text-ink-muted">{{ t(`${label}Hint`) }}</p>
    </div>
    <div v-for="(_, index) in patterns" :key="index" class="flex items-center gap-2">
      <input
        v-model="patterns![index]"
        type="text"
        class="input min-w-0 flex-1"
        :aria-label="`${t(label)} ${index + 1}`"
        :placeholder="t(placeholder)"
      />
      <button
        type="button"
        class="btn btn-ghost btn-icon btn-sm"
        :aria-label="t('consoleFields.remove')"
        @click="patterns?.splice(index, 1)"
      >
        <Icon name="x" size="sm" />
      </button>
    </div>
    <button type="button" class="btn btn-ghost btn-sm" @click="patterns = [...(patterns ?? []), '']">
      <Icon name="plus" size="sm" />{{ t(addLabel) }}
    </button>
  </div>
</template>
