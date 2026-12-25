<template>
  <button type="button" class="btn btn-ghost btn-sm btn-icon model-copy text-ink-muted"
    :aria-label="label" :title="label" @click.stop="copyToClipboard(name)"
  >
    <Icon :name="copied ? 'check' : 'copy'" size="md" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'

const props = defineProps<{ name: string }>()
const { t } = useI18n()
const label = computed(() => t('modelPlaza.table.copyModelId', { model: props.name }))
const { copied, copyToClipboard } = useClipboard()
</script>

<style scoped>
.model-copy { position: relative; flex: none; padding-inline: 8px; }
</style>
