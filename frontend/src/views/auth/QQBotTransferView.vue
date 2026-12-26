<template>
  <AuthLayout>
    <AuthOutcome v-if="success" live="status" :title="t('qqbot.transferSuccess')" />
    <template v-else-if="preview">
      <AuthHead :title="t('qqbot.transferConfirmTitle')">{{ t('qqbot.transferConfirmWarning') }}</AuthHead>
      <dl class="segmented">
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.transferFrom') }}</dt><dd class="min-w-0 break-all text-right font-medium">{{ preview.from_email }}</dd></div>
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.transferTo') }}</dt><dd class="min-w-0 break-all text-right font-medium">{{ preview.to_email }}</dd></div>
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.transferAmount') }}</dt><dd class="min-w-0 break-all text-right font-medium">{{ `USD ${preview.amount}` }}</dd></div>
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.transferFee') }}</dt><dd class="min-w-0 break-all text-right font-medium">{{ `USD ${preview.fee}` }}</dd></div>
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.transferNetAmount') }}</dt><dd class="min-w-0 break-all text-right text-xl font-semibold">{{ `USD ${preview.net_amount}` }}</dd></div>
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.transferExpires') }}</dt><dd class="min-w-0 break-all text-right font-medium">{{ formatDate(preview.expires_at) }}</dd></div>
      </dl>
      <p v-if="error" role="alert" class="input-error-text mt-4">{{ error }}</p>
      <button type="button" class="btn btn-primary btn-lg mt-8 w-full" :disabled="busy" @click="confirm">{{ busy ? t('common.loading') : t('qqbot.confirmTransfer') }}</button>
    </template>
    <AuthOutcome v-else-if="loading" busy shape="cookie12" tone="blue" :title="t('common.loading')" />
    <AuthOutcome v-else live="alert" shape="gem" tone="orange" icon="link" :title="error" :text="t('qqbot.transferRetry')" />
  </AuthLayout>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import { qqbotAPI, type QQTransferPreview } from '@/api/qqbot'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const preview = ref<QQTransferPreview | null>(null)
const loading = ref(true)
const busy = ref(false)
const success = ref(false)
const error = ref('')
let token = ''
let generation = 0

function formatDate(value: string) {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  } catch {
    return value
  }
}

async function loadLink(hash: string) {
  const current = ++generation
  token = new URLSearchParams(hash.slice(1)).get('token') || ''
  const linkToken = token
  preview.value = null
  success.value = false
  error.value = ''
  loading.value = true
  busy.value = false
  try {
    if (hash) await router.replace({ path: route.path, query: route.query, hash: '' })
    if (!/^[a-f0-9]{48}$/.test(linkToken)) throw new Error(t('qqbot.transferInvalid'))
    const result = await qqbotAPI.previewTransfer(linkToken)
    if (current === generation) preview.value = result
  } catch (e) {
    if (current === generation) error.value = (e as { message?: string })?.message || t('qqbot.transferInvalid')
  } finally {
    if (current === generation) loading.value = false
  }
}

onMounted(() => void loadLink(route.hash))
watch(() => route.hash, (hash) => { if (hash) void loadLink(hash) })

async function confirm() {
  if (!preview.value || busy.value) return
  const current = generation
  busy.value = true
  error.value = ''
  try {
    await qqbotAPI.confirmTransfer(token)
    if (current !== generation) return
    token = ''
    preview.value = null
    success.value = true
  } catch (e) {
    if (current === generation) error.value = (e as { message?: string })?.message || t('qqbot.transferInvalid')
  } finally {
    if (current === generation) busy.value = false
  }
}
</script>
