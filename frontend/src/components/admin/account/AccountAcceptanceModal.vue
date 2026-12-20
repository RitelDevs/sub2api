<template>
  <BaseDialog :show="true" width="wide" :show-close-button="!running" :title="`标准验收 · 上游 #${accountId}`" @close="close">
    <div class="space-y-5 text-sm text-gray-800 dark:text-gray-100">
      <p v-if="simulation" class="rounded-lg bg-blue-50 px-3 py-2 text-blue-900">隔离模拟 · 账号、回执与检测均为合成数据，不证明真实供应商能力。</p>
      <p class="text-gray-500 dark:text-gray-400">仅查看已保存目录和业务回执。检测不会切换上游、改变模型或调整调度。</p>
      <div class="grid items-end gap-3 sm:grid-cols-[1fr_13rem_auto]">
        <label>模型 ID
          <input v-model.trim="model" :disabled="running" list="acceptance-models" maxlength="120" class="input mt-1 w-full" placeholder="选择或输入精确模型名" @change="refresh" />
          <datalist id="acceptance-models"><option v-for="item in models" :key="item" :value="item" /></datalist>
        </label>
        <label>Responses 协议
          <select v-model="protocol" class="input mt-1 w-full" :disabled="running" @change="refresh">
            <option value="sse">HTTP 流式 · SSE</option><option value="http">HTTP 非流式</option><option value="ws">WebSocket</option>
          </select>
        </label>
        <button class="btn btn-secondary" :disabled="busy || !model" @click="refresh">查看回执</button>
      </div>
      <p v-if="error" role="alert" class="text-red-600 dark:text-red-300">{{ error }}</p>
      <p v-if="busy" role="status">{{ running ? '检测中，请勿重复发送…' : '读取中…' }}</p>
      <template v-if="evidence">
        <section class="rounded-xl border border-gray-200 p-4 dark:border-dark-500">
          <div class="flex flex-wrap justify-between gap-2"><h3 class="font-semibold">自然回执 · 24 小时内最近 500 笔</h3><span class="text-gray-500">{{ evidence.latest ? stamp(evidence.latest) : '暂无同名样本' }}</span></div>
          <div class="my-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div v-for="[label, value] in metrics" :key="label" class="space-y-1"><div class="text-xs text-gray-500 dark:text-gray-400">{{ label }}</div><strong class="text-xl tabular-nums">{{ value }}</strong></div>
          </div>
          <p class="break-all">目录声明：{{ evidence.declared ? evidence.levels.join(' / ') || '已列出，未声明强度' : '未知' }} · 当前映射：{{ model }} → {{ evidence.mapped }}</p>
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ protocol === 'ws' ? 'WS 入站用量不能证明原生出站、桥接或续接。' : '完成指终态写出；工具调用不等于结果回传；强度一致不证明内部效果。' }}历史业务未绑定当前配置版本。disabled {{ evidence.disabled }} · 公开持续标记 {{ evidence.persistent }}，不证明完整持续模式。</p>
        </section>
        <p v-if="evidence.blocked" class="text-amber-700 dark:text-amber-300">{{ blocks[evidence.blocked] || '此配置暂不可检测。' }}</p>
        <section v-else-if="!plan" class="flex flex-wrap items-end gap-3">
          <label class="grow">手动检测
            <select v-model="suite" class="input mt-1 w-full" :disabled="busy">
              <option v-for="(name, key) in suites" :key="key" :value="key">{{ name }}</option>
            </select>
          </label>
          <button class="btn btn-primary" :disabled="busy" @click="preview(suite)">预览检测</button>
        </section>
        <section v-if="plan" class="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          <h3 class="font-semibold">确认范围 · {{ suites[plan.suite] }} · 最多 {{ plan.requests }} 次模型请求</h3>
          <p class="break-all">#{{ accountId }} / {{ plan.model }} / {{ plan.protocol.toUpperCase() }} · {{ cases[plan.suite] }}</p>
          <p>{{ plan.estimate === 'unknown' ? '预计费用未知，不代表免费。' : `参考价 ${plan.estimate}（按每次 4096 输入、1024 输出估算，不是硬上限）。实际供应商费用未知。` }}</p>
          <p class="text-xs">40 秒超时，不自动重试。确认单有效至 {{ stamp(plan.expires) }}。</p>
          <label class="flex items-center gap-2"><input v-model="approved" type="checkbox" />我确认仅执行上述用例，了解可能产生费用</label>
          <div class="flex gap-2"><button class="btn btn-secondary" @click="cancel">取消</button><button class="btn btn-primary" :disabled="!approved || busy" @click="confirm">确认执行</button></div>
        </section>
        <section>
          <h3 class="mb-2 font-semibold">手动检测历史 · 最近 20 条</h3>
          <p v-if="!evidence.history.length" class="text-gray-500">尚未检测。无证据不代表不支持。</p>
          <div v-for="run in evidence.history" :key="run.at" class="flex flex-wrap items-center gap-3 border-t border-gray-200 py-2 dark:border-dark-500">
            <time class="text-xs tabular-nums">{{ stamp(run.at) }}</time><span>{{ suites[run.suite] }}</span>
            <span v-if="run.stale" class="text-amber-700 dark:text-amber-300">配置已变 · 待复核</span>
            <span :class="{ 'text-gray-500': run.stale }">{{ outcomes[run.outcome] || '结果未知' }} · {{ run.outcome === 'unknown' ? '次数待核' : `${run.requests} 次` }}</span>
            <button v-if="!evidence.blocked && run.outcome !== 'unknown'" class="ml-auto text-primary-600 underline" :disabled="busy || !!plan" @click="preview(run.suite)">复测</button>
          </div>
        </section>
      </template>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { acceptance, type Evidence, type Plan, type Protocol, type Suite } from '@/api/admin/accountAcceptance'

const props = defineProps<{ accountId: number; simulation?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const model = ref('')
const protocol = ref<Protocol>('sse')
const suite = ref<Suite>('quick')
const models = ref<string[]>([])
const evidence = ref<Evidence>()
const plan = ref<Plan>()
const approved = ref(false)
const busy = ref(false)
const running = ref(false)
const error = ref('')
let generation = 0
const suites = { quick: '快速检测 · xhigh + 工具闭环', basic: '同名基础响应', xhigh: 'xhigh 参数', tool: '工具调用与结果回传' }
const cases = { quick: '两轮均带 xhigh，校验函数参数、调用 ID 和随机结果。', basic: '校验同名终态及约定短回答。', xhigh: '仅验证携带 xhigh 的请求完成，不评价推理效果。', tool: '校验单个无副作用函数及原 ID 的随机结果回传。' }
const blocks: Record<string,string> = { mapped: '模型映射不是同名，已阻止检测。', ws_off: '原生 WS 未开启。不会改用 HTTP 或自动开启。', configuration: '账号或模型配置不符合检测范围。', protocol: '当前协议不是原生 Responses，不能代测。' }
const outcomes: Record<string,string> = {
  verified: '同名响应已验证', loop_verified: '工具闭环已验证（不证明强度效果）', parameter_only: '仅参数透传',
  temporary: '暂时异常', unknown: '执行中或交付未知，请先核查', changed: '配置变化，已停止',
  configuration: '配置未就绪', model_unverified: '返回模型未核实', incomplete: '未获有效终态',
  loop_unverified: '回传未验证', tool_unverified: '工具调用未验证', effort_mismatch: '强度回显不一致',
  unsupported_tool: '明确拒绝工具参数', unsupported_effort: '明确拒绝强度参数', unsupported_stream: '明确拒绝流式参数'
}
const stamp = (value: string) => new Date(value).toLocaleString()
const metrics = computed(() => {
  const data = evidence.value
  if (!data) return []
  const observed = protocol.value !== 'ws' && data.complete > 0
  return [['完成 / 同名用量', `${observed ? data.complete : '—'} / ${data.usage}`], ['工具类完成', observed ? data.tools : '—'], ['xhigh 记录一致', observed ? data.xhigh : '—'], ['输入峰值（含缓存）', observed ? data.peak.toLocaleString() : '—']] as const
})
function cancel() { plan.value = undefined; approved.value = false }
function invalidate() { generation++; cancel(); evidence.value = undefined; busy.value = false; error.value = '' }
watch([model, protocol], invalidate, { flush: 'sync' })
onBeforeUnmount(invalidate)
function close() { if (!running.value) { invalidate(); emit('close') } }
async function refresh() {
  if (running.value) return
  invalidate()
  const turn = generation
  busy.value = true
  try {
    const data = await acceptance.view(props.accountId, model.value, protocol.value)
    if (turn !== generation) return
    models.value = data.models
    if (!model.value && data.models.length) {
      model.value = data.models[0]
      await refresh()
    } else if (model.value) evidence.value = data
  } catch { if (turn === generation) error.value = '读取失败，未发起检测。' }
  finally { if (turn === generation) busy.value = false }
}
async function preview(selected: Suite) {
  if (!evidence.value || evidence.value.blocked || busy.value || plan.value) return
  const turn = generation
  busy.value = true; error.value = ''; suite.value = selected
  try {
    const data = await acceptance.preview(props.accountId, { model: model.value, protocol: protocol.value, suite: selected })
    if (turn === generation) plan.value = data
  } catch { if (turn === generation) error.value = '无法预览，请重新查看配置。' }
  finally { if (turn === generation) busy.value = false }
}
async function confirm() {
  const current = plan.value
  if (!current || !approved.value || busy.value || current.model !== model.value || current.protocol !== protocol.value || current.suite !== suite.value) return
  const turn = generation
  cancel(); busy.value = true; running.value = true
  let uncertain = false
  try { await acceptance.confirm(props.accountId, current) } catch { uncertain = true }
  finally { running.value = false; busy.value = false }
  if (turn !== generation) return
  await refresh()
  if (uncertain) error.value = '确认单失效或交付未知。请先查历史，不要重复执行。'
}
onMounted(refresh)
</script>
