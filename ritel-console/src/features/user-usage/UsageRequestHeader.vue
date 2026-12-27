<template>
  <header class="usage-request">
    <BrandShape v-bind="markFor(model || String(id))" :size="40" aria-hidden="true"><ModelIcon :model="model || ''" size="19px" /></BrandShape>
    <div class="min-w-0">
      <div class="request-model"><strong>{{ model || `#${id}` }}</strong><span v-if="group">{{ group }}</span><slot /></div>
      <time v-if="time" :datetime="createdAt">{{ time }} <span>{{ browserTimezone() }}</span></time>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import { markFor } from '@/brand/shapes'
import { browserTimezone, formatTimestamp } from '@/utils/consoleDisplay'

const props = defineProps<{ id: number; model: string; createdAt: string; group?: string }>()
const time = computed(() => formatTimestamp(props.createdAt))
</script>

<style scoped>
.usage-request { display: flex; align-items: center; gap: 10px; overflow-wrap: anywhere; }
.request-model { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 10px; }
.request-model span, time { color: var(--ritel-muted); font-size: .8125rem; }
time { display: flex; flex-wrap: wrap; gap: 0 8px; }
</style>
