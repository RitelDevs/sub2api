<template>
  <AuthLayout>
    <AuthOutcome v-if="success" live="status" :title="t('qqbot.emailBindSuccess')" />
    <template v-else-if="preview">
      <AuthHead :title="t('qqbot.emailBindTitle')">{{ t('qqbot.emailBindWarning') }}</AuthHead>
      <dl class="segmented">
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.emailNickname') }}</dt><dd class="min-w-0 break-all text-right font-medium">{{ preview.nickname || 'QQ' }}</dd></div>
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.emailMember') }}</dt><dd class="min-w-0 break-all text-right font-mono">{{ preview.member_id }}</dd></div>
        <div class="segmented-row flex items-baseline justify-between gap-4"><dt class="shrink-0 text-ink-muted">{{ t('qqbot.group') }}</dt><dd class="min-w-0 break-all text-right font-mono">{{ preview.group_id }}</dd></div>
      </dl>
      <p v-if="error" role="alert" class="input-error-text mt-4">{{ error }}</p>
      <button type="button" class="btn btn-primary btn-lg mt-8 w-full" :disabled="busy" @click="confirm">{{ busy ? t('common.loading') : t('qqbot.confirmBinding') }}</button>
    </template>
    <AuthOutcome v-else-if="loading" busy shape="cookie12" tone="blue" :title="t('common.loading')" />
    <AuthOutcome v-else live="alert" shape="gem" tone="orange" icon="link" :title="error" :text="t('qqbot.emailBindRetry')" />
  </AuthLayout>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import { qqbotAPI, type QQEmailBindingPreview } from '@/api/qqbot'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const preview = ref<QQEmailBindingPreview | null>(null)
const loading = ref(true)
const busy = ref(false)
const success = ref(false)
const error = ref('')
let token = ''
let generation = 0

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
    // Clear both browser and router history while keeping the token in memory.
    if (hash) await router.replace({ path: route.path, query: route.query, hash: '' })
    if (!/^[a-f0-9]{48}$/.test(linkToken)) throw new Error(t('qqbot.emailBindInvalid'))
    const result = await qqbotAPI.previewEmail(linkToken)
    if (current === generation) preview.value = result
  } catch (e) {
    if (current === generation) error.value = (e as { message?: string })?.message || t('qqbot.emailBindInvalid')
  } finally {
    if (current === generation) loading.value = false
  }
}
onMounted(() => loadLink(route.hash))
watch(() => route.hash, (hash) => { if (hash) void loadLink(hash) })

async function confirm() {
  if (!preview.value || busy.value) return
  const current = generation
  busy.value = true
  error.value = ''
  try {
    await qqbotAPI.confirmEmail(token, preview.value.member_id)
    if (current !== generation) return
    token = ''
    preview.value = null
    success.value = true
  } catch (e) {
    if (current === generation) error.value = (e as { message?: string })?.message || t('qqbot.emailBindInvalid')
  } finally {
    if (current === generation) busy.value = false
  }
}
</script>
