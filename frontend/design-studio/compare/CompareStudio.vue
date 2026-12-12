<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import RitelLockup from '@/design/console/RitelLockup.vue'
import Icon from '@/components/icons/Icon.vue'
import PrismAnalytics from '@/design/console/prism/workspace/PrismAnalytics.vue'
import PrismSkyline from '@/design/console/prism/workspace/PrismSkyline.vue'
import CompanionWorld from '@/design/console/prism/workspace/CompanionWorld.vue'
import { deskPetUrl, prismUpstreamUrl } from '@/design/console/prism/upstream/credits'
import type { PrismRecordFilter, PrismUsagePreset } from '@/design/console/prism/workspace/analytics'
import { aggregate, firstDay, historyRows, sampleDay, type StudioRequest } from '../usage-fixtures'
import {
  activeKeys,
  allowance,
  cash,
  filtered,
  firstRequest,
  keyName,
  number,
  tokens,
  totalCost,
  variants,
  type Filter,
  type Scenario,
  type Summary,
  type Variant,
} from './book'
import AccessFlow from './AccessFlow.vue'
import LedgerView from './LedgerView.vue'
import MeterView from './MeterView.vue'
import ReceiptSlip from './ReceiptSlip.vue'
import RequestRows from './RequestRows.vue'
import SpectrumView from './SpectrumView.vue'
import VariantPicker from './VariantPicker.vue'
import { useReceiptMotion } from '@/design/console/prism/workspace/useReceiptMotion'

declare const __SPECTRUM_ONLY__: boolean
const standalone = __SPECTRUM_ONLY__
const pages = [
  { id: 'overview', name: '总览', icon: 'grid' },
  { id: 'usage', name: '用量分析', icon: 'chart' },
  { id: 'records', name: '请求记录', icon: 'document' },
  { id: 'keys', name: 'API 密钥', icon: 'key' },
] as const
type Page = (typeof pages)[number]['id'] | 'connect'
const layouts = { spectrum: SpectrumView, ledger: LedgerView, meter: MeterView }
const scenes = [
  { id: 'daily', name: '日常使用' },
  { id: 'new', name: '首次接入' },
  { id: 'limited', name: '额度用尽' },
  { id: 'error', name: '请求失败' },
] as const
const initial = new URLSearchParams(location.search)
const embedded = window.top !== window
const hash = () => new URLSearchParams(location.hash.slice(1))
const variant = ref<Variant>(
  standalone ? 'spectrum' : (variants[Number(initial.get('v') || hash().get('v')) - 1]?.id ?? 'spectrum'),
)
const preferredTheme = ref<'light' | 'dark'>()
const theme = computed(() => preferredTheme.value || (variant.value === 'ledger' ? 'light' : 'dark'))
const palette = computed(() => (theme.value === 'dark' ? 'obsidian' : 'crystal'))
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const effects = ref(true)
const motion = computed(() => effects.value && !reduced.value)
const motionLabel = computed(() => (motion.value ? '关闭动态光效' : '开启动态光效'))
const replay = ref(0)
const current = ref<Page>('overview')
const pageIndex = (page: Page) =>
  page === 'connect' ? pages.length - 1 : pages.findIndex((item) => item.id === page)
const activePage = computed(() => pageIndex(current.value))
const scenario = ref<Scenario>('daily')
const sceneLabel = computed(() => scenes.find((item) => item.id === scenario.value)?.name)
const preset = ref<PrismUsagePreset>('7days')
const criteria = ref<Filter>({})
const limit = ref(18)
const simulated = ref<StudioRequest>()
const client = ref('')
const forKey = ref(801)
const panel = ref<HTMLDialogElement>()
const { openPanel, closePanel } = useReceiptMotion(panel, '.request-grid[data-id],.access-finish')
const modal = ref<'receipt' | 'error' | 'choose'>('receipt')
const inspected = ref<StudioRequest>()
const main = ref<HTMLElement>()
const viewport = ref<HTMLElement>()
const demoRows = computed(() => {
  const previous = scenario.value === 'new' ? [] : historyRows
  return simulated.value ? [simulated.value, ...previous] : previous
})
const availableKeys = computed(() => (scenario.value === 'new' ? activeKeys.slice(0, 1) : activeKeys))
const summary = computed<Summary>(() => {
  const today = filtered(demoRows.value, { date: sampleDay })
  return {
    rows: demoRows.value,
    today,
    scenario: scenario.value,
    balance: (scenario.value === 'new' ? 10 : 42.8) - (simulated.value?.cost ?? 0),
    cost: totalCost(today),
    tokens: today.reduce((total, row) => total + tokens(row), 0),
    availableKeys: availableKeys.value,
  }
})
const reports = computed(() => aggregate(demoRows.value, preset.value))
const records = computed(() => filtered(demoRows.value, criteria.value))
const models = computed(() => [...new Set(demoRows.value.map((row) => row.model))].sort())
const dateLabel = computed(
  () =>
    criteria.value.date?.replace('T', ' ') ||
    [criteria.value.from, criteria.value.to].filter(Boolean).join(' – '),
)

function locationFor(page: Page, filter: Filter = {}) {
  const query = new URLSearchParams({ page })
  for (const [key, value] of Object.entries(filter)) if (value) query.set(key, String(value))
  if (hash().has('v')) query.set('v', String(variants.findIndex((item) => item.id === variant.value) + 1))
  return `#${query}`
}
function restore() {
  const params = hash()
  const page = params.get('page')
  current.value = page === 'connect' ? 'connect' : pages.find((item) => item.id === page)?.id || 'overview'
  const keyId = Number(params.get('key'))
  criteria.value = {
    model: params.get('model') || undefined,
    key: keyId || undefined,
    date: params.get('date') || undefined,
    from: params.get('from') || undefined,
    to: params.get('to') || undefined,
  }
  if (current.value === 'connect') forKey.value = keyId || 801
  limit.value = 18
  panel.value?.close()
}
function go(page: Page, filter: Filter = {}, replace = false) {
  const destination = locationFor(page, filter)
  if (location.hash !== destination) {
    if (replace) history.replaceState(null, '', destination)
    else history.pushState(null, '', destination)
  }
  restore()
  viewport.value?.scrollTo(0, 0)
}
function compare(id: Variant) {
  variant.value = id
  preferredTheme.value = undefined
  const value = String(variants.findIndex((item) => item.id === id) + 1)
  const url = new URL(location.href)
  url.searchParams.set('v', value)
  try {
    history.replaceState(null, '', url)
  } catch {
    const params = hash()
    params.set('v', value)
    history.replaceState(null, '', `#${params}`)
  }
  if (current.value !== 'overview' && current.value !== 'connect') go('overview')
  else viewport.value?.scrollTo(0, 0)
}
function changeScene(value: Scenario) {
  scenario.value = value
  simulated.value = undefined
  client.value = ''
  forKey.value = 801
  replay.value++
  go(value === 'new' ? 'connect' : 'overview', {}, true)
}
function filterBy(value: Filter) {
  go('records', { ...criteria.value, ...value }, true)
}
function drilldown(filter: PrismRecordFilter) {
  const days = preset.value === '30days' ? 30 : preset.value === '7days' ? 7 : 1
  go('records', { from: firstDay(days), to: sampleDay, ...filter })
}
async function show(kind: typeof modal.value) {
  modal.value = kind
  await nextTick()
  openPanel()
}
function inspect(row: StudioRequest) {
  inspected.value = row
  void show('receipt')
}
function connect(key = 801) {
  if (key === 801 && scenario.value === 'limited') void show('choose')
  else go('connect', { key })
}
function finish(name: string) {
  client.value = name
  simulated.value = firstRequest(name, forKey.value)
  go('overview', {}, true)
  inspect(simulated.value)
}
function dismissFlow() {
  if (scenario.value === 'new' && !simulated.value) changeScene('daily')
  else go('overview')
}
function visit(page: Page) {
  if (scenario.value === 'new' && !simulated.value) changeScene('daily')
  go(page)
}
function outside(event: MouseEvent) {
  const bounds = panel.value?.getBoundingClientRect()
  if (
    bounds &&
    (event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom)
  )
    closePanel()
}
let pageAnimation: Animation | undefined
watch(current, async (next, previous) => {
  const keyboard = document.activeElement?.matches(':focus-visible')
  pageAnimation?.cancel()
  await nextTick()
  main.value?.focus({ preventScroll: true })
  if (!motion.value || keyboard || !main.value || panel.value?.open) return
  const offset = pageIndex(next) < pageIndex(previous) ? -14 : 14
  pageAnimation = main.value.animate(
    [
      { opacity: 0.45, transform: `translateX(${offset}px)` },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 245, easing: 'cubic-bezier(.18,.86,.24,1)' },
  )
})
watch(motion, (enabled) => {
  if (!enabled) pageAnimation?.cancel()
})
onMounted(() => {
  restore()
  window.addEventListener('popstate', restore)
})
onBeforeUnmount(() => {
  window.removeEventListener('popstate', restore)
  pageAnimation?.cancel()
})
</script>

<template>
  <div
    class="compare-studio"
    data-prism-pointer-surface
    :data-theme="theme"
    :data-variant="variant"
    :data-embedded="embedded"
    :data-standalone="standalone"
    :data-motion="motion"
    :data-page="current"
  >
    <div v-if="variant === 'spectrum'" class="spectrum-sky" aria-hidden="true">
      <PrismSkyline :palette="palette" :scene="motion ? 'full' : 'focus'" />
    </div>
    <CompanionWorld v-if="motion && variant === 'spectrum'" :page="`${current}-${scenario}`" :palette="palette" />
    <div ref="viewport" class="preview-scroll">
      <div class="nav-wrap">
        <header class="masthead">
          <button class="brand-home" aria-label="Ritel.SI 总览" @click="visit('overview')">
            <RitelLockup class="nav-brand" />
          </button>
          <nav class="pages" aria-label="个人工作台">
            <span
              class="page-lens"
              aria-hidden="true"
              :style="{ transform: `translateX(${activePage * 25}cqw)` }"
            />
            <button
              v-for="page in pages"
              :key="page.id"
              :aria-current="
                current === page.id
                  ? 'page'
                  : current === 'connect' && page.id === 'keys'
                    ? 'location'
                    : undefined
              "
              @click="visit(page.id)"
            >
              <Icon :name="page.icon" size="sm" />{{ page.name }}
            </button>
          </nav>
          <div class="tools">
            <label class="scene-control"
              ><span>演示</span>{{ sceneLabel }}<Icon name="chevronDown" size="xs" />
              <select
                aria-label="演示场景"
                :value="scenario"
                @change="changeScene(($event.target as HTMLSelectElement).value as Scenario)"
              >
                <option v-for="item in scenes" :key="item.id" :value="item.id">{{ item.name }}</option>
              </select>
            </label>
            <button
              v-if="!reduced && variant === 'spectrum'"
              class="icon-btn effects-control"
              :aria-label="motionLabel"
              :title="motionLabel"
              :aria-pressed="motion"
              @click="effects = !effects"
            >
              <Icon name="sparkles" size="md" />
            </button>
            <button
              class="icon-btn"
              :aria-label="theme === 'dark' ? '切换浅色' : '切换深色'"
              :title="theme === 'dark' ? '切换浅色' : '切换深色'"
              @click="preferredTheme = theme === 'dark' ? 'light' : 'dark'"
            >
              <Icon :name="theme === 'dark' ? 'sun' : 'moon'" size="md" />
            </button>
          </div>
        </header>
      </div>
      <main ref="main" tabindex="-1">
        <template v-if="current === 'overview'">
          <section v-if="scenario === 'limited'" class="notice" role="status">
            <Icon name="clock" />
            <div>
              <strong>开发环境的 5 小时额度已用完</strong>
              <p>12 月 3 日 01:30 UTC 重置。其他密钥可继续使用。</p>
            </div>
            <button @click="show('choose')">换用密钥<Icon name="arrowRight" size="sm" /></button>
          </section>
          <section v-if="scenario === 'error' && !simulated" class="notice" role="status">
            <Icon name="exclamationCircle" />
            <div>
              <strong>最近一笔请求失败</strong>
              <p>23:49:08 · 开发环境 · gpt-6.2-sol</p>
            </div>
            <button @click="show('error')">查看原因<Icon name="arrowRight" size="sm" /></button>
          </section>
          <component
            :is="layouts[variant]"
            :key="`${variant}-${replay}`"
            :summary="summary"
            v-bind="variant === 'spectrum' ? { motion, palette } : {}"
            @records="go('records', $event)"
            @usage="go('usage')"
            @receipt="inspect"
            @connect="connect"
            @keys="go('keys')"
          />
        </template>
        <div v-else-if="current === 'connect'">
          <div v-if="scenario !== 'new'" class="key-note">
            使用密钥 <strong>{{ keyName(forKey) }}</strong> · {{ forKey }}
          </div>
          <AccessFlow :variant="variant" @finish="finish" @cancel="dismissFlow" />
        </div>
        <PrismAnalytics
          v-else-if="current === 'usage'"
          v-bind="reports"
          timezone="UTC"
          :preset="preset"
          :granularity="preset === 'last24Hours' ? 'hour' : 'day'"
          @range="preset = $event"
          @records="drilldown"
        />
        <section v-else-if="current === 'records'" class="records-view">
          <header class="headline">
            <h1>请求记录</h1>
            <button class="text-link" @click="go('usage')">
              用量分析<Icon name="arrowRight" size="sm" />
            </button>
          </header>
          <div class="filters" data-companion-ledge>
            <select
              aria-label="筛选模型"
              :value="criteria.model || ''"
              @change="filterBy({ model: ($event.target as HTMLSelectElement).value })"
            >
              <option value="">全部模型</option>
              <option v-for="model in models" :key="model">{{ model }}</option>
            </select>
            <select
              aria-label="筛选密钥"
              :value="criteria.key || ''"
              @change="filterBy({ key: Number(($event.target as HTMLSelectElement).value) })"
            >
              <option value="">全部密钥</option>
              <option v-for="key in availableKeys" :key="key.id" :value="key.id">{{ key.name }}</option>
            </select>
            <button
              v-if="dateLabel"
              class="filter-date"
              aria-label="移除时间筛选"
              @click="filterBy({ from: undefined, to: undefined, date: undefined })"
            >
              {{ dateLabel }}<Icon name="x" size="xs" />
            </button>
            <button
              v-if="dateLabel || criteria.key || criteria.model"
              class="text-link"
              @click="go('records')"
            >
              清除筛选
            </button>
          </div>
          <div class="record-total" role="status" data-companion-shelf>
            {{ number(records.length) }} 笔请求 <span>实扣 {{ cash(totalCost(records), 6) }}</span>
          </div>
          <RequestRows wide :rows="records.slice(0, limit)" @choose="inspect" />
          <button v-if="records.length > limit" class="more-rows" @click="limit += 30">
            显示更多 <Icon name="chevronDown" size="xs" />
          </button>
        </section>
        <section v-else class="keys-view">
          <header class="headline">
            <h1>API 密钥</h1>
            <button class="primary" @click="connect()"><Icon name="link" size="sm" />接入应用</button>
          </header>
          <article v-for="key in availableKeys" :key="key.id" class="key-row">
            <div>
              <h2>{{ key.name }}</h2>
              <p>{{ key.maskedKey }} · {{ key.groupName }}</p>
            </div>
            <div v-for="period in ['5h', '7d', 'total'] as const" :key="period">
              <small>{{ period === '5h' ? '5 小时' : period === '7d' ? '7 天' : '总额度' }}剩余</small
              ><b>{{ allowance(summary, key.id, period).percent }}%</b>
            </div>
            <div class="key-actions">
              <button class="text-link" @click="go('records', { key: key.id })">查看记录</button
              ><button class="outline" @click="connect(key.id)">
                {{ scenario === 'limited' && key.id === 801 ? '换用密钥' : '接入应用' }}
              </button>
            </div>
          </article>
        </section>
        <footer class="foot">
          <span>示例数据 · 2026 年 12 月 2 日 · UTC</span>
          <a :href="prismUpstreamUrl" target="_blank" rel="noopener noreferrer">Obsidian Prism · RMvdesi</a>
          <a :href="deskPetUrl" target="_blank" rel="noopener noreferrer">Grok Bot · Jun Lee</a>
          <a download="prism-studio-source.zip" href="./prism-studio-source.zip">预览源码</a>
          <span data-download-status role="status" />
        </footer>
      </main>
    </div>
    <VariantPicker v-if="!standalone" :selected="variant" @select="compare" @replay="replay++" />
    <dialog
      ref="panel"
      :data-modal="modal"
      :aria-label="modal === 'receipt' ? '请求回执' : modal === 'choose' ? '换用密钥' : '请求失败原因'"
      @click.self="outside"
    >
      <button class="dialog-close icon-btn" aria-label="关闭" @click="closePanel()">
        <Icon name="x" size="sm" />
      </button>
      <template v-if="modal === 'receipt' && inspected">
        <div class="slip-holder">
          <ReceiptSlip :row="inspected" :client="simulated?.id === inspected.id ? client : undefined" />
        </div>
        <button
          class="receipt-link"
          @click="go('records', { key: inspected.keyId, date: inspected.time.slice(0, 10) })"
        >
          查看同一天的密钥记录<Icon name="arrowRight" size="sm" />
        </button>
      </template>
      <section v-else-if="modal === 'choose'" class="choice-dialog">
        <h2>换用密钥</h2>
        <p>选择一把可用的密钥，查看对应客户端的示例配置。</p>
        <button
          v-for="key in availableKeys.filter((item) => item.id !== 801)"
          :key="key.id"
          @click="connect(key.id)"
        >
          <Icon name="key" size="sm" />{{ key.name
          }}<span>5 小时剩余 {{ allowance(summary, key.id, '5h').percent }}%</span
          ><Icon name="chevronRight" size="xs" />
        </button>
      </section>
      <section v-else-if="modal === 'error'" class="choice-dialog">
        <h2>请求超时</h2>
        <p>23:49:08 UTC · 开发环境 · gpt-6.2-sol</p>
        <p>上游服务未在限定时间内响应。请在客户端检查这一笔的状态，确认后再决定是否重试。</p>
        <p>HTTP 504 · demo_timeout<br />本笔暂无结算记录。</p>
        <button class="primary" @click="go('records', { key: 801, date: sampleDay })">
          核对当天已结算记录<Icon name="arrowRight" size="sm" />
        </button>
      </section>
    </dialog>
  </div>
</template>
