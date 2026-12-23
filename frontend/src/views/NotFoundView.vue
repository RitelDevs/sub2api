<template>
  <div class="lost">
    <PublicHeader />
    <main class="lost-main">
      <!-- 中间的 0 每点一次换一个形状。 -->
      <div class="lost-number ritel-number-display">
        <span aria-hidden="true">4</span>
        <button type="button" :aria-label="t('common.changeShape')" class="lost-zero" @click="next">
          <BrandShape :shape="shapes[index]" tone="dot" size="100%" class="lost-shape" />
          <i />
        </button>
        <span aria-hidden="true">4</span>
      </div>
      <div class="lost-foot">
        <AppHeading variant="hero">{{ t('errors.pageNotFound') }}</AppHeading>
        <div class="flex flex-wrap gap-2">
          <router-link to="/home" class="btn btn-primary btn-lg">{{ t('errors.goHome') }}</router-link>
          <button v-if="canGoBack" type="button" class="btn btn-secondary btn-lg" @click="router.back()">{{ t('errors.goBack') }}</button>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import PublicHeader from '@/components/layout/PublicHeader.vue'

const { t } = useI18n()
const router = useRouter()
const canGoBack = typeof window.history.state?.back === 'string'
const shapes = ['cookie9', 'clover8', 'burst', 'cookie4', 'sunny', 'heart'] as const
const index = ref(0)
function next() { index.value = (index.value + 1) % shapes.length }
</script>

<style scoped>
.lost { display: flex; min-height: 100dvh; flex-direction: column; }
.lost-main { display: flex; width: calc(100% - 28px); max-width: 1572px; flex: 1; flex-direction: column; justify-content: space-between; gap: 32px; margin: 0 auto 14px; padding: clamp(24px, 4vw, 56px); overflow: hidden; border-radius: 52px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.lost-number { display: flex; flex: 1; align-items: center; justify-content: center; gap: .04em; font-size: min(40vw, 58dvh, 640px); line-height: .8; }
.lost-number > span { color: var(--ritel-primary); }
.lost-zero { position: relative; width: .74em; height: .74em; flex: none; cursor: pointer; transition: transform var(--ritel-move-slow); }
.lost-zero:hover { transform: scale(1.06) rotate(12deg); }
.lost-shape { display: block; transition: clip-path var(--ritel-move-slow); animation: ritel-turn 60s linear infinite; }
.lost-zero i { position: absolute; inset: 33%; border-radius: 50%; background: var(--ritel-primary-container); }
.lost-foot { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 24px; }
@media (max-width: 767px) {
  .lost-main { width: calc(100% - 20px); margin-bottom: 10px; border-radius: 36px; }
  .lost-foot :deep(.btn) { flex: 1 1 100%; }
}
@media (prefers-reduced-motion: reduce) { .lost-shape { animation: none; } .lost-zero, .lost-shape { transition: none; } }
</style>
