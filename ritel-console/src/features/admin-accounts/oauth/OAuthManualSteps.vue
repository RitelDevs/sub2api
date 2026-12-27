<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import type { AccountPlatform } from '@/types'

const props = defineProps<{
  platform: AccountPlatform
  prefix: string
  excel: boolean
  authUrl: string
  loading: boolean
  error: string
  showProjectId: boolean
  showProxyWarning: boolean
}>()
const authCode = defineModel<string>('authCode', { required: true })
const projectId = defineModel<string>('projectId', { required: true })
const emit = defineEmits<{ generate: []; regenerate: [] }>()
const { t } = useI18n()
const { copied, copyToClipboard } = useClipboard()
const id = useId()
const text = (key: string) => t(`${props.prefix}.${key}`)
</script>

<template>
  <div class="space-y-4 text-[var(--ritel-primary)]">
    <p v-if="excel" class="text-sm">{{ text('excelLoginHint') }}</p>
    <p class="mb-4 text-sm">{{ text('followSteps') }}</p>

    <div class="flex items-start gap-3 rounded-[18px] bg-surface-2 p-4">
      <span class="step-number">1</span>
      <div class="min-w-0 flex-1">
        <p class="mb-2 font-medium">{{ text('step1GenerateUrl') }}</p>
        <div v-if="showProjectId && platform === 'gemini'" class="mb-3">
          <div class="input-label flex flex-wrap items-center gap-2">
            <label :for="`${id}-project`">{{ text('projectIdLabel') }}</label>
            <a
              href="https://console.cloud.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              class="theme-action-link inline-flex items-center gap-1 text-xs font-normal"
            >
              <Icon name="questionCircle" size="xs" />
              {{ text('howToGetProjectId') }}
            </a>
          </div>
          <input
            :id="`${id}-project`"
            v-model="projectId"
            type="text"
            class="input w-full font-mono text-sm"
            :placeholder="text('projectIdPlaceholder')"
          />
          <p class="mt-1 text-xs text-ink-muted">{{ text('projectIdHint') }}</p>
        </div>
        <button
          v-if="!authUrl"
          type="button"
          :disabled="loading"
          class="btn btn-primary max-w-full whitespace-normal text-sm"
          @click="emit('generate')"
        >
          <LoadingSpinner v-if="loading" size="sm" color="white" />
          <Icon v-else name="link" size="sm" />
          {{ loading ? t('admin.accounts.oauth.generating') : text('generateAuthUrl') }}
        </button>
        <div v-else class="space-y-3">
          <div class="flex items-center gap-2">
            <label class="block min-w-0 flex-1">
              <span class="mb-1 block text-xs text-ink-muted">{{ t('consoleFields.authorizationUrl') }}</span>
              <input :value="authUrl" readonly type="text" class="input w-full bg-surface-2 font-mono text-xs" />
            </label>
            <button
              type="button"
              class="btn btn-secondary min-w-11 p-2"
              title="Copy URL"
              @click="copyToClipboard(authUrl, 'URL copied to clipboard')"
            >
              <Icon v-if="copied" name="check" size="sm" class="text-[var(--ritel-leaf-deep)]" :stroke-width="2" />
              <Icon v-else name="clipboard" size="sm" />
            </button>
          </div>
          <button type="button" class="theme-action-link min-h-11 text-xs" @click="emit('regenerate')">
            <Icon name="refresh" size="xs" class="mr-1 inline" />
            {{ t('admin.accounts.oauth.regenerate') }}
          </button>
        </div>
      </div>
    </div>

    <div class="flex items-start gap-3 rounded-[18px] bg-surface-2 p-4">
      <span class="step-number">2</span>
      <div class="min-w-0 flex-1">
        <p class="mb-2 font-medium">{{ text('step2OpenUrl') }}</p>
        <p class="text-sm">{{ text('openUrlDesc') }}</p>
        <div v-if="platform === 'openai' || platform === 'grok'" class="badge-warning mt-2 rounded-[18px] p-3">
          <p class="text-xs">{{ text(excel ? 'excelCodeHint' : 'importantNotice') }}</p>
        </div>
        <div v-else-if="showProxyWarning" class="badge-warning mt-2 rounded-[18px] p-3">
          <p class="text-xs">{{ t('admin.accounts.oauth.proxyWarning') }}</p>
        </div>
      </div>
    </div>

    <div class="flex items-start gap-3 rounded-[18px] bg-surface-2 p-4">
      <span class="step-number">3</span>
      <div class="min-w-0 flex-1">
        <p class="mb-2 font-medium">{{ text('step3EnterCode') }}</p>
        <p class="mb-3 text-sm">{{ text(excel ? 'excelCodeHint' : 'authCodeDesc') }}</p>
        <label :for="`${id}-code`" class="input-label">
          <Icon name="key" size="sm" class="mr-1 inline text-[var(--ritel-primary)]" />
          {{ text('authCode') }}
        </label>
        <textarea
          :id="`${id}-code`"
          v-model="authCode"
          rows="3"
          class="input w-full resize-none font-mono text-sm"
          :placeholder="text(excel ? 'excelCodePlaceholder' : 'authCodePlaceholder')"
        ></textarea>
        <p class="mt-2 text-xs text-ink-muted">
          <Icon name="infoCircle" size="xs" class="mr-1 inline" />
          {{ text(excel ? 'excelCodeHint' : 'authCodeHint') }}
        </p>
        <div v-if="platform === 'gemini'" class="badge-primary mt-3 flex items-start gap-2 rounded-[18px] p-3">
          <Icon name="exclamationTriangle" size="md" class="shrink-0 text-[var(--ritel-gold-deep)]" :stroke-width="2" />
          <div class="text-sm text-[var(--ritel-gold-deep)]">
            <p class="font-semibold">{{ text('stateWarningTitle') }}</p>
            <p class="mt-1">{{ text('stateWarningDesc') }}</p>
          </div>
        </div>
        <div v-if="error" class="badge-danger mt-3 rounded-[18px] p-3">
          <p class="whitespace-pre-line text-sm">{{ error }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.step-number {
  @apply flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold;
  background: var(--ritel-primary);
  color: var(--ritel-on-primary);
}
</style>
