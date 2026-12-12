<script setup lang="ts">
import { computed } from 'vue'
import SpectrumChart from '@/design/console/prism/workspace/SpectrumChart.vue'
import { firstDay, type StudioRequest } from '../usage-fixtures'

const props = withDefaults(
  defineProps<{
    rows: StudioRequest[]
    days: number
    bars?: boolean
    motion?: boolean
  }>(),
  { motion: true },
)
defineEmits<{ inspect: [date: string] }>()

const totals = computed(() => {
  const costs = new Map<string, number>()
  for (const row of props.rows) {
    const date = row.time.slice(0, 10)
    costs.set(date, (costs.get(date) ?? 0) + row.cost)
  }
  return costs
})
const points = computed(() =>
  Array.from({ length: props.days }, (_, index) => {
    const date = firstDay(props.days - index)
    return { date, cost: totals.value.get(date) ?? 0 }
  }),
)
</script>
<template>
  <SpectrumChart :points="points" :bars="bars" :motion="motion" @inspect="$emit('inspect', $event)" />
</template>
