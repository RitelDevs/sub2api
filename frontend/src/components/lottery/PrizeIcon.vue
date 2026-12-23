<template>
  <BrandShape class="prize-icon" :shape="kind === 'balance' ? 'cookie9' : kind === 'subscription' ? 'clover' : 'burst'" :tone="tone" :size="size" aria-hidden="true">
    <Icon :name="kind === 'balance' ? 'dollar' : kind === 'subscription' ? 'badge' : 'gift'" :style="{ width: '46%', height: '46%' }" />
  </BrandShape>
</template>

<script setup lang="ts">
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import type { BrandTone } from '@/brand/shapes'

withDefaults(defineProps<{ kind: 'balance' | 'subscription' | 'text'; tone?: BrandTone; size?: number }>(), { tone: 'primary', size: 48 })
</script>
