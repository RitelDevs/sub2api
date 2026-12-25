<template>
  <span class="copyable">
    <span class="copyable-text" :title="value || undefined">{{ value || '—' }}</span>
    <button v-if="value" type="button" class="copyable-button" :title="t('common.copy')" :aria-label="`${t('common.copy')} ${value}`" @click.stop="copy">
      <Icon :name="copied ? 'check' : 'copy'" size="xs" />
    </button>
  </span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'

/** 可复制的短文本：单行省略，指向时出现复制图标。 */
const props = defineProps<{ value?: string | null }>()
const { t } = useI18n()
const { copied, copyToClipboard } = useClipboard()
function copy() { if (props.value) void copyToClipboard(props.value) }
</script>

<style scoped>
.copyable { display: inline-flex; min-width: 0; max-width: 100%; align-items: center; gap: 4px; }
.copyable-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.copyable-button { display: inline-grid; flex: none; width: 28px; height: 28px; place-items: center; border-radius: 14px; color: var(--ritel-muted); opacity: 0; transition: opacity var(--ritel-duration-fx), background-color var(--ritel-duration-fx); }
.copyable:hover .copyable-button, .copyable-button:focus-visible { opacity: 1; }
.copyable-button:hover { background: var(--ritel-surface-4); color: var(--ritel-fg); }
@media (hover: none) { .copyable-button { opacity: 1; } }
</style>
