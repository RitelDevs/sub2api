<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { FilterEditor } from './useSecurityFilters'

const props = defineProps<{ editor: FilterEditor; kind: 'email' | 'headers' }>()
const editor = props.editor
const headers = props.kind === 'headers'
const { t } = useI18n()
const scope = useId()
const labelId = `field-${scope}-17`
const inputId = headers ? 'forwarded-client-ip-headers' : `${labelId}-input`

function normalizeInput(event: Event) {
  if (!editor.normalizeDraft || (event as InputEvent).isComposing) return
  const input = event.target as HTMLInputElement
  const normalized = editor.normalizeDraft(input.value)
  if (input.value !== normalized) input.value = normalized
  editor.draft = normalized
}
</script>

<template>
  <div>
    <label :id="headers ? undefined : labelId" :for="inputId" class="font-medium text-ink">
      {{ headers ? t('admin.settings.apiKeyAcl.forwardedClientIpHeaders') : t('admin.settings.registration.emailSuffixWhitelist') }}
    </label>
    <p :id="`${inputId}-hint`" class="mt-1 text-sm text-ink-muted">
      {{ headers ? t('admin.settings.apiKeyAcl.forwardedClientIpHeadersHint') : t('admin.settings.registration.emailSuffixWhitelistHint') }}
    </p>
    <div class="mt-3 flex flex-wrap items-center gap-2">
      <span
        v-for="tag in editor.tags" :key="tag"
        :data-testid="headers ? 'forwarded-client-ip-header-tag' : undefined"
        class="inline-flex min-w-0 max-w-full items-center rounded-full bg-surface-2 pl-4 font-mono text-sm text-ink"
      >
        <span class="break-all">{{ tag }}</span>
        <button
          type="button" class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-3"
          :aria-label="headers ? t('admin.settings.apiKeyAcl.removeForwardedClientIpHeader', { header: tag }) : `${t('consoleFields.remove')} ${tag}`"
          @click="editor.remove(tag)"
        >
          <Icon name="x" size="xs" />
        </button>
      </span>
      <input
        :id="inputId" v-model="editor.draft" type="text" class="input min-w-0 flex-1 basis-52 font-mono"
        :data-testid="headers ? 'forwarded-client-ip-headers-input' : undefined"
        :aria-labelledby="headers ? undefined : labelId"
        :aria-describedby="`${inputId}-hint ${inputId}-note`"
        :placeholder="headers ? t('admin.settings.apiKeyAcl.forwardedClientIpHeadersPlaceholder') : t('admin.settings.registration.emailSuffixWhitelistPlaceholder')"
        autocomplete="off" autocapitalize="none" :spellcheck="false"
        @input="normalizeInput" @keydown="editor.keydown" @blur="editor.commit" @paste="editor.paste"
      />
    </div>
    <p :id="`${inputId}-note`" class="mt-2 text-sm text-ink-muted">
      {{ headers ? t('admin.settings.apiKeyAcl.forwardedClientIpHeadersRiskHint') : t('admin.settings.registration.emailSuffixWhitelistInputHint') }}
    </p>
  </div>
</template>
