<template>
  <button
    type="button" class="btn btn-secondary btn-icon refresh-button"
    :title="text" :aria-label="text" :aria-busy="spinning || undefined"
  >
    <Icon name="refresh" size="sm" :class="{ 'motion-safe:animate-spin': spinning }" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

/** 全站唯一的刷新按钮。刷新是辅助操作，始终是中性的图标钮，不做主按钮。 */
const props = defineProps<{ label?: string; spinning?: boolean }>()
const { t } = useI18n()
const text = computed(() => props.label || t('common.refresh'))
</script>
