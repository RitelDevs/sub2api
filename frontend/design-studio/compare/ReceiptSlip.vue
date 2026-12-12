<script setup lang="ts">
import { computed } from 'vue'
import ReceiptPaper from '@/design/console/prism/workspace/ReceiptPaper.vue'
import type { StudioRequest } from '../usage-fixtures'
import { cash, keyName, duration, number } from './book'

const props = defineProps<{ row: StudioRequest; client?: string }>()
const fields = computed(() => [
  ...(props.client ? [{ label: '客户端', value: props.client }] : []),
  { label: '模型', value: props.row.model },
  { label: '密钥', value: keyName(props.row.keyId) },
  { label: '耗时', value: duration(props.row.ms) },
])
const charges = computed(() => [
  { label: '输入', amount: props.row.input, price: 2 },
  { label: '缓存读取', amount: props.row.cache, price: 0.3 },
  { label: '输出', amount: props.row.output, price: 8 },
].map(({ label, amount, price }) => ({
  label,
  note: `${number(amount)} × $${price}`,
  value: cash((amount * price) / 1e6, 7),
})))
</script>

<template>
  <ReceiptPaper
    :key="row.id"
    title="请求回执"
    :time="`${row.time.replace('T', ' ')} UTC`"
    :fields="fields"
    breakdown="Token 数 × 每百万单价 / USD"
    :charges="charges"
    :total="{ label: '本次实扣', value: cash(row.cost, 7) }"
    :reference="`${row.id.toUpperCase()} · 示例回执`"
  >
    <template #stamp>RITEL.SI<b>已结算</b>DEMO</template>
  </ReceiptPaper>
</template>
