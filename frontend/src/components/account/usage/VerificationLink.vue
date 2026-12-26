<template>
  <div class="flex flex-wrap items-center gap-x-2">
    <a
      :href="url"
      target="_blank"
      rel="noopener noreferrer"
      class="theme-action-link inline-flex min-h-11 items-center hover:underline md:min-h-6"
      :title="t('admin.accounts.openVerification')"
    >{{ t('admin.accounts.openVerification') }}</a>
    <button
      type="button"
      class="min-h-11 text-ink-muted hover:text-ink md:min-h-6"
      :title="t('admin.accounts.copyLink')"
      @click="copyToClipboard(url, t('admin.accounts.linkCopied'))"
    >{{ t(copied ? 'admin.accounts.linkCopied' : 'admin.accounts.copyLink') }}</button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'

defineProps<{ url: string }>()
const { t } = useI18n()
const { copied, copyToClipboard } = useClipboard()
</script>
