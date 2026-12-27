<template>
  <BrandShape v-if="medal" :shape="medal.shape" :tone="medal.tone" :size="36" role="img" :aria-label="label" :title="label"><strong class="tabular-nums">{{ rank }}</strong></BrandShape>
  <span v-else class="inline-block w-9 text-center tabular-nums text-ink-muted" :title="label">{{ place ?? '—' }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandShape from '@/components/brand/BrandShape.vue'

const props = defineProps<{ rank: number | null | undefined }>()
const { t } = useI18n()

// 0 表示有这个人，但这段时间没有请求，所以不排名。
const place = computed(() => {
  const value = Math.floor(Number(props.rank))
  return Number.isFinite(value) && value > 0 ? value : null
})
const medals = [{ shape: 'sunny', tone: 'gold', key: 'gold' }, { shape: 'cookie9', tone: 'neutral', key: 'silver' }, { shape: 'clover', tone: 'orange', key: 'bronze' }] as const
const medal = computed(() => place.value ? medals[place.value - 1] : undefined)
const label = computed(() => place.value === null ? t('channelMonitorV2.rank.unranked') : medal.value ? t(`channelMonitorV2.rank.${medal.value.key}`) : t('channelMonitorV2.rank.place', { n: place.value }))
</script>
