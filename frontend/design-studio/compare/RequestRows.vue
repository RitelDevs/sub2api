<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import gpt from '@/assets/ccs-apps/openai.svg?inline'
import claude from '@/assets/ccs-apps/claude.svg?inline'
import gemini from '@/assets/ccs-apps/gemini.svg?inline'
import deepseek from '@/assets/ccs-apps/deepseek.svg?inline'
import type { StudioRequest } from '../usage-fixtures'
import { cash, clock, duration, keyName, number, shortDate, tokens } from './book'

defineProps<{ rows: StudioRequest[]; selected?: string; wide?: boolean }>()
defineEmits<{ choose: [row: StudioRequest] }>()
const logos: Record<string, string> = { gpt, claude, gemini, deepseek }
</script>
<template>
  <div class="request-rows" :class="{ wide }">
    <div v-if="wide" class="request-grid table-heading">
      <span>模型</span><span>时间 · UTC</span><span>密钥</span><span>Token</span><span>耗时</span
      ><span>实扣 / USD</span>
    </div>
    <button
      v-for="row in rows"
      :key="row.id"
      class="request-grid"
      :data-id="row.id"
      :aria-pressed="selected ? selected === row.id : undefined"
      @click="$emit('choose', row)"
    >
      <span class="model-name"
        ><img :data-openai="row.model.startsWith('gpt')" :src="logos[row.model.split('-')[0]]" alt="" />{{
          row.model
        }}</span
      >
      <time :datetime="row.time + 'Z'"
        ><span v-if="wide">{{ shortDate(row.time) }}</span
        >{{ clock(row) }}</time
      >
      <span class="key-cell">{{ keyName(row.keyId) }}</span>
      <span v-if="wide" class="token-cell">{{ number(tokens(row)) }}</span>
      <span class="duration">{{ duration(row.ms) }}</span>
      <strong>{{ cash(row.cost, 7) }}</strong
      ><Icon name="chevronRight" size="xs" />
    </button>
    <p v-if="!rows.length" class="no-requests">当前条件下没有请求。</p>
  </div>
</template>
<style scoped>
.request-rows {
  container: rows / inline-size;
}
.request-grid {
  display: grid;
  width: 100%;
  grid-template-columns: minmax(145px, 1.75fr) 0.9fr 0.85fr 0.7fr 82px 12px;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 2px;
  text-align: left;
  border-bottom: 1px solid var(--line);
  font: 12px var(--mono);
  color: var(--muted);
  transition: background 0.18s ease-out;
}
.request-grid strong {
  color: var(--ink);
  text-align: right;
  font-weight: 500;
  white-space: nowrap;
}
.request-grid .model-name {
  font: 500 13px var(--sans);
  color: var(--ink);
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.model-name img {
  width: 19px;
  height: 19px;
  flex-shrink: 0;
}
[data-theme='dark'] .model-name img[data-openai='true'] {
  filter: invert(1);
}
.key-cell {
  font: 12px var(--sans);
}
.request-grid time span {
  margin-inline-end: 0.5em;
}
.wide .request-grid {
  grid-template-columns: minmax(155px, 1.6fr) 1.3fr 0.8fr 0.76fr 0.72fr 90px 14px;
}
.wide .table-heading {
  min-height: 38px;
  font: 12px var(--sans);
}
.table-heading span:last-child {
  text-align: right;
}
button.request-grid:is(:hover, [aria-pressed='true']) {
  background: var(--wash);
}
.request-grid[aria-pressed='true'] strong,
.request-grid[aria-pressed='true'] svg {
  color: var(--accent-ink);
}
.no-requests {
  color: var(--muted);
  padding: 20px 0;
}
@container rows (max-width:770px) {
  .wide .request-grid {
    grid-template-columns: 1.7fr 1.1fr 0.8fr 90px 12px;
  }
  .wide .token-cell,
  .wide .duration,
  .wide .table-heading {
    display: none;
  }
}
@container rows (max-width:605px) {
  .request-grid,
  .wide .request-grid {
    grid-template-columns: 1.5fr 1fr 80px 12px;
    gap: 8px;
  }
  .duration,
  .key-cell {
    display: none;
  }
}
@container rows (max-width:448px) {
  .request-grid,
  .wide .request-grid {
    grid-template-columns: minmax(0, 1fr) auto 12px;
    row-gap: 4px;
    min-height: 62px;
  }
  .request-grid time {
    grid-row: 2;
    grid-column: 1;
    padding-left: 29px;
    font-size: 11px;
  }
  .request-grid strong {
    grid-row: 1/3;
    grid-column: 2;
  }
  .request-grid svg {
    grid-row: 1/3;
    grid-column: 3;
  }
  .request-grid .model-name {
    font-size: 12px;
  }
}
</style>
