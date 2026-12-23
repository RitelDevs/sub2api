<template>
  <AuthLayout>
    <AuthOutcome
      v-if="step === 'processing'"
      busy
      shape="cookie12"
      tone="blue"
      :title="t('auth.oidc.callbackTitle', { providerName })"
    />
    <AuthOutcome
      v-else-if="step === 'stalled'"
      shape="burst"
      tone="orange"
      icon="exclamationTriangle"
      :title="t('auth.oauthFlow.stalledTitle')"
      :text="t('auth.oidc.callbackHint')"
    >
      <router-link to="/login" class="btn btn-primary btn-lg">{{ t('auth.backToLogin') }}</router-link>
    </AuthOutcome>

    <template v-else>
      <AuthHead :title="heading.title">
        <template v-if="heading.lead" #default>{{ heading.lead }}</template>
      </AuthHead>

      <!-- 第三方带来的昵称和头像，用不用由用户决定 -->
      <div v-if="suggestedName || suggestedAvatar" class="segmented mb-6" role="group" :aria-label="t('auth.oauthFlow.profileDetailsTitle', { providerName })">
        <label v-if="suggestedName" class="segmented-row adopt-row">
          <span class="min-w-0 flex-1">
            <span class="block text-ink-muted">{{ t('auth.oauthFlow.useDisplayName') }}</span>
            <span class="block truncate font-semibold">{{ suggestedName }}</span>
          </span>
          <input v-model="adoptName" type="checkbox" />
        </label>
        <label v-if="suggestedAvatar" class="segmented-row adopt-row">
          <img :src="suggestedAvatar" :alt="t('auth.oauthFlow.avatarAlt', { providerName })" class="h-11 w-11 shrink-0 rounded-full object-cover" />
          <span class="min-w-0 flex-1 font-semibold">{{ t('auth.oauthFlow.useAvatar') }}</span>
          <input v-model="adoptAvatar" type="checkbox" />
        </label>
      </div>

      <div class="grid gap-5">
        <template v-if="step === 'invitation'">
          <AuthField :id="`${provider}-invitation-code`" v-model="invitationCode" :label="t('auth.invitationCodeLabel')" autocomplete="off" :disabled="submitting" @keyup.enter="emit('invitation')" />
          <button type="button" class="btn btn-primary btn-lg w-full" :disabled="submitting || !invitationCode.trim()" @click="emit('invitation')">
            {{ submitting ? t('auth.oidc.completing') : t('auth.oidc.completeRegistration') }}
          </button>
          <slot name="invitation" />
        </template>

        <button v-else-if="step === 'adoption'" type="button" class="btn btn-primary btn-lg w-full" :disabled="submitting" @click="emit('continue')">
          {{ submitting ? t('common.processing') : t('auth.continue') }}
        </button>

        <div v-else-if="step === 'choose'" class="grid gap-3">
          <button type="button" class="choice card-tone-blue" :data-testid="`${provider}-choice-bind-existing`" :disabled="submitting" @click="emit('chooseBind')">
            <BrandShape shape="clover8" tone="blue" :size="56"><Icon name="link" size="lg" /></BrandShape>
            {{ t('auth.oauthFlow.bindExistingAccount') }}
            <Icon name="arrowRight" size="md" class="ml-auto" />
          </button>
          <button type="button" class="choice card-tone-primary" :data-testid="`${provider}-choice-create-account`" :disabled="submitting" @click="emit('chooseCreate')">
            <BrandShape shape="cookie9" tone="primary" :size="56"><Icon name="userPlus" size="lg" /></BrandShape>
            {{ t('auth.oauthFlow.createNewAccount') }}
            <Icon name="arrowRight" size="md" class="ml-auto" />
          </button>
        </div>

        <PendingOAuthCreateAccountForm
          v-else-if="step === 'create'"
          :test-id-prefix="provider"
          :initial-email="pendingEmail"
          :is-submitting="submitting"
          :error-message="errorMessage"
          @submit="emit('createAccount', $event)"
          @switch-to-bind="emit('chooseBind', $event)"
        />

        <template v-else-if="step === 'bind'">
          <slot name="bind">
            <AuthField :id="`${provider}-bind-email`" v-model="bindEmail" type="email" autocomplete="email" :label="t('auth.emailLabel')" :data-testid="`${provider}-bind-login-email`" :disabled="submitting" @keyup.enter="emit('bindLogin')" />
            <AuthField :id="`${provider}-bind-password`" v-model="bindPassword" type="password" autocomplete="current-password" :label="t('auth.passwordLabel')" :data-testid="`${provider}-bind-login-password`" :disabled="submitting" @keyup.enter="emit('bindLogin')" />
            <button type="button" class="btn btn-primary btn-lg w-full" :data-testid="`${provider}-bind-login-submit`" :disabled="submitting || !bindEmail.trim() || !bindPassword" @click="emit('bindLogin')">
              {{ submitting ? t('common.processing') : t('auth.oauthFlow.logInAndBind') }}
            </button>
          </slot>
          <button v-if="canCreate" type="button" class="btn btn-secondary w-full" :disabled="submitting" @click="emit('chooseCreate')">{{ t('auth.oauthFlow.createNewAccount') }}</button>
        </template>

        <template v-else>
          <AuthField :id="`${provider}-totp`" v-model="totpCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" :label="t('auth.verificationCode')" :data-testid="`${provider}-bind-login-totp`" :disabled="submitting" @keyup.enter="emit('totp')" />
          <button type="button" class="btn btn-primary btn-lg w-full" :data-testid="`${provider}-bind-login-totp-submit`" :disabled="submitting || totpCode.trim().length !== 6" @click="emit('totp')">
            {{ submitting ? t('common.processing') : t('auth.oauthFlow.verifyAndContinue') }}
          </button>
        </template>
      </div>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import AuthField from './AuthField.vue'
import AuthHead from './AuthHead.vue'
import AuthOutcome from './AuthOutcome.vue'
import PendingOAuthCreateAccountForm, { type PendingOAuthCreateAccountPayload } from './PendingOAuthCreateAccountForm.vue'

/** 第三方登录回来之后的一屏：等待、补邀请码、选账户、绑定、两步验证。 */
export type IdentityStep = 'processing' | 'stalled' | 'invitation' | 'adoption' | 'choose' | 'create' | 'bind' | 'totp'

const props = withDefaults(defineProps<{
  provider: string
  providerName: string
  step: IdentityStep
  submitting: boolean
  suggestedName?: string
  suggestedAvatar?: string
  pendingEmail?: string
  errorMessage?: string
  accountHint?: string
  canCreate?: boolean
}>(), { suggestedName: '', suggestedAvatar: '', pendingEmail: '', errorMessage: '', accountHint: '' })
const emit = defineEmits<{
  invitation: []
  continue: []
  chooseBind: [email?: string]
  chooseCreate: []
  createAccount: [payload: PendingOAuthCreateAccountPayload]
  bindLogin: []
  totp: []
}>()
const adoptName = defineModel<boolean>('adoptName', { required: true })
const adoptAvatar = defineModel<boolean>('adoptAvatar', { required: true })
const invitationCode = defineModel<string>('invitationCode', { required: true })
const bindEmail = defineModel<string>('bindEmail', { required: true })
const bindPassword = defineModel<string>('bindPassword', { required: true })
const totpCode = defineModel<string>('totpCode', { required: true })
const { t } = useI18n()

const heading = computed<{ title: string; lead?: string }>(() => {
  const providerName = props.providerName
  switch (props.step) {
    case 'invitation': return { title: t('auth.oidc.completeRegistration'), lead: t('auth.oidc.invitationRequired', { providerName }) }
    case 'adoption': return { title: t('auth.oauthFlow.profileDetailsTitle', { providerName }) }
    case 'choose': return {
      title: t('auth.oauthFlow.chooseHowToContinue'),
      lead: props.pendingEmail ? t('auth.oauthFlow.suggestedEmail', { email: props.pendingEmail }) : undefined
    }
    case 'create': return { title: t('auth.oauthFlow.createNewAccount') }
    case 'bind': return { title: t('auth.oauthFlow.bindExistingAccount'), lead: t('auth.oauthFlow.bindLoginHint', { providerName }) }
    default: return {
      title: t('auth.totpTitle'),
      lead: t('auth.oauthFlow.totpHint', { providerName, account: props.accountHint || t('auth.oauthFlow.yourAccount') })
    }
  }
})
</script>

<style scoped>
.adopt-row { display: flex; align-items: center; gap: 14px; cursor: pointer; }
.choice { display: flex; align-items: center; gap: 16px; padding: 18px 22px 18px 18px; border-radius: 32px; font-size: 1.125rem; font-weight: 600; text-align: left; transition: border-radius var(--ritel-move-fast); }
.choice:hover:not(:disabled) { border-radius: 24px; }
.choice:disabled { opacity: .5; }
</style>
