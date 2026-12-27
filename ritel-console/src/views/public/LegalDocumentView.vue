<template>
  <div class="min-h-[100dvh] pb-3.5">
    <PublicHeader>
      <template #action>
        <RouterLink :to="authStore.isAuthenticated ? '/dashboard' : '/login'" :class="loadError && !currentDocument ? 'btn-secondary' : 'btn-primary'" class="btn max-sm:!px-4">{{ t(authStore.isAuthenticated ? 'home.dashboard' : 'home.login') }}</RouterLink>
      </template>
    </PublicHeader>

    <main class="legal">
      <div v-if="loading && !isAdminCompliance" class="flex min-h-[320px] items-center justify-center text-primary-600">
        <span class="spinner" role="status" :aria-label="t('common.loading')" />
      </div>
      <div v-else-if="!currentDocument" class="mx-auto max-w-[440px] py-10">
        <AuthOutcome v-if="loadError" live="alert" shape="gem" tone="orange" icon="refresh" :title="t('legal.loadFailed')">
          <button type="button" class="btn btn-primary btn-lg" @click="load(true)">{{ t('common.retry') }}</button>
        </AuthOutcome>
        <AuthOutcome v-else shape="cookie4" tone="violet" icon="document" :title="t('legal.notFound')" />
      </div>
      <article v-else>
        <header class="legal-head card-tone-violet">
          <AppHeading variant="hero">{{ currentDocument.title }}</AppHeading>
          <p v-if="updatedAt">{{ t('legal.updatedAt', { date: updatedAt }) }}</p>
          <BrandShape shape="cookie12" tone="violet" :size="260" class="legal-mark" aria-hidden="true" />
        </header>
        <div class="legal-body">
          <DialogMarkdown v-if="content" class="markdown-body" :content="content" />
          <p v-else class="text-ink-muted">{{ t('legal.empty') }}</p>
        </div>
      </article>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import DialogMarkdown from '@/components/common/DialogMarkdown.vue'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import { useAppStore, useAuthStore } from '@/stores'
import type { LoginAgreementDocument } from '@/types'
import zhAdminCompliance from '../../../../docs/legal/admin-compliance.zh.md?raw'
import enAdminCompliance from '../../../../docs/legal/admin-compliance.en.md?raw'
import '@/styles/announcement-markdown.css'

const route = useRoute()
const { t, locale } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const settings = computed(() => appStore.cachedPublicSettings)
const loading = ref(!settings.value)
const loadError = ref(false)

const documentId = computed(() => String(route.params.documentId || ''))
const isAdminCompliance = computed(() => documentId.value === 'admin-compliance')
const updatedAt = computed(() => isAdminCompliance.value ? '' : settings.value?.login_agreement_updated_at || '')
const currentDocument = computed<LoginAgreementDocument | null>(() => {
  if (isAdminCompliance.value) {
    return { id: 'admin-compliance', title: t('adminCompliance.title'), content_md: locale.value.startsWith('zh') ? zhAdminCompliance : enAdminCompliance }
  }
  return settings.value?.login_agreement_documents?.find(doc => (doc.id || doc.title) === documentId.value) ?? null
})
/** 页头已经是标题，正文开头的一级标题不再重复。 */
const content = computed(() => {
  const markdown = currentDocument.value?.content_md?.trim() ?? ''
  const heading = /^# +([^\n]+)(?:\n|$)/.exec(markdown)
  if (!heading) return markdown
  if (isAdminCompliance.value || heading[1].trim() === currentDocument.value?.title.trim()) {
    return markdown.slice(heading[0].length).trim()
  }
  return `#${markdown}`
})

async function load(force = false) {
  loading.value = force || !settings.value
  try {
    loadError.value = !await appStore.fetchPublicSettings(force)
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}
onMounted(() => load())
</script>

<style scoped>
.legal { width: calc(100% - 28px); max-width: 1572px; margin: 0 auto; }
.legal-head { overflow-wrap: anywhere; position: relative; isolation: isolate; overflow: hidden; padding: clamp(40px, 8vw, 120px) max(24px, calc((100% - 760px) / 2)) clamp(32px, 4vw, 56px); border-radius: 52px; }
.legal-head p { margin-top: 14px; }
.legal-mark { position: absolute; z-index: -1; top: -80px; right: -50px; animation: ritel-turn 90s linear infinite; }
.legal-body { max-width: 760px; margin: 0 auto; padding: 48px 0 72px; }
@media (max-width: 860px) {
  .legal { width: calc(100% - 20px); }
  .legal-head { border-radius: 36px; }
  .legal-mark { width: 160px !important; height: 160px !important; top: -56px; right: -48px; }
  .legal-body { padding: 32px 14px 56px; }
}
@media (prefers-reduced-motion: reduce) { .legal-mark { animation: none; } }
</style>
