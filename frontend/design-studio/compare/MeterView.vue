<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import {
  allowance,
  cash,
  filtered,
  keyName,
  windows,
  type Period,
  type Summary,
  type OverviewEvents,
} from './book'
import RequestRows from './RequestRows.vue'

const props = defineProps<{ summary: Summary }>()
defineEmits<OverviewEvents>()
const period = ref<Period>('5h')
const selected = ref(801)
const controls = computed(() =>
  props.summary.availableKeys.map((key) => ({
    ...key,
    quota: allowance(props.summary, key.id, period.value),
  })),
)
const quota = computed(() => allowance(props.summary, selected.value, period.value))
const recent = computed(() => filtered(props.summary.rows, { key: selected.value }).slice(0, 3))
const ticks = Array.from({ length: 101 }, (_, index) => ({ index, angle: -118 + index * 2.36 }))
const name = computed(() => keyName(selected.value))
</script>
<template>
  <section class="meter-view">
    <header class="headline">
      <h1>密钥用量</h1>
      <div class="options" role="group" aria-label="额度周期">
        <button
          v-for="item in windows"
          :key="item.value"
          :aria-pressed="period === item.value"
          @click="period = item.value"
        >
          {{ item.label }}
        </button>
      </div>
    </header>
    <div class="meter-body">
      <div class="channels">
        <div class="row-title">
          <h2>已启用的密钥</h2>
          <button class="text-link" @click="$emit('keys')">
            全部密钥<Icon name="arrowRight" size="xs" />
          </button>
        </div>
        <button
          v-for="key in controls"
          :key="key.id"
          class="channel"
          :aria-pressed="selected === key.id"
          @click="selected = key.id"
        >
          <Icon name="key" size="sm" /><span
            >{{ key.name }}<small>{{ key.maskedKey }}</small></span
          ><b>{{ key.quota.percent }}%</b><Icon name="chevronRight" size="xs" />
        </button>
        <div class="wallet">
          <span
            >钱包余额<strong>{{ cash(summary.balance, 2) }}</strong></span
          ><button @click="$emit('usage')">
            今日实扣<strong>{{ cash(summary.cost) }}</strong>
          </button>
        </div>
      </div>
      <div class="instrument" :data-low="quota.percent < 15">
        <div class="dial">
          <svg viewBox="0 0 360 318" fill="none" aria-hidden="true">
            <circle cx="180" cy="180" r="171" stroke="var(--line)" />
            <circle cx="180" cy="180" r="162" stroke="var(--line)" opacity=".45" />
            <path d="M42 253A156 156 0 1 1 318 253" stroke="var(--line)" stroke-width="1" />
            <g
              v-for="tick in ticks"
              :key="tick.index"
              :transform="`rotate(${tick.angle},180,180)`"
              :style="{ color: tick.index <= quota.percent && quota.percent ? 'var(--lit)' : 'var(--dim)' }"
            >
              <path
                :d="`M180 31V${tick.index % 10 === 0 ? 55 : tick.index % 5 === 0 ? 49 : 44}`"
                stroke="currentColor"
                :stroke-width="tick.index % 10 === 0 ? 3 : 2"
              />
              <text
                v-if="tick.index % 20 === 0"
                x="180"
                y="70"
                text-anchor="middle"
                fill="var(--muted)"
                :transform="`rotate(${-tick.angle},180,66)`"
              >
                {{ tick.index }}
              </text>
            </g>
            <g class="needle" :style="{ transform: `rotate(${-118 + quota.percent * 2.36}deg)` }">
              <path d="M180 4 175 16H185Z" fill="var(--lit)" />
            </g>
          </svg>
          <div class="dial-reading">
            <span>剩余额度</span><strong>{{ quota.percent }}<em>%</em></strong
            ><small>{{ cash(quota.remaining, 4) }} 可用</small>
          </div>
        </div>
        <div class="readings">
          <h2>{{ name }}</h2>
          <p>{{ quota.resets ? `${quota.resets} UTC 重置` : '累计额度，按总额计算' }}</p>
          <dl>
            <div>
              <dt>已用</dt>
              <dd>{{ cash(quota.spent) }}</dd>
            </div>
            <div>
              <dt>限额</dt>
              <dd>{{ cash(quota.limit) }}</dd>
            </div>
            <div>
              <dt>窗口内请求</dt>
              <dd>{{ quota.count }}</dd>
            </div>
          </dl>
          <button class="primary" @click="$emit('connect', selected)">
            <Icon name="link" size="sm" />{{
              summary.scenario === 'limited' && selected === 801 ? '换用其他密钥' : '接入应用'
            }}
          </button>
        </div>
      </div>
    </div>
    <div class="row-title records">
      <h2>{{ name }} · 最近请求</h2>
      <button class="text-link" @click="$emit('records', { key: selected })">
        查看记录<Icon name="arrowRight" size="xs" />
      </button>
    </div>
    <RequestRows wide :rows="recent" @choose="$emit('receipt', $event)" />
  </section>
</template>
<style scoped>
.meter-body {
  display: grid;
  grid-template-columns: minmax(235px, 0.76fr) minmax(0, 1.85fr);
  gap: clamp(25px, 4vw, 58px);
  align-items: stretch;
}
.channels {
  display: grid;
  grid-template-rows: auto repeat(4, 1fr) auto;
  gap: 3px;
}
.channel {
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  border-radius: 10px;
  padding: 11px 14px;
  min-height: 60px;
  color: var(--muted);
  border: 1px solid transparent;
}
.channel:hover {
  background: var(--wash);
}
.channel[aria-pressed='true'] {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--ink);
  border-color: color-mix(in srgb, var(--accent) 31%, transparent);
}
.channel[aria-pressed='true'] svg {
  color: var(--accent-ink);
}
.channel span {
  font-size: 14px;
  font-weight: 500;
}
.channel small {
  display: block;
  font: 11px var(--mono);
  margin-top: 3px;
  color: var(--subtle);
}
.channel b {
  margin-left: auto;
  font: 500 13px var(--mono);
}
.wallet {
  display: flex;
  align-items: center;
  gap: 25%;
  border-top: 1px solid var(--line);
  padding: 20px 0 0;
  margin-top: 16px;
  white-space: nowrap;
}
.wallet > * {
  font: 12px var(--sans);
  color: var(--muted);
  text-align: left;
}
.wallet strong {
  display: block;
  font: 500 21px var(--sans);
  color: var(--ink);
  margin-top: 6px;
}
.instrument {
  --lit: var(--accent-ink);
  --dim: color-mix(in srgb, var(--muted) 32%, transparent);
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(175px, 0.86fr);
  gap: 25px;
  align-items: center;
  padding: clamp(20px, 3vw, 46px);
  border-radius: 18px;
  background:
    radial-gradient(ellipse at 29% 43%, color-mix(in srgb, var(--lit) 7%, transparent), transparent 69%),
    var(--surface);
  box-shadow:
    inset 0 0 0 1px var(--line),
    inset 0 1px 1px #ffffff12;
}
.instrument[data-low='true'] {
  --lit: var(--warning);
}
.dial {
  position: relative;
}
.dial svg {
  width: 100%;
  display: block;
  mask-image: linear-gradient(black 85%, transparent);
  font: 11px var(--mono);
}
.needle {
  transform-origin: 180px 180px;
  transition: transform 0.35s cubic-bezier(0.25, 1.1, 0.4, 1);
}
.dial-reading {
  position: absolute;
  inset: 24% 0 8%;
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  container: dial / inline-size;
  flex-direction: column;
  color: var(--muted);
  font-size: 13px;
}
.dial-reading strong {
  font: 400 clamp(42px, 22cqw, 85px) / 1 var(--sans);
  color: var(--ink);
  letter-spacing: -0.04em;
}
.dial-reading em {
  font: 400 0.45em var(--mono);
  color: var(--lit);
  vertical-align: 30%;
  margin-left: 4px;
}
.dial-reading small {
  font: 12px var(--mono);
}
.readings h2 {
  font: 400 27px var(--serif);
  margin: 0;
}
.readings p {
  color: var(--muted);
  font-size: 12px;
  margin: 7px 0 27px;
}
.readings dl {
  display: grid;
  gap: 14px;
  margin: 0 0 28px;
}
.readings dl div {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  color: var(--muted);
}
.readings dd {
  margin: 0;
  color: var(--ink);
  font: 500 14px var(--mono);
}
.readings .primary {
  width: 100%;
}
.records {
  margin-top: 37px;
}
@media (max-width: 980px) {
  .instrument {
    padding: 20px;
    gap: 16px;
  }
  .readings h2 {
    font-size: 23px;
  }
  .wallet {
    gap: 30px;
  }
  .meter-body {
    gap: 20px;
  }
}
@media (max-width: 825px) {
  .meter-body {
    grid-template-columns: 1fr;
  }
  .channels {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto;
    gap: 6px;
  }
  .channels .row-title,
  .wallet {
    grid-column: span 2;
  }
  .wallet {
    justify-content: space-between;
    padding: 11px 0 0;
    margin-top: 6px;
  }
  .wallet > * {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .wallet strong {
    font-size: 16px;
    margin: 0;
  }
  .channel {
    padding: 9px 10px;
    gap: 8px;
    border-color: var(--line);
    min-height: 44px;
  }
  .channel small,
  .channel svg:last-child {
    display: none;
  }
  .channel span {
    font-size: 13px;
  }
  .instrument {
    grid-template-columns: 1.25fr 1fr;
  }
}
@media (max-width: 540px) {
  .instrument {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 10px 19px 16px;
  }
  .dial {
    width: min(100%, 240px);
  }
  .readings {
    width: 100%;
    margin-top: -8px;
    text-align: center;
  }
  .readings dl {
    display: flex;
    gap: 5px;
    margin: 10px 0 13px;
    justify-content: space-around;
  }
  .readings dl div {
    display: grid;
    gap: 6px;
    font-size: 11px;
  }
  .readings dd {
    font-size: 13px;
  }
  .readings p {
    margin: 5px 0 10px;
  }
  .channel svg {
    display: none;
  }
  .meter-view .options button {
    font-size: 11px;
    padding: 6px 8px;
  }
  .meter-view .headline h1 {
    font-size: 26px;
  }
  .headline {
    flex-wrap: wrap;
  }
  .channel {
    gap: 4px;
  }
  .wallet {
    gap: 6px;
  }
  .wallet strong {
    font-size: 14px;
  }
}
</style>
