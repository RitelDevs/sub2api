<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AuthInputMethod } from '@/composables/useAccountOAuth'
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{
  method: Exclude<AuthInputMethod, 'manual' | 'session_token' | 'access_token'>
  prefix: string
  excel: boolean
  allowMultiple: boolean
  showHelp: boolean
  loading: boolean
  error: string
}>()
const input = defineModel<string>({ required: true })
const helpOpen = defineModel<boolean>('helpOpen', { required: true })
const emit = defineEmits<{ submit: [] }>()
const { t } = useI18n()
const id = useId()
const showCookieHelp = computed(() => props.method === 'cookie' && props.showHelp)

// Counting is for display only. The caller owns the original text and submission rules.
const count = computed(() => {
  const text = input.value.trim()
  if (!text || props.method === 'codex_pat' || (props.method === 'cookie' && !props.allowMultiple)) return 0
  if ((props.method === 'codex_session' || props.method === 'agent_identity') &&
      (text.startsWith('{') || text.startsWith('['))) return 1
  const lines = text.split('\n')
  return props.method === 'email_password'
    ? lines.filter(line => line.includes('----')).length
    : lines.filter(line => line.trim()).length
})

const field = computed(() => {
  const text = (key: string) => t(`${props.prefix}.${key}`)
  const openai = (key: string) => t(`admin.accounts.oauth.openai.${key}`)
  const batchHint = () => count.value > 1 ? t('admin.accounts.oauth.batchCreateAccounts', { count: count.value }) : ''
  switch (props.method) {
    case 'cookie':
      return {
        rows: 3,
        description: t('admin.accounts.oauth.cookieAutoAuthDesc'),
        label: t('admin.accounts.oauth.sessionKey'),
        placeholder: props.allowMultiple
          ? t('admin.accounts.oauth.sessionKeyPlaceholder')
          : t('admin.accounts.oauth.sessionKeyPlaceholderSingle'),
        hint: batchHint(),
        action: t('admin.accounts.oauth.startAutoAuth'),
        busy: t('admin.accounts.oauth.authorizing')
      }
    case 'refresh_token':
    case 'mobile_refresh_token':
      return {
        rows: 3,
        description: text(props.excel ? 'excelRefreshTokenDesc' : 'refreshTokenDesc'),
        label: 'Refresh Token',
        placeholder: text('refreshTokenPlaceholder'),
        hint: batchHint(),
        action: text('validateAndCreate'),
        busy: text('validating')
      }
    case 'sso_cookie':
      return {
        rows: 5,
        description: text('ssoCookieDesc'),
        label: text('ssoCookieLabel'),
        placeholder: text('ssoCookiePlaceholder'),
        hint: text('ssoCookieHint'),
        action: text('convertSSOAndCreate'),
        busy: text('convertingSSO')
      }
    case 'email_password':
      return {
        rows: 4,
        description: text('emailPasswordDesc'),
        label: text('emailPasswordInputLabel'),
        placeholder: text('emailPasswordPlaceholder'),
        hint: text('emailPasswordHint'),
        action: text('validateAndCreate'),
        busy: text('validating')
      }
    default: {
      const key = { codex_pat: 'codexPat', agent_identity: 'agentIdentity', codex_session: 'codexSession' }[props.method]
      const pat = props.method === 'codex_pat'
      return {
        rows: pat ? 3 : 8,
        description: openai(`${key}Desc`),
        label: openai(`${key}InputLabel`),
        placeholder: openai(`${key}Placeholder`),
        hint: openai(`${key}Hint`),
        action: openai(pat ? 'codexPatImportAndCreate' : 'codexSessionImportAndCreate'),
        busy: openai('validating')
      }
    }
  }
})
</script>

<template>
  <div class="rounded-[18px] bg-surface-2 p-4">
    <p class="mb-3 text-sm text-[var(--ritel-primary)]">{{ field.description }}</p>
    <div class="mb-4">
      <div class="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
        <label :for="id" class="flex items-center gap-2">
          <Icon :name="method === 'email_password' ? 'user' : 'key'" size="sm" class="text-[var(--ritel-primary)]" />
          {{ field.label }}
        </label>
        <span v-if="count > 1" class="rounded-full bg-[var(--ritel-primary)] px-2 py-0.5 text-xs text-[var(--ritel-on-primary)]">
          {{ t('admin.accounts.oauth.keysCount', { count }) }}
        </span>
        <button
          v-if="showCookieHelp"
          type="button"
          class="theme-action-link flex min-h-11 min-w-11 items-center justify-center"
          :aria-label="t('consoleFields.help')"
          :aria-expanded="helpOpen"
          @click="helpOpen = !helpOpen"
        >
          <Icon name="questionCircle" size="sm" />
        </button>
      </div>
      <textarea
        :id="id"
        v-model="input"
        :rows="field.rows"
        class="input w-full resize-y font-mono text-sm"
        :placeholder="field.placeholder"
        :spellcheck="['cookie', 'refresh_token', 'mobile_refresh_token'].includes(method) ? undefined : false"
        :autocomplete="method === 'email_password' ? 'off' : undefined"
      ></textarea>
      <p v-if="field.hint" class="mt-1 text-xs text-[var(--ritel-primary)]">{{ field.hint }}</p>
    </div>

    <div v-if="showCookieHelp && helpOpen" class="badge-warning mb-4 rounded-[18px] p-3 text-[var(--ritel-gold-deep)]">
      <AppHeading as="h5" variant="minor" class="mb-2 text-[var(--ritel-gold-deep)]">
        {{ t('admin.accounts.oauth.howToGetSessionKey') }}
      </AppHeading>
      <ol class="list-inside list-decimal space-y-1 text-xs">
        <li v-for="step in 6" :key="step">{{ t(`admin.accounts.oauth.step${step}`) }}</li>
      </ol>
      <p class="mt-2 text-xs">{{ t('admin.accounts.oauth.sessionKeyFormat') }}</p>
    </div>
    <div v-if="error" class="badge-danger mb-4 rounded-[18px] p-3">
      <p class="whitespace-pre-line text-sm">{{ error }}</p>
    </div>
    <button
      type="button"
      class="btn btn-primary w-full whitespace-normal"
      :disabled="loading || !input.trim()"
      @click="emit('submit')"
    >
      <LoadingSpinner v-if="loading" size="sm" color="white" />
      <Icon v-else name="sparkles" size="sm" />
      {{ loading ? field.busy : field.action }}
    </button>
  </div>
</template>
