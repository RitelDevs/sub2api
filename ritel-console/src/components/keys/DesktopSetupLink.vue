<template>
  <div class="grid min-w-0 justify-items-start gap-2">
    <button type="button" class="btn" :class="secondary ? 'btn-secondary' : 'btn-primary'" data-testid="copy-desktop-link" @click="copyToClipboard(link)">
      <Icon :name="copied ? 'check' : 'link'" size="sm" aria-hidden="true" />{{ copied ? t('keys.useKeyModal.copied') : kc.desktopLink }}
    </button>
    <p class="text-sm text-ink-muted">{{ kc.desktopHint }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useKeyConnectionCopy } from './keyConnectionCopy'

defineProps<{ link: string; secondary?: boolean }>()
const { t } = useI18n()
const { copyToClipboard, copied } = useClipboard()
const kc = useKeyConnectionCopy()
</script>
