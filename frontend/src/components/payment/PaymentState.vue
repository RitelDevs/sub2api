<template>
  <section class="state">
    <BrandShape :shape="look.shape" :tone="look.tone" :size="104" :class="{ 'is-turning': kind === 'waiting' }" :role="kind === 'waiting' ? 'status' : undefined" :aria-label="kind === 'waiting' ? t('common.loading') : undefined">
      <Icon v-if="look.icon" :name="look.icon" size="xl" :stroke-width="2.5" aria-hidden="true" />
    </BrandShape>
    <component :is="as" v-if="title" class="state-title">{{ title }}</component>
    <p v-if="hint" class="state-hint">{{ hint }}</p>
    <slot />
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'

const props = withDefaults(defineProps<{ kind: 'waiting' | 'success' | 'expired' | 'failed'; title?: string; hint?: string; as?: 'h1' | 'h2' | 'p' }>(), { title: '', hint: '', as: 'h2' })
const { t } = useI18n()
const looks = {
  waiting: { shape: 'cookie9', tone: 'primary', icon: undefined },
  success: { shape: 'burst', tone: 'leaf', icon: 'check' },
  expired: { shape: 'cookie4', tone: 'gold', icon: 'clock' },
  failed: { shape: 'clover', tone: 'orange', icon: 'x' },
} as const
const look = computed(() => looks[props.kind])
</script>

<style scoped>
.state { display: grid; justify-items: center; gap: 12px; padding: 20px 0; text-align: center; }
.state-title { margin-top: 10px; font-size: 1.625rem; font-weight: 700; line-height: 1.3; }
.state-hint { max-width: 34em; overflow-wrap: anywhere; }
.is-turning { animation: ritel-turn 9s linear infinite; }
@media (prefers-reduced-motion: reduce) { .is-turning { animation: none; } }
</style>
