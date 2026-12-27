<template>
  <div v-if="hasHomeContent" class="min-h-screen">
    <iframe v-if="isHomeContentUrl" :src="homeContent.trim()" class="h-screen w-full border-0" allowfullscreen :title="BRAND_NAME"></iframe>
    <div v-else v-html="homeContent"></div>
  </div>
  <div v-else class="home" :data-testid="compactHomeEnabled ? 'compact-home' : undefined">
    <PublicHeader>
      <template v-if="docUrl || showPublicTransitEntry" #default>
        <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer">{{ t('home.guide') }}</a>
        <router-link v-if="showPublicTransitEntry" to="/public/transit">{{ t('publicTransit.nav') }}</router-link>
      </template>
      <template v-if="canRegister" #action>
        <router-link to="/login" class="btn btn-secondary">{{ t('home.login') }}</router-link>
      </template>
    </PublicHeader>
    <main>
      <section class="hero">
        <div class="hero-text">
          <AppHeading variant="hero" as="h1">{{ t('home.heroTitle') }}</AppHeading>
          <p>{{ siteSubtitle }}</p>
        </div>
        <div class="hero-actions">
          <router-link :to="canRegister ? '/register' : dashboardPath" class="btn btn-primary btn-lg">
            {{ canRegister ? t('auth.createAccount') : isAuthenticated ? t('home.goToDashboard') : t('home.login') }}
            <Icon name="arrowRight" size="md" aria-hidden="true" />
          </router-link>
          <router-link v-if="showModelPlazaEntry" to="/model-plaza" class="btn btn-lg hero-second">{{ t('home.models') }}</router-link>
        </div>
        <BrandStage class="hero-stage" />
      </section>

      <template v-if="!compactHomeEnabled">
        <ConnectionExamples :api-base-url="apiBaseUrl" />
        <a :href="visoraHref" class="visora">
          <BrandLogo mark="visora" :height="44" />
          <span>{{ t('home.visoraHint') }}</span>
          <BrandShape shape="clover8" tone="solid" :size="60"><Icon name="arrowRight" size="lg" aria-hidden="true" /></BrandShape>
        </a>
      </template>
    </main>
    <footer>&copy; {{ currentYear }} ritel.si</footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore, useAppStore } from '@/stores'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import BrandStage from '@/components/brand/BrandStage.vue'
import ConnectionExamples from '@/components/landing/ConnectionExamples.vue'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import Icon from '@/components/icons/Icon.vue'
import { visoraHref } from '@/navigation/consoleNavigation'
import { sanitizeUrl } from '@/utils/url'
import { BRAND_NAME } from '@/utils/branding'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveCompletedSetupRedirectPath } from '@/router/setupRedirect'

const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const siteSubtitle = computed(() => appStore.cachedPublicSettings?.site_subtitle?.trim() || t('home.heroText'))
const docUrl = computed(() => sanitizeUrl(appStore.cachedPublicSettings?.doc_url || appStore.docUrl || ''))
const apiBaseUrl = computed(() => appStore.cachedPublicSettings?.api_base_url || appStore.apiBaseUrl || 'https://api.ritel.si/v1')
const homeContent = computed(() => appStore.cachedPublicSettings?.home_content || '')
const hasHomeContent = computed(() => homeContent.value.trim().length > 0)
const compactHomeEnabled = computed(() => appStore.cachedPublicSettings?.compact_home_enabled === true)
const isHomeContentUrl = computed(() => /^https?:\/\//.test(homeContent.value.trim()))
const isAuthenticated = computed(() => authStore.isAuthenticated)
const canRegister = computed(() => !isAuthenticated.value && appStore.cachedPublicSettings?.registration_enabled === true && !appStore.cachedPublicSettings.backend_mode_enabled)
const dashboardPath = computed(() => resolveCompletedSetupRedirectPath(isAuthenticated.value, authStore.isAdmin, authStore.isObserver))
const showPublicTransitEntry = computed(() => isFeatureFlagEnabled(FeatureFlags.publicTransit))
const showModelPlazaEntry = computed(() => isFeatureFlagEnabled(FeatureFlags.modelPlaza) && (isAuthenticated.value || appStore.cachedPublicSettings?.model_plaza_require_auth !== true))
const currentYear = new Date().getFullYear()

onMounted(() => {
  if (!appStore.publicSettingsLoaded) appStore.fetchPublicSettings()
})
</script>

<style scoped>
.home { width: 100%; max-width: 1600px; margin: 0 auto; font-size: 1.0625rem; }
.home > main { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); margin-inline: 14px; }
.home :deep(.public-nav a) { min-height: 44px; }
.hero {
  --inset: clamp(32px, 5vw, 80px);
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  grid-template-rows: 1fr auto;
  column-gap: var(--inset);
  padding-inline: var(--inset);
  border-radius: 52px;
  background: var(--ritel-blue-container);
  color: var(--ritel-on-blue-container);
  overflow: clip;
}
.hero-text { align-self: end; padding-top: var(--inset); }
.hero-text :deep(h1) { color: var(--ritel-on-primary-container); font-size: clamp(3rem, 6vw, 6rem); line-height: 1.14; white-space: pre-line; }
.hero-text p { max-width: 28em; margin-top: 24px; font-size: clamp(1.125rem, 1.5vw, 1.375rem); overflow-wrap: anywhere; text-wrap: balance; }
.hero-actions { display: flex; flex-wrap: wrap; gap: 10px; padding-block: 32px var(--inset); }
.hero-actions .btn { white-space: normal; text-align: center; text-wrap: balance; }
.hero-second { background: var(--ritel-blue-mid); color: var(--ritel-on-blue-container); }
.hero-stage { grid-area: 1 / 2 / 3 / 3; place-self: end center; max-width: 472px; }
.visora { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 8px 32px; padding: 28px clamp(32px, 5vw, 80px); border-radius: 36px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); font-size: 1.125rem; font-weight: 600; }
.visora :deep(img) { max-width: 100%; height: auto; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .visora:hover :deep(.brand-shape) { transform: translateX(6px); }
}
footer { padding: 24px; color: var(--ritel-muted); font-size: .9375rem; text-align: center; }
@media (max-width: 860px) {
  .hero { border-radius: 36px; column-gap: 12px; }
  .hero-actions .btn { min-height: 48px; padding: 10px 18px; font-size: 1rem; }
  .visora { grid-template-columns: minmax(0, 1fr) auto; column-gap: 18px; padding: 24px; font-size: 1rem; }
  .visora :deep(.brand-shape) { grid-area: 1 / 2 / 3 / 3; }
}
@media (max-width: 680px) {
  .hero { --inset: clamp(20px, 6vw, 32px); grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); }
  .hero-text { grid-column: 1 / -1; padding-top: 32px; }
  .hero-text :deep(h1) { font-size: clamp(2.25rem, 11.5vw, 3.5rem); }
  .hero-text p { margin-top: 16px; font-size: 1.0625rem; }
  .hero-actions { flex-direction: column; align-self: center; padding-block: 24px 32px; }
  .hero-actions .btn { padding-inline: 10px; }
  .hero-stage { grid-row: 2; max-width: 190px; }
  .home :deep(.public-logo) { flex-basis: 86px; }
}
</style>
