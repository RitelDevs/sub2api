<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { cash, filtered, number, totalCost, type OverviewEvents, type Summary } from './book'
import { firstDay, sampleDay } from '../usage-fixtures'
import ReceiptSlip from './ReceiptSlip.vue'
import RequestRows from './RequestRows.vue'
import SpendChart from './SpendChart.vue'

const props = defineProps<{ summary: Summary }>()
const emit = defineEmits<OverviewEvents>()
const date = ref(sampleDay)
const selection = ref('')
const rows = computed(() => filtered(props.summary.rows, { date: date.value }))
const current = computed(() => rows.value.find((row) => row.id === selection.value) ?? rows.value[0])
function selectDate(value: string) {
  date.value = value
  selection.value = ''
}
function step(value: number) {
  const day = new Date(date.value + 'T12:00:00Z')
  day.setUTCDate(day.getUTCDate() + value)
  selectDate(day.toISOString().slice(0, 10))
}
function inspect(row: (typeof rows.value)[number]) {
  selection.value = row.id
  if (window.matchMedia('(max-width: 850px)').matches) emit('receipt', row)
}
</script>
<template>
  <section class="ledger-view">
    <div class="ledger-main">
      <header class="headline">
        <h1>{{ date === sampleDay ? '今日账目' : '每日账目' }}</h1>
        <div class="day-switch">
          <button aria-label="前一天" :disabled="date === firstDay(30)" @click="step(-1)">
            <Icon name="chevronLeft" size="sm" />
          </button>
          <time>{{ Number(date.slice(5, 7)) }} 月 {{ Number(date.slice(-2)) }} 日</time>
          <button aria-label="后一天" :disabled="date === sampleDay" @click="step(1)">
            <Icon name="chevronRight" size="sm" />
          </button>
        </div>
      </header>
      <div class="ledger-totals">
        <button @click="emit('records', { date })">
          <span>当日实扣 · {{ number(rows.length) }} 笔</span
          ><strong>{{ cash(totalCost(rows), 6) }}</strong>
        </button>
        <div>
          <span>钱包余额</span><strong>{{ cash(summary.balance, 2) }}</strong>
        </div>
        <button class="primary" @click="emit('connect')"><Icon name="link" size="sm" />接入应用</button>
      </div>
      <div class="row-title">
        <h2>近 30 天实扣</h2>
        <button class="text-link" @click="emit('usage')">
          用量分析<Icon name="arrowRight" size="xs" />
        </button>
      </div>
      <SpendChart :rows="summary.rows" :days="30" bars @inspect="selectDate" />
      <div class="row-title">
        <h2>请求明细</h2>
        <button class="text-link" @click="emit('records', { date })">
          查看当日记录<Icon name="arrowRight" size="xs" />
        </button>
      </div>
      <RequestRows :rows="rows.slice(0, 6)" :selected="current?.id" @choose="inspect" />
    </div>
    <aside v-if="current" class="printer">
      <div class="slot" />
      <div class="paper"><ReceiptSlip :row="current" /></div>
      <button class="text-link" @click="emit('records', { key: current.keyId, date })">
        同一密钥的当日请求<Icon name="arrowRight" size="xs" />
      </button>
    </aside>
  </section>
</template>
<style scoped>
.ledger-view {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(295px, 28vw, 366px);
  gap: clamp(40px, 6vw, 86px);
  align-items: start;
}
.ledger-main {
  min-width: 0;
}
.day-switch {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 14px;
  font-weight: 500;
}
.day-switch button {
  display: grid;
  place-items: center;
  width: 35px;
  height: 35px;
  border-radius: 50%;
}
.day-switch button:hover {
  background: var(--wash);
}
.ledger-totals {
  display: flex;
  align-items: flex-end;
  gap: clamp(18px, 4.4vw, 65px);
  flex-wrap: wrap;
  padding: 25px 0 32px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.ledger-totals > *:not(.primary) {
  display: grid;
  gap: 7px;
  text-align: left;
}
.ledger-totals span {
  color: var(--muted);
  font-size: 13px;
}
.ledger-totals strong {
  font: 500 clamp(26px, 2.5vw, 36px) / 1 var(--sans);
  letter-spacing: -0.035em;
}
.ledger-totals button:first-child strong {
  font-size: clamp(32px, 3.6vw, 52px);
}
.ledger-totals .primary {
  margin-left: auto;
}
.printer {
  text-align: center;
  position: sticky;
  top: 110px;
}
.slot {
  height: 19px;
  border-radius: 10px;
  background: #12110e;
  box-shadow:
    inset 0 3px 6px #050503,
    0 -2px 0 #0006,
    0 1px 0 #fff7;
  border: 4px solid #34312c;
}
.paper {
  text-align: left;
  filter: drop-shadow(0 13px 18px #251c1224);
  width: 92%;
  margin: -9px auto 22px;
}
.row-title {
  margin-top: 24px;
}
.ledger-main {
  --bar-color: #976b47;
}
.ledger-main :deep(.positions button:has(.hot)) span {
  opacity: 1;
}
[data-theme='dark'] .ledger-main {
  --bar-color: #e4b681;
}
@media (max-width: 850px) {
  .ledger-view {
    display: block;
  }
  .printer {
    display: none;
  }
  .ledger-totals {
    justify-content: flex-start;
    gap: 20px 28px;
  }
  .ledger-totals .primary {
    margin-left: auto;
  }
}
@media (max-width: 590px) {
  .ledger-totals {
    padding: 20px 0;
    justify-content: space-between;
    gap: 20px 6px;
  }
  .ledger-totals .primary {
    flex-basis: 100%;
  }
  .ledger-totals button:first-child strong {
    font-size: 30px;
  }
  .ledger-totals strong {
    font-size: 25px;
  }
  .ledger-totals span {
    font-size: 12px;
  }
  .day-switch {
    font-size: 12px;
    gap: 2px;
  }
  .day-switch button {
    width: 28px;
  }
}
</style>
