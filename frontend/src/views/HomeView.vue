<template>
  <div v-if="hasHomeContent" class="min-h-screen">
    <iframe v-if="isHomeContentUrl" :src="homeContent.trim()" class="h-screen w-full border-0" allowfullscreen :title="BRAND_NAME"></iframe>
    <div v-else v-html="homeContent"></div>
  </div>
  <div v-else class="ritel-home" :class="{ 'ritel-home-compact': compactHomeEnabled }" :data-testid="compactHomeEnabled ? 'compact-home' : undefined">
    <header class="ritel-home-header">
      <nav class="ritel-home-nav">
        <a href="https://ritel.si" class="ritel-brand" aria-label="Ritel.SI">
          <img class="ritel-logo" :src="BRAND_LOGO" alt="" width="64" height="50" />
          <span>{{ BRAND_NAME }}</span>
        </a>
        <div class="home-preferences">
          <ThemeSwitcher />
          <LocaleSwitcher />
        </div>
        <div class="ritel-home-actions">
          <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="ritel-nav-link">{{ t('nav.docs') }}</a>
          <router-link v-if="showModelPlazaEntry" to="/model-plaza" class="ritel-nav-link">{{ t('nav.modelPlaza') }}</router-link>
          <router-link v-if="showPublicTransitEntry" to="/public/transit" class="ritel-nav-link">{{ t('publicTransit.nav') }}</router-link>
          <router-link :to="dashboardPath" class="btn btn-secondary">{{ isAuthenticated ? t('home.dashboard') : t('home.login') }}</router-link>
        </div>
      </nav>
    </header>
    <main class="ritel-home-main">
      <section class="ritel-home-hero">
        <img :src="BRAND_LOGO" alt="" class="ritel-logo ritel-home-symbol" width="180" height="142" />
        <AppHeading variant="hero" as="h1">{{ BRAND_NAME }}</AppHeading>
        <p>{{ siteSubtitle }}</p>
        <div class="ritel-home-cta">
          <router-link :to="dashboardPath" class="btn btn-primary">{{ isAuthenticated ? t('home.goToDashboard') : t('home.getStarted') }}<Icon name="arrowRight" size="md" /></router-link>
          <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t('home.viewDocs') }}</a>
        </div>
      </section>
      <section v-if="!compactHomeEnabled" class="ritel-home-endpoint open-section" aria-label="API endpoint">
        <span>API</span>
        <div class="home-api-address">
          <code>{{ apiBaseUrl }}</code>
          <button
            type="button"
            class="home-api-copy"
            :aria-label="copied ? t('common.copied') : t('home.copyEndpoint')"
            :title="t('home.copyEndpoint')"
            @click="copyToClipboard(apiBaseUrl)"
          >
            <Icon :name="copied ? 'check' : 'copy'" size="md" aria-hidden="true" />
          </button>
        </div>
        <router-link v-if="showModelPlazaEntry" to="/model-plaza" class="ritel-nav-link">{{ t('nav.modelPlaza') }}<Icon name="arrowRight" size="sm" /></router-link>
        <router-link v-if="showPublicTransitEntry" to="/public/transit" class="ritel-nav-link">{{ t('publicTransit.nav') }}</router-link>
      </section>
    </main>
    <footer class="ritel-home-footer">&copy; {{ currentYear }} {{ BRAND_NAME }}</footer>
  </div>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore, useAppStore } from '@/stores'
import { useClipboard } from '@/composables/useClipboard'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import ThemeSwitcher from '@/components/common/ThemeSwitcher.vue'
import Icon from '@/components/icons/Icon.vue'
import { sanitizeUrl } from '@/utils/url'
import { BRAND_LOGO, BRAND_NAME } from '@/utils/branding'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveCompletedSetupRedirectPath } from '@/router/setupRedirect'

const { t } = useI18n()
const { copied, copyToClipboard } = useClipboard()
const authStore = useAuthStore()
const appStore = useAppStore()
const siteSubtitle = computed(() => appStore.cachedPublicSettings?.site_subtitle || 'AI API Gateway')
const docUrl = computed(() => sanitizeUrl(appStore.cachedPublicSettings?.doc_url || appStore.docUrl || ''))
const apiBaseUrl = computed(() => appStore.cachedPublicSettings?.api_base_url || appStore.apiBaseUrl || 'https://api.ritel.si/v1')
const homeContent = computed(() => appStore.cachedPublicSettings?.home_content || '')
const hasHomeContent = computed(() => homeContent.value.trim().length > 0)
const compactHomeEnabled = computed(() => appStore.cachedPublicSettings?.compact_home_enabled === true)
const isHomeContentUrl = computed(() => /^https?:\/\//.test(homeContent.value.trim()))
const isAuthenticated = computed(() => authStore.isAuthenticated)
const dashboardPath = computed(() => resolveCompletedSetupRedirectPath(isAuthenticated.value, authStore.isAdmin, authStore.isObserver))
const showPublicTransitEntry = computed(() => isFeatureFlagEnabled(FeatureFlags.publicTransit))
const showModelPlazaEntry = computed(() => isFeatureFlagEnabled(FeatureFlags.modelPlaza) && (isAuthenticated.value || appStore.cachedPublicSettings?.model_plaza_require_auth !== true))
const currentYear = new Date().getFullYear()

onMounted(() => {
  if (!appStore.publicSettingsLoaded) appStore.fetchPublicSettings()
})
</script>

<style scoped>
.home-preferences { display: flex; align-items: center; gap: 4px; margin-inline-start: auto; }
.ritel-home-endpoint {
  border-block: 1px solid var(--ritel-border);
  padding-block: 20px;
  gap: 16px;
}
.home-api-address { display: flex; align-items: center; min-width: 0; flex: 1; gap: 8px; }
.home-api-address code { flex: 0 1 auto; user-select: all; }
.home-api-copy {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  height: 44px;
  color: var(--ritel-muted);
  border-radius: var(--ritel-radius-control);
  transition: background-color 150ms, color 150ms;
}
.home-api-copy:hover, .home-api-copy:focus-visible { background: var(--theme-hover); color: var(--ritel-fg); }
@media (max-width: 767px) {
  .ritel-home-nav { row-gap: 8px; padding-block: 12px; }
  .ritel-home-actions { width: 100%; gap: 8px 14px; }
  .ritel-home-actions .btn { margin-inline-start: auto; min-height: 44px; }
  .ritel-home-actions .ritel-nav-link { min-height: 44px; }
  .ritel-home-hero { padding-block: clamp(32px, 7svh, 64px); }
  .ritel-home-symbol { width: clamp(96px, 16svh, 140px); height: auto; margin-bottom: 24px; }
  .ritel-home-hero p { margin-top: 20px; }
  .ritel-home-cta { margin-top: 28px; }
  .ritel-home-endpoint { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 12px; padding-block: 12px; }
  .home-api-address { justify-content: space-between; }
  .ritel-home-endpoint .ritel-nav-link { grid-column: 2; min-height: 40px; justify-self: start; }
}
@media (max-width: 359px) {
  .ritel-home-endpoint { grid-template-columns: minmax(0, 1fr); }
  .ritel-home-endpoint .ritel-nav-link { grid-column: 1; }
  .home-api-address code { font-size: 14px; }
}
</style>
