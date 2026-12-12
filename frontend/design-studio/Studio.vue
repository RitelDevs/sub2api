<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ConsoleFrame from '@/design/console/ConsoleFrame.vue'
import WorkbenchHeading from '@/design/console/WorkbenchHeading.vue'
import ActivityIsland from '@/design/console/ActivityIsland.vue'
import AppearancePicker from '@/design/console/AppearancePicker.vue'
import {
  consoleDirections,
  consoleDirectionFromQuery,
  type ConsoleDirection,
  type ConsoleDestination,
} from '@/design/console/appearance'
import { useTheme } from '@/composables/useTheme'
import { usePrismPreferences } from '@/design/console/prism/preferences'
import KeyWorkbench from '@/components/keys/KeyWorkbench.vue'
import brandMark from '../public/brand/assets/ritel-r.svg?inline'
import darkBrandMark from '../public/brand/assets/ritel-r-dark.svg?inline'
import { exampleKeys, makeKey, latestRequests, type StudioKey } from './fixtures'
import ConnectionExample from './ConnectionExample.vue'
import StudioReports from './StudioReports.vue'
import CompanionWorld from '@/design/console/prism/workspace/CompanionWorld.vue'
import { aggregate, historyRows } from './usage-fixtures'

const [initialPage, initialQuery = ''] = location.hash.slice(1).split('?')
const urlDirection = new URLSearchParams(location.search).get('direction') || location.hash.slice(1)
const direction = ref<ConsoleDirection>(consoleDirectionFromQuery(urlDirection) || 'prism')
const classicNav: ConsoleDestination[] = [
  { id: 'keys', label: 'API 密钥', icon: 'key' },
  { id: 'usage', label: '用量记录', icon: 'chart' },
  { id: 'connection', label: '接入说明', icon: 'link' },
]
const prismNav: ConsoleDestination[] = [
  { id: 'overview', label: '总览', icon: 'grid' },
  { id: 'analytics', label: '用量分析', icon: 'chart' },
  { id: 'records', label: '请求记录', icon: 'document' },
  classicNav[0],
  classicNav[2],
].map((item) => ({ ...item, href: `#${item.id}` })) as ConsoleDestination[]
const nav = computed(() => (direction.value === 'prism' ? prismNav : classicNav))
const landing = () => (direction.value === 'prism' ? 'overview' : 'keys')
const section = ref(
  nav.value.some((item) => item.id === initialPage)
    ? initialPage
    : initialPage === 'usage' && direction.value === 'prism'
      ? 'analytics'
      : landing(),
)
const pageParams = ref(new URLSearchParams(initialQuery))
const connectionId = ref(801)
const keys = ref<StudioKey[]>(
  exampleKeys.map((key) => {
    const { stats } = aggregate(
      historyRows.filter((row) => row.keyId === key.id),
      'last24Hours',
    )
    return {
      ...key,
      requests: stats.total_requests,
      cost: stats.total_actual_cost,
      usageLabel: `$${stats.total_actual_cost.toFixed(2)}`,
    }
  }),
)
const search = ref('')
const selection = ref<number[]>([])
const inspectedId = ref<number | null>(null)
const advanced = ref(false)
const onlyActive = ref(false)
const group = ref('all')
const groups = ['通用模型', '分析任务']
const shownCount = ref(4)
const scenario = ref('normal')
const retrying = ref(false)
const activity = ref('示例工作区')
const { resolvedTheme, setTheme } = useTheme()
const prism = usePrismPreferences()
const isDark = computed(() =>
  direction.value === 'prism' ? prism.night.value : resolvedTheme.value === 'dark',
)
const prismSurface = computed<Record<string, string>>(() =>
  direction.value === 'prism' ? prism.surface.value : {},
)
const tuning = ref<HTMLDetailsElement>()
const tuningPanel = ref<HTMLElement>()
function positionTuning() {
  const panel = tuningPanel.value
  const trigger = tuning.value?.querySelector('summary')
  if (!panel || !trigger) return
  const canPopover = typeof panel.showPopover === 'function'
  if (!tuning.value?.open) {
    if (canPopover && panel.matches(':popover-open')) panel.hidePopover()
    return
  }
  if (canPopover && !panel.matches(':popover-open')) panel.showPopover()
  const bounds = trigger.getBoundingClientRect()
  panel.style.top = `${Math.min(innerHeight - 50, Math.max(8, bounds.bottom + 8))}px`
  panel.style.right = `${Math.max(8, Math.min(innerWidth - 300, innerWidth - bounds.right))}px`
}
const blur = ref(18)
const motion = ref(100)
const tuningStyle = computed(() => ({
  '--console-blur-radius': blur.value === 18 ? undefined : `${blur.value}px`,
  '--console-motion-scale': motion.value === 100 ? undefined : String(motion.value / 100),
}))
function resetTuning() {
  blur.value = 18
  motion.value = 100
}
function closeTuning(event?: Event) {
  if (!tuning.value?.open) return
  if (
    event?.type === 'pointerdown' &&
    event.target instanceof Node &&
    (tuning.value.contains(event.target) || tuningPanel.value?.contains(event.target))
  )
    return
  tuning.value.open = false
  if (event?.type === 'keydown') tuning.value.querySelector('summary')?.focus()
}
const dialog = ref<HTMLDialogElement>()
const mode = ref<'nav' | 'connect' | 'create' | 'edit' | 'records' | null>(null)
const currentId = ref<number>()
const editName = ref('')
const editGroup = ref(groups[0])
const editActive = ref(true)
const formError = ref('')
const lastTrigger = ref<HTMLElement | null>(null)
let retryTimer: ReturnType<typeof setTimeout> | undefined

const catalog = computed(() => (['empty', 'error'].includes(scenario.value) ? [] : keys.value))
const filtered = computed(() =>
  catalog.value.filter((key) => {
    const query = search.value.trim().toLocaleLowerCase()
    return (
      (!onlyActive.value || key.active) &&
      (group.value === 'all' || key.groupName === group.value) &&
      `${key.name} ${key.groupName} ${key.maskedKey}`.toLocaleLowerCase().includes(query)
    )
  }),
)
const rows = computed(() => filtered.value.slice(0, shownCount.value))
const advancedRows = computed(() =>
  selection.value.length
    ? filtered.value.filter((key) => selection.value.includes(key.id))
    : filtered.value,
)
const selectedKey = computed(() => keys.value.find((key) => key.id === currentId.value))
const selectedUsage = computed(() =>
  selection.value.length ? catalog.value.filter((key) => selection.value.includes(key.id)) : catalog.value,
)
const totalCalls = computed(() => selectedUsage.value.reduce((total, key) => total + key.requests, 0))
const totalCost = computed(() => selectedUsage.value.reduce((total, key) => total + key.cost, 0))
const availableKeys = computed(() => catalog.value.filter((key) => key.active))
const connectionKey = computed(
  () => availableKeys.value.find((key) => key.id === connectionId.value) || availableKeys.value[0],
)
const dialogTitle = computed(
  () =>
    ({
      nav: '个人工作区',
      connect: '连接密钥',
      create: '创建示例密钥',
      edit: '编辑示例密钥',
      records: '密钥用量记录',
    })[mode.value || 'nav'],
)

watch([search, onlyActive, group], () => {
  shownCount.value = 4
})
function toggleTheme() {
  const next = isDark.value ? 'light' : 'dark'
  if (direction.value === 'prism') prism.theme.setTheme(next)
  else setTheme(next)
}
function locationPage() {
  const [id, query = ''] = location.hash.slice(1).split('?')
  pageParams.value = new URLSearchParams(query)
  const choice = consoleDirectionFromQuery(id)
  if (choice) direction.value = choice
  if (nav.value.some((item) => item.id === id)) section.value = id
  else if (!choice) section.value = id === 'usage' && direction.value === 'prism' ? 'analytics' : landing()
  if (dialog.value?.open) dialog.value.close()
}
function navigate(target: string) {
  const [id, query = ''] = target.split('?')
  if (!nav.value.some((item) => item.id === id)) return
  section.value = id
  pageParams.value = new URLSearchParams(query)
  if (location.hash !== '#' + target) history.pushState(null, '', '#' + target)
  if (dialog.value?.open) dialog.value.close()
}
watch(direction, () => {
  if (!nav.value.some((item) => item.id === section.value)) navigate(landing())
})
function setScenario(value: string) {
  clearTimeout(retryTimer)
  retrying.value = false
  scenario.value = value
  if (direction.value !== 'prism') navigate('keys')
  advanced.value = false
  selection.value = []
  clearFilters()
  activity.value =
    value === 'error' ? '示例列表读取失败' : value === 'empty' ? '空工作区已就绪' : '示例工作区'
}
function clearFilters() {
  search.value = ''
  onlyActive.value = false
  group.value = 'all'
  shownCount.value = 4
}
function retry() {
  if (retrying.value) return
  retrying.value = true
  activity.value = '正在重新读取示例数据'
  retryTimer = setTimeout(() => {
    retrying.value = false
    scenario.value = 'normal'
    activity.value = '列表已恢复'
  }, 420)
}
function toggleSelection(id: number) {
  selection.value = selection.value.includes(id)
    ? selection.value.filter((key) => key !== id)
    : [...selection.value, id]
}
function openSelectedUsage() {
  if (direction.value === 'prism') {
    const query = new URLSearchParams()
    for (const id of selection.value) query.append('key', String(id))
    navigate(`records?${query}`)
  } else navigate('usage')
}
function handleHomeLink(event: MouseEvent) {
  const link = event.target instanceof Element ? event.target.closest('a[href="#keys"]') : null
  if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault()
    navigate('keys')
    window.scrollTo(0, 0)
  }
}
async function openPanel(nextMode: NonNullable<typeof mode.value>, id?: number) {
  const key = keys.value.find((item) => item.id === id)
  if (nextMode === 'connect' && !key?.active) return
  if ((nextMode === 'records' || nextMode === 'edit') && !key) return
  currentId.value = id
  editName.value = nextMode === 'edit' ? key?.name || '' : ''
  editGroup.value = key?.groupName || groups[0]
  editActive.value = key?.active ?? true
  formError.value = ''
  mode.value = nextMode
  lastTrigger.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
}
async function afterClose() {
  mode.value = null
  await nextTick()
  if (lastTrigger.value?.isConnected) lastTrigger.value.focus({ preventScroll: true })
  lastTrigger.value = null
}
function saveKey() {
  const name = editName.value.trim()
  if (!name) {
    formError.value = '请输入密钥名称。'
    return
  }
  if (mode.value === 'edit' && selectedKey.value) {
    Object.assign(selectedKey.value, {
      name,
      groupName: editGroup.value,
      active: editActive.value,
      statusLabel: editActive.value ? '使用中' : '已停用',
    })
    activity.value = `已保存 ${name}`
  } else {
    const first = scenario.value === 'empty'
    const id = Math.max(805, ...keys.value.map((item) => item.id)) + 1
    const next = makeKey(id, name, editGroup.value, true, 0, 0)
    inspectedId.value = id
    keys.value = first ? [next] : [next, ...keys.value]
    scenario.value = 'normal'
    activity.value = `已创建 ${name}`
    clearFilters()
  }
  dialog.value?.close()
}
function keyShortcuts(event: KeyboardEvent) {
  if (event.altKey && !event.ctrlKey && !event.metaKey && !document.querySelector('dialog[open]')) {
    const key = consoleDirections.map((_, index) => `Digit${index + 1}`).indexOf(event.code)
    if (key >= 0) {
      event.preventDefault()
      direction.value = consoleDirections[key]
    }
  }
}
onMounted(() => {
  window.addEventListener('resize', positionTuning)
  window.addEventListener('hashchange', locationPage)
  window.addEventListener('keydown', keyShortcuts)
  document.addEventListener('pointerdown', closeTuning)
})
onBeforeUnmount(() => {
  clearTimeout(retryTimer)
  window.removeEventListener('resize', positionTuning)
  window.removeEventListener('hashchange', locationPage)
  window.removeEventListener('keydown', keyShortcuts)
  document.removeEventListener('pointerdown', closeTuning)
})
</script>

<template>
  <div class="studio-app" :style="tuningStyle" @click.capture="handleHomeLink">
    <CompanionWorld v-if="direction === 'prism' && prism.scene.value === 'full'" :page="section" :palette="prism.palette.value" />
    <ConsoleFrame
      :direction="direction"
      :items="nav"
      :active-id="section"
      nav-label="个人工作区"
      brand-label="Ritel.SI"
      :brand-logo="isDark ? darkBrandMark : brandMark"
      :home-href="direction === 'prism' ? '#overview' : '#keys'"
      menu-label="打开工作区导航"
      @navigate="navigate"
      @menu="openPanel('nav')"
    >
      <template #tools>
        <details
          class="studio-tuning"
          ref="tuning"
          @toggle="positionTuning"
          @keydown.esc.stop="closeTuning"
        >
          <summary aria-label="外观调校" title="外观调校">
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <path d="M3 6h5m4 0h5M3 14h9m4 0h1" />
              <circle cx="10" cy="6" r="2" />
              <circle cx="14" cy="14" r="2" /></svg
            ><span>外观调校</span>
          </summary>
          <section popover="manual" ref="tuningPanel" class="studio-tune-panel" aria-label="外观调校设置">
            <header>
              <h2>外观调校</h2>
              <button
                type="button"
                aria-label="关闭外观调校"
                @click="tuning?.querySelector('summary')?.click()"
              >
                ×
              </button>
            </header>
            <AppearancePicker v-model="direction" locale="zh" aria-keyshortcuts="Alt+1 Alt+2 Alt+3 Alt+4" />
            <div class="studio-tune-fields">
              <label
                ><span
                  >玻璃模糊 <output>{{ blur }} px</output></span
                ><input
                  type="range"
                  aria-label="玻璃模糊"
                  :aria-valuetext="`${blur} 像素`"
                  min="0"
                  max="32"
                  step="1"
                  v-model.number="blur"
              /></label>
              <label
                ><span
                  >动效时长 <output>{{ motion }}%</output></span
                ><input
                  type="range"
                  aria-label="动效时长"
                  :aria-valuetext="`${motion}%`"
                  min="60"
                  max="160"
                  step="5"
                  v-model.number="motion"
              /></label>
            </div>
            <label class="studio-line-control"
              >账户数据<select
                aria-label="数据场景"
                :value="scenario"
                @change="setScenario(($event.target as HTMLSelectElement).value)"
              >
                <option value="normal">正常数据</option>
                <option value="empty">空工作区</option>
                <option value="error">读取失败</option>
              </select></label
            >
            <div class="studio-line-control">
              主题<button type="button" :aria-label="isDark ? '切换浅色' : '切换深色'" @click="toggleTheme">
                {{ isDark ? '深色' : '浅色' }} <span aria-hidden="true">⇄</span>
              </button>
            </div>
            <footer>
              <small>本地示例数据</small><button type="button" @click="resetTuning">恢复默认</button>
            </footer>
          </section>
        </details>
      </template>
      <template #activity
        ><ActivityIsland
          :label="activity"
          :kind="
            retrying
              ? 'working'
              : scenario === 'error'
                ? 'warning'
                : activity === '示例工作区'
                  ? 'idle'
                  : 'success'
          "
          detail="个人工作区"
          ><p>示例变更仅保存在当前预览。当前工作区有 {{ catalog.length }} 条密钥。</p></ActivityIsland
        ></template
      >
      <StudioReports
        v-if="direction === 'prism' && ['overview', 'analytics', 'records'].includes(section)"
        :page="section"
        :params="pageParams"
        :keys="catalog"
        :scenario="scenario"
        @navigate="navigate"
        @retry="retry"
      />
      <KeyWorkbench
        v-else-if="section === 'keys'"
        :direction="direction"
        :rows="rows"
        v-model:search="search"
        :selected-ids="selection"
        :active-id="inspectedId"
        :loading="retrying"
        :load-error="scenario === 'error' && !retrying"
        :has-more="shownCount < filtered.length"
        :has-filters="Boolean(search.trim()) || onlyActive || group !== 'all'"
        :advanced="advanced"
        @toggle-selection="toggleSelection"
        @inspect="inspectedId = $event"
        @connect="openPanel('connect', $event)"
        @edit="openPanel('edit', $event)"
        @usage="direction === 'prism' ? navigate(`records?key=${$event}`) : openPanel('records', $event)"
        @create="openPanel('create')"
        @clear-filters="clearFilters"
        @retry="retry"
        @load-more="shownCount += 4"
        @toggle-advanced="advanced = !advanced"
      >
        <template #advanced>
          <section class="studio-surface studio-advanced" aria-label="高级视图">
            <h2>筛选密钥</h2>
            <div class="studio-filterline">
              <label>名称或分组<input v-model="search" placeholder="搜索名称" type="search" /></label
              ><label
                >分组<select v-model="group">
                  <option value="all">全部分组</option>
                  <option v-for="item in groups" :key="item">{{ item }}</option>
                </select></label
              ><label class="studio-check"><input v-model="onlyActive" type="checkbox" />仅使用中</label
              ><button type="button" @click="clearFilters">清空筛选</button>
            </div>
            <p v-if="scenario === 'error'">
              列表读取失败。<button type="button" @click="retry">重新加载</button>
            </p>
            <p v-else-if="!advancedRows.length">当前筛选下没有密钥。</p>
            <ul v-else class="studio-rows">
              <li v-for="item in advancedRows" :key="item.id">
                <span
                  ><strong>{{ item.name }}</strong
                  ><small>{{ item.groupName }} · {{ item.statusLabel }}</small></span
                ><button type="button" @click="openPanel('edit', item.id)">编辑</button>
              </li>
            </ul>
            <button v-if="selection.length" type="button" @click="openSelectedUsage">
              查看所选密钥用量
            </button>
          </section>
        </template>
      </KeyWorkbench>
      <section v-else-if="section === 'usage'" class="studio-surface studio-secondary">
        <WorkbenchHeading title="用量记录"
          ><template #summary
            >{{ selection.length ? `已选择 ${selection.length} 条密钥` : '全部密钥' }} · 最近 24
            小时</template
          ></WorkbenchHeading
        >
        <dl class="studio-metrics">
          <div>
            <dt>请求总数</dt>
            <dd>{{ totalCalls.toLocaleString('zh-CN') }}</dd>
          </div>
          <div>
            <dt>使用金额</dt>
            <dd>${{ totalCost.toFixed(2) }}</dd>
          </div>
          <div>
            <dt>有请求的密钥</dt>
            <dd>{{ selectedUsage.filter((key) => key.requests).length }}<small> 把</small></dd>
          </div>
        </dl>
        <header class="studio-list-heading">
          <h2>按密钥查看</h2>
          <button v-if="selection.length" type="button" @click="selection = []">查看全部密钥</button>
        </header>
        <ul class="studio-ledger">
          <li v-for="item in selectedUsage" :key="item.id">
            <span class="studio-ledger-key"
              ><strong>{{ item.name }}</strong
              ><small>{{ item.groupName }}</small></span
            ><span class="studio-bar"
              ><i
                :style="{
                  width: `${totalCalls ? (item.requests / totalCalls) * 100 : 0}%`,
                }"
              ></i></span
            ><span class="studio-stats-number"
              >{{ item.requests.toLocaleString('zh-CN') }} <small>次</small></span
            ><span class="studio-stats-number">{{ item.usageLabel }}</span
            ><button type="button" @click="openPanel('records', item.id)">查看记录</button>
          </li>
        </ul>
        <p v-if="!selectedUsage.length">当前工作区没有用量记录。</p>
      </section>
      <section v-else class="studio-surface studio-secondary">
        <WorkbenchHeading title="接入说明"
          ><template #summary>{{
            direction === 'prism'
              ? '选择密钥和模型，生成第一个请求。'
              : '选择密钥和客户端，查看对应的模型列表请求。'
          }}</template></WorkbenchHeading
        >
        <div v-if="connectionKey" class="studio-connection-grid">
          <section class="studio-profile">
            <h2>连接配置</h2>
            <label
              >使用的密钥<select v-model.number="connectionId">
                <option v-for="item in availableKeys" :key="item.id" :value="item.id">
                  {{ item.name }}
                </option>
              </select></label
            >
            <dl>
              <div>
                <dt>分组</dt>
                <dd>{{ connectionKey.groupName }}</dd>
              </div>
              <div>
                <dt>密钥</dt>
                <dd>
                  <code>{{ connectionKey.maskedKey }}</code>
                </dd>
              </div>
            </dl>
            <button type="button" @click="openPanel('connect', connectionKey.id)">查看连接</button>
          </section>
          <section class="studio-sample">
            <h2>发出第一个请求</h2>
            <ConnectionExample :selected="connectionKey" @copied="activity = $event" />
            <p class="studio-example-note">此工作区使用示例域名和凭据。</p>
          </section>
        </div>
        <p v-else>暂无可用密钥。</p>
      </section>
      <dialog
        ref="dialog"
        class="studio-dialog console-overlay-theme"
        v-bind="prismSurface"
        :data-direction="direction"
        :class="{
          'prism-author-home ag-v2-stage': direction === 'prism',
          dark: direction === 'prism' && prismSurface['data-theme'] === 'dark',
        }"
        aria-labelledby="studio-dialog-title"
        @close="afterClose"
      >
        <header>
          <h2 id="studio-dialog-title">{{ dialogTitle }}</h2>
          <button class="studio-close" type="button" aria-label="关闭" @click="dialog?.close()">×</button>
        </header>
        <nav v-if="mode === 'nav'" class="studio-dialog-nav" aria-label="工作区页面">
          <button v-for="item in nav" :key="item.id" type="button" @click="navigate(item.id)">
            {{ item.label }}
          </button>
        </nav>
        <form v-else-if="mode === 'create' || mode === 'edit'" @submit.prevent="saveKey">
          <label
            >名称<input
              v-model="editName"
              required
              maxlength="80"
              autocomplete="off"
              autofocus
              placeholder="测试项目" /></label
          ><label
            >分组<select v-model="editGroup">
              <option v-for="item in groups" :key="item">{{ item }}</option>
            </select></label
          ><label v-if="mode === 'edit'" class="studio-check"
            ><input v-model="editActive" type="checkbox" />启用密钥</label
          >
          <p v-if="formError" role="alert">{{ formError }}</p>
          <button class="studio-primary" type="submit">
            {{ mode === 'edit' ? '保存修改' : '创建密钥' }}
          </button>
        </form>
        <template v-else-if="mode === 'connect' && selectedKey"
          ><p class="studio-dialog-subtitle">{{ selectedKey.name }} · {{ selectedKey.groupName }}</p>
          <ConnectionExample :selected="selectedKey" @copied="activity = $event" />
          <p class="studio-example-note">此工作区使用示例域名和凭据。</p></template
        >
        <template v-else-if="mode === 'records' && selectedKey"
          ><p>{{ selectedKey.name }} · 最近 24 小时</p>
          <dl class="studio-detail">
            <div>
              <dt>请求数</dt>
              <dd>{{ selectedKey.requests.toLocaleString('zh-CN') }}</dd>
            </div>
            <div>
              <dt>使用金额</dt>
              <dd>{{ selectedKey.usageLabel }}</dd>
            </div>
            <div>
              <dt>分组</dt>
              <dd>{{ selectedKey.groupName }}</dd>
            </div>
          </dl>
          <h3>最近请求</h3>
          <ul class="studio-recent">
            <li v-for="request in latestRequests(selectedKey)" :key="request.time">
              <time>{{ request.time }}</time
              ><span>{{ request.model }}</span
              ><small>{{ request.status }} · {{ request.latency }} ms</small>
            </li>
          </ul>
          <p v-if="!selectedKey.requests">这条密钥还没有请求记录。</p></template
        >
      </dialog>
    </ConsoleFrame>
  </div>
</template>
