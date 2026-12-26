<template>
  <div class="auth">
    <PublicHeader />
    <main class="auth-main">
      <section class="auth-card" :class="{ 'auth-entry': entry }"><slot /><div v-if="$slots.footer" class="auth-footer"><slot name="footer" /></div></section>
      <aside class="auth-art" aria-hidden="true"><BrandStage /></aside>
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useAppStore } from '@/stores'
import BrandStage from '@/components/brand/BrandStage.vue'
import PublicHeader from './PublicHeader.vue'
defineProps<{ entry?: boolean }>()
const appStore = useAppStore()
onMounted(() => appStore.fetchPublicSettings())
</script>

<style scoped>
.auth { display: flex; min-height: 100dvh; flex-direction: column; }
.auth-main { display: grid; width: 100%; max-width: 1600px; flex: 1; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--ritel-gap); margin: 0 auto; padding: 0 14px 14px; }
.auth-card { display: flex; min-width: 0; flex-direction: column; align-items: center; justify-content: safe center; padding: clamp(32px, 4vw, 56px) clamp(22px, 5vw, 80px); border-radius: 52px; background: var(--ritel-surface-1); }
.auth-card > :deep(*) { width: 100%; max-width: 440px; }
.auth-footer { margin-top: 28px; text-align: center; }
.auth-footer :deep(a) { color: var(--ritel-primary); font-weight: 650; }
.auth-art { display: flex; min-width: 0; align-items: flex-end; justify-content: center; overflow: hidden; padding: 60px 40px 0; border-radius: 52px; background: var(--ritel-blue-container); }
.auth-art > * { max-width: min(560px, calc((100dvh - 180px) / 1.08)); }
/* Keep the active control in place as optional fields and providers expand. */
@media (min-width: 961px) {
  .auth-entry { justify-content: flex-start; padding-block-start: clamp(36px, 50dvh - 340px, 180px); }
}
@media (max-width: 960px) {
  .auth-main { max-width: 580px; flex: none; grid-template-columns: minmax(0, 1fr); padding: 0 10px 10px; }
  .auth-art { display: none; }
  .auth-card { padding-block: 32px; border-radius: 36px; }
}
</style>
