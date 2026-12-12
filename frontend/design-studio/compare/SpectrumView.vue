<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import SpectrumPane from '@/design/console/prism/workspace/SpectrumPane.vue'
import SpectrumSwitch from '@/design/console/prism/workspace/SpectrumSwitch.vue'
import type { PrismPalette } from '@/design/console/prism/preferences'
import { firstDay, sampleDay } from '../usage-fixtures'
import {
  allowance,
  cash,
  number,
  totalCost,
  windows,
  type Summary,
  type OverviewEvents,
  type Period,
} from './book'
import RequestRows from './RequestRows.vue'
import SpendChart from './SpendChart.vue'

const props = defineProps<{ summary: Summary; motion: boolean; palette: PrismPalette }>()
defineEmits<OverviewEvents>()
const ranges = [7, 14, 30].map((value) => ({ value, label: `${value} 天` }))
const days = ref(7)
const period = ref<Period>('5h')
const spend = computed(() =>
  totalCost(props.summary.rows.filter((row) => row.time >= firstDay(days.value))),
)
const keys = computed(() =>
  props.summary.availableKeys.map((key) => ({
    ...key,
    reading: allowance(props.summary, key.id, period.value),
  })),
)
</script>
<template>
  <section class="spectrum-view">
    <header class="headline">
      <h1 data-testid="home-greeting">晚上好，<span>Ritel</span></h1>
      <button class="primary" @click="$emit('connect')"><Icon name="link" size="sm" />接入应用</button>
    </header>
    <SpectrumPane class="optical-surface" :motion="motion" :palette="palette">
      <div class="numbers">
        <div class="balance">
          <span>钱包余额 <small>USD</small></span
          ><strong><i>$</i>{{ summary.balance.toFixed(2) }}</strong>
        </div>
        <button @click="$emit('records', { date: sampleDay })">
          <span>今日实扣 <Icon name="chevronRight" size="xs" /></span
          ><strong>{{ cash(summary.cost) }}</strong>
        </button>
        <button @click="$emit('records', { date: sampleDay })">
          <span>今日请求 <Icon name="chevronRight" size="xs" /></span
          ><strong>{{ number(summary.today.length) }}</strong>
        </button>
        <button @click="$emit('usage')">
          <span>今日 Token <Icon name="chevronRight" size="xs" /></span
          ><strong>{{ number(summary.tokens) }}</strong>
        </button>
      </div>
      <div class="chart-tools">
        <button class="trend-title" @click="$emit('usage')">
          消费走势 <span :key="days">{{ cash(spend, 2) }}</span
          ><Icon name="chevronRight" size="xs" />
        </button>
        <SpectrumSwitch v-model="days" :options="ranges" label="消费周期" :motion="motion" />
      </div>
      <SpendChart
        :rows="summary.rows"
        :days="days"
        :motion="motion"
        @inspect="$emit('records', { date: $event })"
      />
    </SpectrumPane>
    <div class="lower">
      <section class="recent">
        <div class="row-title">
          <h2>最近请求</h2>
          <button class="text-link" @click="$emit('records', {})">
            全部记录<Icon name="arrowRight" size="xs" />
          </button>
        </div>
        <RequestRows :rows="summary.rows.slice(0, 5)" @choose="$emit('receipt', $event)" />
      </section>
      <section class="allowances">
        <div class="row-title">
          <h2>密钥剩余额度</h2>
          <select v-model="period" class="quiet-select" aria-label="额度周期">
            <option v-for="choice in windows" :key="choice.value" :value="choice.value">
              {{ choice.label }}
            </option>
          </select>
        </div>
        <button
          v-for="key in keys.slice(0, 3)"
          :key="key.id"
          class="allowance"
          @click="$emit('records', { key: key.id })"
        >
          <span
            ><Icon name="key" size="xs" />{{ key.name }}<strong>{{ key.reading.percent }}%</strong></span
          >
          <i
            ><i :style="{ transform: `scaleX(${Math.max(0, Math.min(100, key.reading.percent)) / 100})` }"
          /></i>
        </button>
        <button class="text-link" @click="$emit('keys')">
          管理密钥<Icon name="arrowRight" size="xs" />
        </button>
      </section>
    </div>
  </section>
</template>
<style scoped>
.headline h1 span {
  font-size: 1.13em;
}
.headline {
  margin-bottom: 48px;
}
.headline .primary {
  z-index: 1;
}
.optical-surface :deep(.spectrum-body) {
  padding: 30px 0 12px;
}
.numbers {
  display: grid;
  grid-template-columns: 1.48fr 1fr 0.88fr 0.96fr;
  align-items: center;
  margin: 0 34px 23px;
  padding-bottom: 26px;
  border-bottom: 1px solid var(--line);
}
.numbers button,
.balance {
  text-align: start;
  display: grid;
  gap: 9px;
}
.numbers span {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font: 500 13px var(--sans);
}
.numbers small {
  font: 11px var(--mono);
  color: var(--subtle);
}
.numbers button {
  border-inline-start: 1px solid var(--line);
  padding: 2px 0 2px clamp(22px, 3vw, 50px);
}
.numbers button:hover span,
.trend-title:hover {
  color: var(--accent-ink);
}
.numbers strong {
  font: 500 32px / 1.12 var(--sans);
}
.balance strong {
  font-size: 60px;
  font-weight: 450;
  line-height: 1;
}
.balance i {
  font-style: normal;
  font-size: 0.65em;
  vertical-align: 13%;
  margin-right: 4px;
  color: var(--muted);
}
.chart-tools,
.trend-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.trend-title {
  font: 500 14px var(--sans);
}
.trend-title span {
  font: 500 14px var(--mono);
  color: var(--muted);
  min-width: 7ch;
  text-align: start;
}
.chart-tools {
  justify-content: space-between;
  margin: 0 34px -3px;
  position: relative;
  z-index: 1;
}
.lower {
  display: grid;
  grid-template-columns: minmax(0, 1.88fr) minmax(260px, 1fr);
  gap: clamp(32px, 5vw, 78px);
  margin: 30px 2px 0;
}
.lower .row-title {
  margin-bottom: 5px;
}
.recent {
  min-width: 0;
}
.allowance {
  width: 100%;
  display: grid;
  gap: 11px;
  padding: 10px 0 13px;
  --bar: #9ab8e4;
}
.allowance:nth-child(3) {
  --bar: #bc9fe5;
}
.allowance:nth-child(4) {
  --bar: #74c7b7;
}
[data-theme='light'] .allowance {
  --bar: #5173aa;
}
[data-theme='light'] .allowance:nth-child(3) {
  --bar: #9167bf;
}
[data-theme='light'] .allowance:nth-child(4) {
  --bar: #348577;
}
.allowance span {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13px;
}
.allowance svg {
  color: var(--bar);
}
.allowance:hover span {
  color: var(--accent-ink);
}
.allowance strong {
  font: 500 12px var(--mono);
  margin-left: auto;
}
.allowance i {
  display: block;
  border-radius: 2px;
  height: 4px;
  background: var(--line);
}
.allowance i i {
  background: linear-gradient(90deg, color-mix(in srgb, var(--bar) 55%, transparent), var(--bar));
  transform-origin: left;
  transition: transform 440ms var(--prism-spring-ease);
  animation: quota 540ms 140ms cubic-bezier(0.23, 1, 0.32, 1) backwards;
}
.allowances > .text-link {
  margin-top: 9px;
}
@keyframes quota {
  from {
    transform: scaleX(0);
  }
}
@keyframes read-spend {
  from {
    opacity: 0.45;
    transform: translateY(4px);
    color: var(--accent-ink);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .trend-title span {
    animation: read-spend 260ms cubic-bezier(0.18, 0.86, 0.24, 1);
  }
  .numbers button svg,
  .trend-title svg {
    transition: transform 320ms var(--prism-spring-ease);
  }
  .numbers button:hover svg,
  .trend-title:hover svg {
    transform: translateX(3px);
  }
}
@media (max-width: 1070px) {
  .numbers strong {
    font-size: 25px;
  }
  .balance strong {
    font-size: 49px;
  }
}
@media (max-width: 910px) {
  .numbers {
    margin: 0 24px 20px;
  }
  .chart-tools {
    margin: 0 24px;
  }
  .numbers button {
    padding-left: 18px;
  }
  .lower {
    grid-template-columns: minmax(0, 1.4fr) minmax(222px, 1fr);
    gap: 32px;
  }
}
@media (max-width: 730px) {
  .lower {
    grid-template-columns: 1fr;
    gap: 24px;
    margin-top: 21px;
  }
  .numbers {
    margin: 0 18px 14px;
    grid-template-columns: repeat(3, 1fr);
    gap: 15px 8px;
    padding-bottom: 19px;
  }
  .numbers button {
    padding: 0;
    border: 0;
  }
  .numbers strong {
    font-size: 18px;
  }
  .balance {
    grid-column: 1/-1;
    gap: 6px;
  }
  .balance strong {
    font-size: 46px;
  }
  .numbers button span {
    font-size: 11px;
  }
  .numbers button svg {
    display: none;
  }
  .numbers button {
    gap: 4px;
  }
  .chart-tools {
    margin: 0 16px;
    gap: 5px;
    flex-wrap: wrap;
  }
  .trend-title {
    gap: 6px;
    font-size: 12px;
  }
  .trend-title span {
    font-size: 12px;
  }
  .optical-surface :deep(.spectrum-body) {
    padding: 20px 0 6px;
  }
  .trend-title svg {
    display: none;
  }
}
@media (max-width: 365px) {
  .numbers button strong {
    font-size: 16px;
  }
  .numbers {
    margin-inline: 13px;
  }
  .trend-title span {
    display: none;
  }
  .chart-tools {
    margin: 0 12px;
  }
}
</style>
