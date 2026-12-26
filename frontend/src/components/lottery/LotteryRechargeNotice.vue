<template>
  <section v-if="pools.length" class="notice" :aria-label="t(`lottery.rechargeNotice.${source}Title`)">
    <header>
      <BrandShape shape="burst" tone="blue" :size="44"><Icon name="gift" size="md" /></BrandShape>
      <strong>{{ t(`lottery.rechargeNotice.${source}Title`) }}</strong>
      <router-link to="/lottery" class="btn btn-sm notice-link">{{ t('lottery.rechargeNotice.viewPools') }}</router-link>
    </header>
    <ul>
      <li v-for="pool in pools" :key="pool.id">
        <p class="notice-pool"><strong>{{ pool.name }}</strong><span v-if="pool.available > 0">{{ t('lottery.pendingPool', { count: pool.available }) }}</span></p>
        <p>{{ t(lotteryRuleKey(pool), { amount: money(pool.threshold) }) }}</p>
        <p v-if="pool.mode === 'cumulative'" class="tabular-nums">{{ t('lottery.progress') }} {{ money(pool.progress) }} / {{ money(pool.threshold) }} USD</p>
        <p v-if="!pool.draw_enabled" class="font-semibold">{{ t('lottery.rechargeNotice.drawPaused') }}</p>
        <p v-else-if="!pool.prizes.some(prize => prize.available)" class="font-semibold">{{ t('lottery.noPrizes') }}</p>
        <p v-if="pool.debt > 0" class="font-semibold">{{ t('lottery.rechargeNotice.debtHint', { count: pool.debt }) }}</p>
      </li>
    </ul>
    <details>
      <summary>{{ t('lottery.rules') }}</summary>
      <p>{{ t(`lottery.rechargeNotice.${source}Hint`) }}</p>
      <p v-if="pools.length > 1">{{ t('lottery.rechargeNotice.multiplePools') }}</p>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { lotteryRuleKey } from '@/api/lottery'
import { useLotteryStore } from '@/stores/lottery'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ source: 'recharge' | 'redeem' }>()

const { t, locale } = useI18n()
const lottery = useLotteryStore()
const pools = computed(() => lottery.enabled && Array.isArray(lottery.pools)
  ? lottery.pools.filter(pool => pool.grant_enabled && (pool.mode === 'single' || pool.mode === 'cumulative'))
  : [])
const money = (amount: number) => amount.toLocaleString(locale.value, { maximumFractionDigits: 8 })

onMounted(() => { void lottery.refresh() })
</script>

<style scoped>
.notice { min-width: 0; padding: 22px 24px; border-radius: 36px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); font-size: .9375rem; }
.notice header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.notice header strong { flex: 1 1 8rem; font-size: 1.0625rem; }
.notice-link { background: var(--ritel-blue-mid); color: var(--ritel-on-blue-container); }
.notice ul { display: grid; gap: 14px; margin-top: 16px; }
.notice-pool { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; font-weight: 600; overflow-wrap: anywhere; }
.notice summary { width: fit-content; min-height: 44px; margin-bottom: -10px; padding-block: 10px; cursor: pointer; font-weight: 600; }
.notice details p { padding-block: 4px; }
</style>
