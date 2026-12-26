<template>
  <details class="rewards">
    <summary class="w-fit gap-2 font-semibold"><Icon name="gift" size="md" />{{ t('billing.rewards') }}</summary>
    <LotteryRechargeNotice :source="source" />
  </details>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import LotteryRechargeNotice from '@/components/lottery/LotteryRechargeNotice.vue'

defineProps<{ source: 'recharge' | 'redeem' }>()
const { t } = useI18n()
</script>

<style scoped>
/* The notice owns pool eligibility and refreshes it even while folded. */
.rewards:not(:has(> section)) { display: none; }
.rewards > summary { padding-inline-start: 18px; color: var(--ritel-primary); }
</style>
