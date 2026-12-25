<template>
  <BaseDialog
    :show="visible"
    :title="t('adminCompliance.title')"
    width="wide"
    :close-on-escape="false"
    :close-on-click-outside="false"
    :show-close-button="false"
    :z-index="80"
    @close="noop"
  >
    <div class="grid gap-5">
      <p class="card-tone-orange rounded-[22px] px-5 py-4 font-semibold">{{ t('adminCompliance.blockingNotice') }}</p>
      <section class="max-h-[42vh] overflow-y-auto rounded-[26px] bg-surface-2 p-6" tabindex="0" :aria-label="t('adminCompliance.title')">
        <DialogMarkdown class="markdown-body" :content="currentDocument" />
      </section>
      <p class="flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-ink-muted">
        <span>{{ t('adminCompliance.version') }} <span class="font-mono">{{ complianceStore.status?.version || 'v2026.06.10' }}</span></span>
        <a :href="documentUrl" target="_blank" rel="noopener noreferrer" class="theme-action-link">{{ t('adminCompliance.openDocument') }}</a>
      </p>
      <div class="grid gap-2">
        <p id="admin-compliance-expected" class="select-all rounded-[18px] bg-surface-3 px-5 py-3 font-semibold [overflow-wrap:anywhere]">{{ expectedPhrase }}</p>
        <AuthField
          id="admin-compliance-phrase"
          v-model="typedPhrase"
          :label="t('adminCompliance.inputLabel')"
          autocomplete="off"
          :disabled="complianceStore.submitting"
          :error="inputError"
          @keyup.enter="submit"
        />
      </div>
      <p class="text-sm text-ink-muted">{{ t('adminCompliance.legalNote') }}</p>
    </div>

    <template #footer>
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="complianceStore.submitting"
        @click="logout"
      >
        {{ t('adminCompliance.logout') }}
      </button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="!canSubmit || complianceStore.submitting"
        @click="submit"
      >
        <span v-if="complianceStore.submitting">{{ t('common.submitting') }}</span>
        <span v-else>{{ t('adminCompliance.accept') }}</span>
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AuthField from '@/components/auth/AuthField.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DialogMarkdown from '@/components/common/DialogMarkdown.vue'
import { useAdminComplianceStore, useAppStore, useAuthStore } from '@/stores'
import { getLocale } from '@/i18n'
import zhDocument from '../../../../docs/legal/admin-compliance.zh.md?raw'
import enDocument from '../../../../docs/legal/admin-compliance.en.md?raw'
import '@/styles/announcement-markdown.css'

const { t } = useI18n()
const complianceStore = useAdminComplianceStore()
const authStore = useAuthStore()
const appStore = useAppStore()
const typedPhrase = ref('')
const attemptedSubmit = ref(false)

const visible = computed(() => authStore.isAuthenticated && authStore.isAdmin && complianceStore.shouldShow)
const expectedPhrase = computed(() => complianceStore.expectedPhrase)
const canSubmit = computed(() => typedPhrase.value.trim() === expectedPhrase.value)
const currentDocument = computed(() => getLocale() === 'zh' ? zhDocument : enDocument)
const documentUrl = computed(() => {
  if (getLocale() === 'zh') {
    return complianceStore.status?.document_url_zh || 'https://github.com/Wei-Shaw/sub2api/blob/main/docs/legal/admin-compliance.zh.md'
  }
  return complianceStore.status?.document_url_en || 'https://github.com/Wei-Shaw/sub2api/blob/main/docs/legal/admin-compliance.en.md'
})
const inputError = computed(() => {
  if (!attemptedSubmit.value || canSubmit.value) {
    return ''
  }
  return t('adminCompliance.inputMismatch')
})

watch(expectedPhrase, () => {
  typedPhrase.value = ''
  attemptedSubmit.value = false
})

watch(visible, (isVisible) => {
  if (isVisible) {
    typedPhrase.value = ''
    attemptedSubmit.value = false
  }
})

function noop(): void {
  // 强制确认弹窗不允许通过关闭按钮绕过。
}

async function submit(): Promise<void> {
  attemptedSubmit.value = true
  if (!canSubmit.value) {
    return
  }

  try {
    const status = await complianceStore.accept(typedPhrase.value.trim())
    if (!status.required) {
      appStore.showSuccess(t('adminCompliance.accepted'))
      typedPhrase.value = ''
      attemptedSubmit.value = false
    }
  } catch (error) {
    const message = (error as { message?: string })?.message || t('adminCompliance.acceptFailed')
    appStore.showError(message)
  }
}

async function logout(): Promise<void> {
  await authStore.logout()
  window.location.href = '/login'
}
</script>
