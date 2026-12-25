<template>
  <div class="space-y-5">
    <div>
      <label class="input-label" :for="inputId">{{ t('admin.proxies.batchInput') }}</label>
      <textarea
        :id="inputId"
        v-model="input"
        rows="10"
        class="input w-full font-mono" spellcheck="false" autocomplete="off"
        :placeholder="t('admin.proxies.batchInputPlaceholder')"
        :aria-describedby="`${inputId}-hint`"
      ></textarea>
      <p :id="`${inputId}-hint`" class="input-hint mt-2">{{ t('admin.proxies.batchInputHint') }}</p>
    </div>

    <div v-if="result.valid || result.invalid" class="rounded-[18px] bg-surface-2 p-4" aria-live="polite">
      <div class="flex flex-wrap items-center gap-4 text-sm">
        <div class="flex items-center gap-1.5">
          <Icon name="checkCircle" size="sm" :stroke-width="2" class="text-[var(--ritel-primary)]" />
          <span class="text-ink">{{ t('admin.proxies.parsedCount', { count: result.valid }) }}</span>
        </div>
        <div v-if="result.invalid > 0" class="flex items-center gap-1.5">
          <Icon name="exclamationCircle" size="sm" :stroke-width="2" class="text-[var(--ritel-gold-deep)]" />
          <span class="text-[var(--ritel-gold-deep)]">{{ t('admin.proxies.invalidCount', { count: result.invalid }) }}</span>
        </div>
        <div v-if="result.duplicate > 0" class="flex items-center gap-1.5">
          <Icon name="copy" size="sm" class="text-ink-muted" />
          <span class="text-ink-muted">{{ t('admin.proxies.duplicateCount', { count: result.duplicate }) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { parseProxyBatchInput } from './proxyUrl'

const input = defineModel<string>({ required: true })
const { t } = useI18n()
const inputId = `proxy-batch-${useId()}`
defineProps<{ result: ReturnType<typeof parseProxyBatchInput> }>()
</script>
