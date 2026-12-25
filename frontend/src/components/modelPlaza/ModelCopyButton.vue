<template>
  <button type="button" class="btn btn-ghost btn-sm model-copy" :class="{ 'btn-icon': compact }"
    :aria-label="label" :title="label" @click.stop="copyToClipboard(name)"
  >
    <Icon :name="copied ? 'check' : 'copy'" size="sm" aria-hidden="true" />
    <span v-if="!compact">{{ text('copy') }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useModelText } from './useModelText'

const props = defineProps<{ name: string; compact?: boolean }>()
const { t } = useI18n()
const text = useModelText()
const label = computed(() => t('modelPlaza.table.copyModelId', { model: props.name }))
const { copied, copyToClipboard } = useClipboard()
</script>

<style scoped>
.model-copy { position: relative; flex: none; padding-inline: 8px; }
</style>
