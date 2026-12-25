<template>
  <div v-if="hasHomeContent" class="min-h-screen">
    <iframe v-if="isHomeContentUrl" :src="homeContent.trim()" class="h-screen w-full border-0" allowfullscreen :title="BRAND_NAME"></iframe>
    <div v-else v-html="homeContent"></div>
  </div>
  <div v-else class="home" :class="{ compact: compactHomeEnabled }" :data-testid="compactHomeEnabled ? 'compact-home' : undefined">
    <PublicHeader>
      <template v-if="docUrl || showModelPlazaEntry || showPublicTransitEntry" #default>
        <router-link v-if="showModelPlazaEntry" to="/model-plaza">{{ t('home.models') }}</router-link>
        <router-link v-if="showPublicTransitEntry" to="/public/transit">{{ t('publicTransit.nav') }}</router-link>
        <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer">{{ t('home.docs') }}</a>
      </template>
      <template #action><router-link :to="dashboardPath" class="btn btn-primary">{{ isAuthenticated ? t('home.dashboard') : t('home.login') }}</router-link></template>
    </PublicHeader>
    <main>
      <section class="hero">
        <div class="hero-text">
          <AppHeading variant="hero" as="h1">{{ t('home.heroTitle') }}</AppHeading>
          <p>{{ siteSubtitle }}</p>
          <div class="hero-actions">
            <router-link :to="dashboardPath" class="btn btn-primary btn-lg">{{ isAuthenticated ? t('home.goToDashboard') : t('home.getStarted') }}</router-link>
            <router-link v-if="showModelPlazaEntry" to="/model-plaza" class="btn btn-lg hero-second">{{ t('home.seeModels') }}</router-link>
            <a v-else-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="btn btn-lg hero-second">{{ t('home.viewDocs') }}</a>
          </div>
        </div>
        <BrandStage class="hero-stage" />
      </section>

      <template v-if="!compactHomeEnabled">
        <section class="developer">
          <div class="developer-text">
            <AppHeading variant="hero" as="h2">{{ t('home.devTitle') }}</AppHeading>
            <p>{{ t('home.devText') }}</p>
            <router-link class="btn btn-secondary mt-5" to="/key-usage">{{ t('keyUsage.title') }}<Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
          </div>
          <div class="developer-demo">
            <div class="endpoint">
              <code>{{ apiBaseUrl }}</code>
              <button type="button" class="btn btn-primary home-api-copy" :aria-label="copied ? t('common.copied') : t('home.copyEndpoint')" @click="copyToClipboard(apiBaseUrl)">{{ copied ? t('home.copied') : t('home.copy') }}</button>
            </div>
            <div class="sample">
              <SegmentedControl v-model="sample" :options="samples" :label="t('home.examples')" />
              <pre tabindex="0" :aria-label="samples.find(item => item.value === sample)?.label"><code>{{ code }}</code></pre>
              <button class="btn btn-ghost btn-sm copy-code" type="button" @click="copyExample(code)">
                <Icon :name="codeCopied ? 'check' : 'copy'" size="sm" aria-hidden="true" />{{ codeCopied ? t('home.copied') : t('home.copyCode') }}
              </button>
            </div>
          </div>
        </section>

        <section class="entries">
          <router-link v-if="showModelPlazaEntry" to="/model-plaza" class="entry entry-models">
            <AppHeading variant="page" as="h2">{{ t('home.models') }}</AppHeading><p>{{ t('home.modelsHint') }}</p>
            <span class="entry-bars" aria-hidden="true"><i v-for="height in [38, 52, 30, 82, 44, 60]" :key="height" :style="{ height: `${height}%` }" /></span>
          </router-link>
          <a :href="visoraHref" class="entry entry-visora"><span class="entry-flower" aria-hidden="true"><i /></span><BrandLogo mark="visora" :height="64" /><p>{{ t('home.visoraHint') }}</p><span class="entry-go"><Icon name="arrowRight" size="lg" /></span></a>
          <router-link v-if="showPublicTransitEntry" to="/public/transit" class="entry entry-transit"><AppHeading variant="section" as="h2">{{ t('publicTransit.nav') }}</AppHeading><p>{{ t('home.transitHint') }}</p><BrandShape shape="cookie4" tone="violet" :size="64"><Icon name="arrowRight" size="lg" /></BrandShape></router-link>
          <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="entry entry-guide"><AppHeading variant="section" as="h2">{{ t('home.guide') }}</AppHeading><p>{{ t('home.guideHint') }}</p><BrandShape shape="clover8" tone="solid" :size="64"><Icon name="arrowRight" size="lg" /></BrandShape></a>
        </section>
      </template>
    </main>
    <footer class="closing">
      <div v-if="!compactHomeEnabled"><AppHeading variant="hero" as="h2">{{ t('home.closing') }}</AppHeading><router-link :to="dashboardPath" class="btn btn-primary btn-lg">{{ isAuthenticated ? t('home.goToDashboard') : t('home.getStarted') }}</router-link></div>
      <BrandLogo v-if="!compactHomeEnabled" mark="wordmark" class="closing-mark" />
      <p>&copy; {{ currentYear }} ritel.si</p>
    </footer>
  </div>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore, useAppStore } from '@/stores'
import { useClipboard } from '@/composables/useClipboard'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import BrandStage from '@/components/brand/BrandStage.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import { visoraHref } from '@/navigation/consoleNavigation'
import Icon from '@/components/icons/Icon.vue'
import { sanitizeUrl } from '@/utils/url'
import { BRAND_NAME } from '@/utils/branding'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveCompletedSetupRedirectPath } from '@/router/setupRedirect'

const { t } = useI18n()
const { copied, copyToClipboard } = useClipboard()
const { copied: codeCopied, copyToClipboard: copyExample } = useClipboard()
const authStore = useAuthStore()
const appStore = useAppStore()
const siteSubtitle = computed(() => appStore.cachedPublicSettings?.site_subtitle || t('home.heroText'))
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

const sample = ref<'openai' | 'claude' | 'curl'>('openai')
const samples = [{ value: 'openai', label: 'OpenAI SDK' }, { value: 'claude', label: 'Claude Code' }, { value: 'curl', label: 'cURL' }] as const
/** Claude Code 自己会补 /v1，所以给它不带 /v1 的地址。 */
const origin = computed(() => apiBaseUrl.value.replace(/\/+$/, '').replace(/\/v1$/, ''))
const code = computed(() => ({
  openai: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${origin.value}/v1",\n    api_key="YOUR_API_KEY",\n)`,
  claude: `export ANTHROPIC_BASE_URL="${origin.value}"\nexport ANTHROPIC_AUTH_TOKEN="YOUR_API_KEY"\n\nclaude`,
  curl: `curl ${origin.value}/v1/models \\\n  -H "Authorization: Bearer YOUR_API_KEY"`,
})[sample.value])

onMounted(() => {
  if (!appStore.publicSettingsLoaded) appStore.fetchPublicSettings()
})
</script>

<style scoped>
.home { width: 100%; max-width: 1600px; margin: 0 auto; font-size: 1.0625rem; }
.home > main, .closing { margin-inline: 14px; }
.home :deep(h1), .home :deep(h2) { white-space: pre-line; }
.hero { display: flex; min-height: clamp(520px, 48vw, 740px); flex-wrap: wrap; align-items: flex-end; justify-content: space-between; overflow: hidden; border-radius: 52px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.hero-text { min-width: 0; flex: 1 1 46%; align-self: center; padding: clamp(40px, 5.4vw, 84px); }
.hero-text :deep(h1) { color: var(--ritel-on-primary-container); font-size: clamp(3.25rem, 7.6vw, 7.5rem); line-height: 1.14; }
.hero-text p { max-width: 24em; margin: 26px 0 36px; font-size: clamp(1.125rem, 1.5vw, 1.4rem); }
.hero-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.hero-second { background: var(--ritel-blue-mid); color: var(--ritel-on-blue-container); }
.hero-stage { max-width: 580px; flex: 0 1 46%; margin: 0 clamp(0px, 3vw, 48px); }
.developer { display: flex; flex-wrap: wrap; align-items: center; gap: 44px clamp(32px, 5vw, 80px); margin-top: 14px; padding: clamp(36px, 5.4vw, 84px); border-radius: 52px; background: var(--ritel-surface-1); }
.developer-text { flex: 1 1 320px; }
.developer-text :deep(h2), .closing :deep(h2) { font-size: clamp(2.4rem, 4.2vw, 3.9rem); line-height: 1.2; }
.developer-text p { max-width: 24em; margin-top: 20px; color: var(--ritel-muted); }
.developer-demo { min-width: 0; flex: 1.35 1 460px; }
.endpoint { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; padding: 8px 8px 8px 30px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.endpoint code { min-width: 0; background: none; color: inherit; font-family: inherit; font-size: clamp(1rem, 1.8vw, 1.6rem); font-weight: 600; overflow-wrap: anywhere; user-select: all; }
.home-api-copy { min-height: 56px; flex: none; }
.sample { padding: 14px; border-radius: 36px; background: var(--ritel-surface-2); }
.copy-code { display: flex; margin-left: auto; }
.sample pre { min-height: 210px; margin: 0; overflow-x: auto; padding: 22px 16px 12px; background: none; font: 400 .9375rem/1.7 'JetBrains Mono', ui-monospace, monospace; }
.entries { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-auto-rows: minmax(260px, auto); gap: 14px; margin-top: 14px; }
.entry { position: relative; display: flex; grid-column: span 6; flex-direction: column; align-items: flex-start; gap: 10px; overflow: hidden; padding: 32px; border-radius: 40px; transition: border-radius var(--ritel-move-def); }
.entry:hover { border-radius: 60px; }
.entry:active { border-radius: 24px; }
.entry > :deep(.brand-shape) { margin-top: auto; transition: transform var(--ritel-move-def); }
.entry:hover > :deep(.brand-shape) { transform: rotate(45deg); }
.entry:hover > :deep(.brand-shape) svg { transform: rotate(-45deg); }
.entry-models { grid-column: span 5; grid-row: span 2; background: var(--ritel-primary); color: var(--ritel-on-primary); }
.entry-models:last-child, .entry-models:first-child:nth-last-child(2) { grid-row: auto; }
.entry-bars { display: flex; width: 100%; height: 280px; align-items: flex-end; gap: 10px; margin-top: auto; }
.entry-bars i { flex: 1; border-radius: 40px 40px 8px 8px; background: var(--ritel-primary-soft); transition: height .8s var(--ritel-spring-slow, ease-out); }
.entry-bars i:nth-child(4) { background: var(--ritel-primary-container); }
.entry-visora { grid-column: span 7; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.entry-visora:first-child { grid-column: 1 / -1; }
@media (min-width: 861px) {
  .entry-visora:first-child ~ .entry { grid-column: span 6; }
  .entry-visora:first-child + .entry:last-child { grid-column: 1 / -1; }
}
.entry-visora > :deep(img) { position: relative; max-width: 70%; }
.entry-visora p { position: relative; }
.entry-flower { position: absolute; right: -24px; bottom: -60px; width: min(320px, 56%); aspect-ratio: 1; background: var(--ritel-blue-mid); clip-path: var(--ritel-shape-clover8); transition: transform 1.2s var(--ritel-spring-slow, ease-out); }
.entry-flower i { position: absolute; inset: 32%; border-radius: 50%; background: var(--ritel-dot); }
.entry-visora:hover .entry-flower { transform: rotate(45deg); }
.entry-go { display: grid; width: 64px; height: 64px; place-items: center; margin-top: auto; border-radius: 32px; background: var(--ritel-blue); color: var(--ritel-bg); }
.entry-transit { grid-column: span 4; background: var(--ritel-violet-container); color: var(--ritel-on-violet-container); }
.entry-guide { grid-column: span 3; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.entry-visora + .entry-guide { grid-column: span 7; }
.entry-transit:last-child { grid-column: span 7; }
.closing { margin-block: 14px; padding: clamp(32px, 5.4vw, 84px); border-radius: 52px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.closing > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 20px; }
.closing-mark { width: 100%; height: auto !important; margin: clamp(40px, 7vw, 100px) 0 clamp(24px, 4vw, 56px); }
.home.compact .closing { padding-block: 28px; }
@media (max-width: 860px) {
  .hero, .developer, .closing { border-radius: 36px; }
  .hero-text { flex-basis: 100%; }
  .hero-stage { flex-basis: 100%; max-width: 420px; margin-inline: auto; }
  .entry, .entry-models, .entry-visora, .entry-transit, .entry-guide, .entry-visora + .entry-guide { grid-column: 1 / -1; grid-row: auto; }
  .entries { grid-auto-rows: minmax(220px, auto); }
  .endpoint { padding-left: 18px; }
  .entry-transit:last-child { grid-column: 1 / -1; }
}
@media (max-width: 550px) {
  .hero-text, .closing { padding: 32px 24px; }
  .hero-text :deep(h1) { font-size: clamp(2.5rem, 12vw, 3.25rem); }
  .hero-actions .btn, .closing .btn { min-height: 50px; padding: 10px 20px; font-size: 1rem; }
  .developer { padding: 28px 14px 14px; gap: 26px; }
  .developer-text { padding-inline: 10px; }
  .sample { border-radius: 26px; padding: 10px; }
  .sample :deep(.button-group) { width: 100%; }
  .sample :deep(button[role=radio]) { flex: 1 1 auto; padding-inline: 7px; font-size: .875rem; }
  .sample pre { min-height: 0; white-space: pre-wrap; overflow-wrap: anywhere; padding-inline: 8px; font-size: .8125rem; }
  .home-api-copy { min-height: 44px; padding-inline: 16px; }
}
</style>
