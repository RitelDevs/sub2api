<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import OAuthAuthorizationFlow from '@/components/account/OAuthAuthorizationFlow.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAccountReauthorization } from '@/features/admin-accounts/oauth/useAccountReauthorization'
import type { Account } from '@/types'

const props = defineProps<{ show: boolean; account: Account | null }>()
const emit = defineEmits<{
  close: []
  reauthorized: [account: Account]
}>()
const { t } = useI18n()
const flow = ref<InstanceType<typeof OAuthAuthorizationFlow> | null>(null)
const {
  platform, session, addMethod, geminiOAuthType, initialInputMethod,
  generateUrl, exchangeCode, cookieAuth, validateRefreshToken, importSSO, reset
} = useAccountReauthorization(props, updated => {
  emit('reauthorized', updated)
  emit('close')
})

const isAnthropic = computed(() => props.account?.platform === 'anthropic')
const accountLabel = computed(() => {
  const name = platform.value === 'anthropic' ? 'claudeCode' : platform.value
  return t(`admin.accounts.${name}Account`)
})
const addMethods = computed(() => [
  { value: 'oauth', label: t('admin.accounts.types.oauth') },
  { value: 'setup-token', label: t('admin.accounts.setupTokenLongLived') }
] as const)
const geminiInfo = computed(() => {
  switch (geminiOAuthType.value) {
    case 'google_one':
      return { icon: 'user', title: 'Google One', description: t('admin.accounts.gemini.oauthType.googleOneDesc') } as const
    case 'code_assist':
      return {
        icon: 'cloud',
        title: t('admin.accounts.gemini.oauthType.builtInTitle'),
        description: t('admin.accounts.gemini.oauthType.builtInDesc')
      } as const
    default:
      return {
        icon: 'sparkles',
        title: t('admin.accounts.gemini.oauthType.customTitle'),
        description: t('admin.accounts.gemini.oauthType.customDesc')
      } as const
  }
})
const canExchangeCode = computed(() => !!flow.value?.authCode.trim() && !!session.value.sessionId && !session.value.loading)

watch(() => props.show, show => {
  if (!show || !props.account) {
    reset()
    flow.value?.reset()
  } else if (isAnthropic.value && (props.account.type === 'oauth' || props.account.type === 'setup-token')) {
    addMethod.value = props.account.type
  }
}, { immediate: true })
</script>

<template>
  <BaseDialog :show="show" :title="t('admin.accounts.reAuthorizeAccount')" width="normal" @close="emit('close')">
    <div v-if="account" class="space-y-4 [overflow-wrap:anywhere]">
      <div class="flex items-center gap-3 rounded-[18px] bg-surface-2 p-4">
        <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]">
          <Icon name="sparkles" size="md" class="text-[var(--ritel-primary)]" />
        </div>
        <div class="min-w-0">
          <span class="block font-semibold text-ink">{{ account.name }}</span>
          <span class="text-sm text-ink-muted">{{ accountLabel }}</span>
        </div>
      </div>

      <div v-if="isAnthropic">
        <p class="input-label">{{ t('admin.accounts.oauth.authMethod') }}</p>
        <SegmentedControl
          v-model="addMethod"
          class="mt-2 flex-wrap [&>button]:max-w-full [&>button]:whitespace-normal"
          :label="t('admin.accounts.oauth.authMethod')"
          :options="addMethods"
        />
      </div>
      <div v-if="platform === 'gemini'" class="rounded-[18px] bg-surface-2 p-4">
        <div class="mb-2 text-sm font-medium text-ink">{{ t('admin.accounts.oauth.gemini.oauthTypeLabel') }}</div>
        <div class="flex items-center gap-3">
          <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[14px] bg-[var(--ritel-primary)] text-[var(--ritel-on-primary)]">
            <Icon :name="geminiInfo.icon" size="sm" />
          </div>
          <div>
            <span class="block text-sm font-medium text-ink">{{ geminiInfo.title }}</span>
            <span class="text-xs text-ink-muted">{{ geminiInfo.description }}</span>
          </div>
        </div>
      </div>

      <OAuthAuthorizationFlow
        ref="flow"
        v-bind="session"
        :add-method="addMethod"
        :show-help="isAnthropic"
        :show-proxy-warning="isAnthropic"
        :show-cookie-option="isAnthropic"
        :show-refresh-token-option="platform === 'openai' || platform === 'antigravity' || platform === 'grok'"
        :show-sso-option="platform === 'grok'"
        :show-email-password-option="false"
        :allow-multiple="false"
        :method-label="t('admin.accounts.inputMethod')"
        :platform="platform"
        :show-project-id="platform === 'gemini' && geminiOAuthType === 'code_assist'"
        :initial-input-method="initialInputMethod"
        @generate-url="generateUrl(flow?.projectId)"
        @cookie-auth="cookieAuth"
        @validate-refresh-token="validateRefreshToken"
        @import-sso="importSSO"
      />
    </div>

    <template #footer>
      <div v-if="account" class="flex justify-between gap-3">
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button
          v-if="flow?.inputMethod === 'manual'"
          type="button"
          :disabled="!canExchangeCode"
          class="btn btn-primary whitespace-normal"
          @click="exchangeCode(flow)"
        >
          <LoadingSpinner v-if="session.loading" size="sm" color="white" />
          {{ session.loading ? t('admin.accounts.oauth.verifying') : t('admin.accounts.oauth.completeAuth') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>
