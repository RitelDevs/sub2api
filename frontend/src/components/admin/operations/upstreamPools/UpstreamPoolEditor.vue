<template>
  <form class="min-w-0 space-y-5 [overflow-wrap:anywhere]" @submit.prevent="save">
    <fieldset class="min-w-0 space-y-5" :disabled="busy">
      <div class="grid gap-3 md:grid-cols-2">
        <label>{{ t('upstreamPools.name') }}<input v-model.trim="draft.name" class="input w-full" required />
        </label>
        <label>{{ t('upstreamPools.type') }}<select v-model="draft.kind" class="input w-full" :disabled="!!draft.id">
          <option value="sub2api">Sub2API</option>
          <option value="new_api">New API</option>
        </select>
        </label>
        <label>{{ t('upstreamPools.baseUrl') }}<input
          v-model.trim="draft.base_url"
          class="input w-full"
          :readonly="!!draft.id"
          type="url"
          required />
        </label>
        <label>{{ t('upstreamPools.totalConcurrency') }}<input
          v-model.number="draft.concurrency"
          class="input w-full"
          type="number"
          min="1"
          required />
        </label>
        <div class="min-w-0 space-y-1">
          <label>{{ t('upstreamPools.providerConnection') }}
            <select v-model.number="draft.provider_id" class="input w-full" :disabled="!!draft.id" @change="selectProvider">
              <option :value="undefined">—</option>
              <option v-for="provider in providers" :key="provider.id" :value="provider.id">{{ provider.name }} · {{ provider.site_type }}</option>
            </select>
          </label>
          <button type="button" class="btn btn-ghost btn-sm" @click="loadProviders">{{ t('upstreamPools.loadProviders') }}</button>
        </div>
        <label class="block">{{ t('upstreamPools.initialChannel') }}
          <select v-model="draft.upstream_channel_id" data-testid="pool-channel" class="input w-full" @change="draft.confirm_upstream_channel_binding = false">
            <option :value="0">—</option>
            <option v-for="channel in channelOptions" :key="channel.id" :value="channel.id">{{ channel.name }} · #{{ channel.id }}</option>
          </select>
        </label>
        <div v-if="channelError" role="alert" class="text-[var(--ritel-danger)]">
          {{ channelError }} <button class="btn btn-secondary" type="button" @click="loadChannels">{{ t('common.retry') }}</button>
        </div>
        <label v-if="draft.upstream_channel_id" class="text-sm">
          <input v-model="draft.confirm_upstream_channel_binding" data-testid="pool-channel-confirm" type="checkbox" required /> {{ t('upstreamPools.initialChannelConfirm') }}
        </label>
        <SwitchField :model-value="!!draft.auto_sync" :label="t('upstreamPools.automaticSync')" @update:model-value="draft.auto_sync = $event" />
        <SwitchField v-model="draft.cost_first" :label="t('upstreamPools.costFirst')" />
        <label class="text-sm md:col-span-2">
          <input v-model="draft.use_group_rate" type="checkbox" /> {{ t('upstreamPools.useGroupRate') }}</label>
      </div>
      <section class="space-y-3 rounded-[24px] bg-surface-2 p-4" data-testid="scheduling-settings">
        <AppHeading as="h3" variant="subsection">{{ t('upstreamPools.schedulingTitle') }}</AppHeading>
        <SwitchField :model-value="!!draft.scheduling" :label="t('upstreamPools.schedulingEnable')" :hint="t('upstreamPools.schedulingHint')"
          @update:model-value="draft.scheduling = $event ? defaultScheduling() : undefined" />
        <div v-if="draft.scheduling" class="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label v-for="field in schedulingFields" :key="field.key">{{ t(`upstreamPools.${field.label}`) }}
            <input v-model.number="draft.scheduling[field.key]" :data-testid="field.key.replace(/_/g, '-')" type="number"
              :min="field.min" :max="field.max" :step="field.key === 'min_success_percent' ? 'any' : 1" required class="input w-full" />
            <small v-if="field.key === 'max_ttft_ms'" class="text-ink-muted">{{ t('upstreamPools.ttftDisabled') }}</small>
          </label>
        </div>
      </section>
      <details class="space-y-3" v-if="draft.lines.length > 1">
        <summary class="font-medium">{{ t('upstreamPools.applyRuleToMatchingLines') }}</summary>
        <p class="text-sm">{{ t('upstreamPools.bulkRulesApplyTheFirst') }}</p>
        <label class="block">{{ t('upstreamPools.remoteGroupEmptyForAll') }}<input v-model.trim="bulkRemote" class="input w-full" /></label>
        <label class="block">{{ t('upstreamPools.localGroupId0For') }}
        <input
          v-model.number="bulkGroup"
          type="number"
          min="0"
          class="input w-full" />
        </label>
        <button type="button" class="btn btn-secondary" @click="applyRule">{{ t('upstreamPools.applyRuleToMatchingLines') }}</button>
      </details>
      <div v-for="(line, index) in draft.lines" :key="lineKey(line)" class="space-y-3 rounded-[24px] bg-surface-2 p-4">
        <AppHeading as="h3" variant="subsection">#{{ index + 1 }} {{ line.name }}</AppHeading>
        <div class="grid min-w-0 gap-3 md:grid-cols-3">
          <label>{{ t('upstreamPools.existingAccountId0For') }}<input
            :value="line.account_id"
            :readonly="!!line.account_id"
            @change="setAccountId(line, $event)"
            type="number"
            min="0"
            class="input w-full" />
          </label>
          <label>{{ t('upstreamPools.name') }}<input v-model="line.name" class="input w-full" :readonly="!!line.account_id" />
          </label>
          <label>{{ t('upstreamPools.platform') }}<select v-model="line.platform" class="input w-full" :disabled="!!line.account_id">
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="gateway">Gateway</option>
          </select>
          </label>
          <label>{{ t('upstreamPools.remoteGroupHint') }}<input v-model="line.remote_group" class="input w-full" />
          </label>
          <label>{{ t('upstreamPools.lineConcurrency') }}<input
            v-model.number="line.concurrency"
            :readonly="!!line.account_id"
            type="number"
            min="1"
            class="input w-full" />
          </label>
          <label>{{ t('upstreamPools.localGroupIdsCommaSeparated') }}<input
            :value="(line.group_ids || []).join(',')"
            :readonly="!!line.account_id"
            class="input w-full"
            @change="line.group_ids = parseGroups($event)" />
          </label>
          <label v-if="!line.account_id">Key<input
            v-model.trim="line.api_key" @input="line.provider_key_id = ''"
            type="password"
            autocomplete="off"
            class="input w-full" />
          </label>
          <label v-if="!line.account_id">{{ t('upstreamPools.orProviderKeyId') }}<select v-model="line.provider_key_id" class="input w-full" @change="fillProviderLine(line)">
            <option value="">—</option>
            <option
              v-for="key in providerKeys"
              :key="key.id"
              :value="key.id"
              :disabled="!key.available">{{ key.name }} · {{ key.group_name }}</option>
          </select>
          </label>
          <label v-if="!line.account_id && line.platform !== 'gateway'">{{ t('upstreamPools.initialModels') }}
            <input :value="(line.initial_models || []).join(', ')" class="input w-full" placeholder="gpt-6.3-astra, gpt-6-luna" @change="setInitialModels(line, $event)" />
          </label>
          <label>{{ t('upstreamPools.modelCostsJsonEmptyIf') }}<input v-model="costInputs[index]" class="input w-full" placeholder='{"model":0.2}' />
          </label>
        </div>
        <details v-if="line.platform === 'openai'" class="space-y-3" :data-testid="`model-routes-${index}`">
          <summary class="font-medium">{{ t('upstreamPools.modelRoutes') }} ({{ line.model_routes?.length ?? 0 }})</summary>
          <p class="text-sm text-ink-muted">{{ t('upstreamPools.modelRoutesHint') }}</p>
          <div v-for="(modelRoute, routeIndex) in line.model_routes || []" :key="routeIndex" class="grid items-end gap-3 rounded-[18px] bg-surface p-3 sm:grid-cols-2 lg:grid-cols-3">
            <label>{{ t('upstreamPools.upstreamModel') }}<input v-model.trim="modelRoute.model" data-testid="route-model" required class="input w-full" /></label>
            <label>{{ t('upstreamPools.upstreamProtocol') }}<select v-model="modelRoute.protocol" data-testid="route-protocol" class="input w-full"><option value="inherit">{{ t('upstreamPools.inherit') }}</option><option value="responses">Responses</option><option value="chat_completions">Chat Completions</option></select></label>
            <label>{{ t('upstreamPools.pricingMethod') }}<select v-model="modelRoute.pricing" data-testid="route-pricing" class="input w-full" @change="resetRoutePrices(modelRoute)"><option value="inherit">{{ t('upstreamPools.inherit') }}</option><option value="per_request">{{ t('upstreamPools.perRequest') }}</option><option value="per_token">{{ t('upstreamPools.perToken') }}</option></select></label>
            <label v-if="modelRoute.pricing !== 'inherit'">{{ t('upstreamPools.currency') }}<select v-model="modelRoute.currency" data-testid="route-currency" class="input w-full"><option value="USD">USD</option><option value="CNY">CNY</option></select></label>
            <label v-if="modelRoute.pricing === 'per_request'">{{ t('upstreamPools.pricePerRequest') }}<input v-model.number="modelRoute.per_request" data-testid="route-per-request" type="number" min="0.000000001" step="any" required class="input w-full" /></label>
            <template v-if="modelRoute.pricing === 'per_token'"><label>{{ t('upstreamPools.inputPrice') }}<input v-model.number="modelRoute.input_per_million" data-testid="route-input-price" type="number" min="0" step="any" required class="input w-full" /></label><label>{{ t('upstreamPools.outputPrice') }}<input v-model.number="modelRoute.output_per_million" data-testid="route-output-price" type="number" min="0" step="any" required class="input w-full" /></label></template>
            <button type="button" class="btn btn-danger btn-sm" @click="line.model_routes?.splice(routeIndex, 1)">{{ t('upstreamPools.removeModelRoute') }}</button>
          </div>
          <button type="button" class="btn btn-secondary" @click="addModelRoute(line)">{{ t('upstreamPools.addModelRoute') }}</button>
        </details>
        <p v-if="line.platform === 'gateway'" class="text-sm text-[var(--ritel-orange-deep)]">{{ t('upstreamPools.gatewayAccountsCurrentlyDoNot') }}</p>
        <div v-if="line.observed_rate != null" class="text-sm">
          <span>{{ t('upstreamPools.observedQuote') }}: {{ line.observed_rate }}</span>
          <label class="block">{{ t('upstreamPools.targetModel') }}<input v-model.trim="copyModels[index]" class="input w-full" /></label>
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="!copyModels[index]"
            @click="copyQuote(line, index)">{{ t('upstreamPools.copyToModelCost') }}</button>
          <p>{{ t('upstreamPools.checkTheUnitAndBilling') }}</p>
        </div>
        <details v-if="line.platform !== 'gateway'">
          <summary class="font-medium">{{ t('upstreamPools.qualityRule') }}</summary>
          <p class="text-sm text-ink-muted">{{ t('upstreamPools.enabledControlsScheduledPersistentChecks') }}</p>
          <div v-if="line.rule" class="mt-2 grid gap-3 md:grid-cols-3">
            <SwitchField v-model="line.rule.enabled" :disabled="line.platform !== 'openai' && !line.rule.enabled" :label="t('upstreamPools.enabled')" />
            <label>{{ t('upstreamPools.mode') }}<select v-model="line.rule.mode" :disabled="line.platform !== 'openai'" class="input w-full">
              <option value="observe">{{ t('upstreamPools.observe') }}</option>
              <option value="persistent">Persistent</option>
              <option value="model">{{ t('upstreamPools.model') }}</option>
            </select>
            </label>
            <label>{{ t('upstreamPools.model') }}<input v-model="line.rule.model" data-testid="pool-rule-model" class="input w-full" />
            </label>
            <label>{{ t('upstreamPools.controlEffort') }}<select v-model="line.rule.control_effort" class="input w-full" data-testid="pool-control-effort"><option v-for="effort in probeEfforts" :key="effort" :value="effort">{{ effort }}</option></select></label>
            <label>{{ t('upstreamPools.targetEffort') }}<select v-model="line.rule.target_effort" class="input w-full" data-testid="pool-target-effort"><option v-for="effort in probeEfforts" :key="effort" :value="effort">{{ effort }}</option></select></label>
            <p class="text-sm text-ink-muted md:col-span-3">{{ t('upstreamPools.effortIsolationHint') }}</p>
            <label>{{ t('upstreamPools.localGroupIdsCommaSeparated2') }}<input :value="(line.rule.group_ids || []).join(',')" class="input w-full" @change="line.rule.group_ids = parseGroups($event)" />
            </label>
            <label v-for="field in ruleFields" :key="field">{{ t(`upstreamPools.rule.${field}`) }}<input
              v-model.number="line.rule[field]"
              type="number"
              min="1"
              class="input w-full" />
            </label>
            <SwitchField v-model="line.rule.trace_enabled" :label="t('upstreamPools.fingerprintObservation')" />
            <label>{{ t('upstreamPools.fingerprintModel') }}<input v-model="line.rule.trace_model" class="input w-full" />
            </label>
          </div>
          <button
            v-else
            type="button"
            class="btn btn-secondary"
            @click="line.rule = defaultRule()">{{ t('upstreamPools.configureRule') }}</button>
          <p class="text-sm text-ink-muted">{{ t('upstreamPools.fingerprintResultsAreObservationalOnly') }}</p>
        </details>
        <p v-if="line.account_id" class="text-sm text-ink-muted">{{ t('upstreamPools.existingAccountNamePlatformGroups') }}</p>
        <button type="button" class="btn btn-danger btn-sm" @click="removeLine(index)">{{ t('upstreamPools.removeLine') }}</button>
      </div>
      <section class="space-y-3 text-sm [overflow-wrap:anywhere]">
        <p>{{ t('upstreamPools.inspectHint') }}</p>
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="busy || duplicateDraft"
          @click="inspectDraft">{{ t('upstreamPools.inspect') }}</button>
        <p v-if="inspection.length && inspectionStale" role="status">{{ t('upstreamPools.inspectStale') }}</p>
        <div v-if="!inspectionStale && inspection.length" class="choice-list">
          <label v-for="item in inspection" :key="item.index">
            <input v-model="excluded" type="checkbox" :value="item.index" />
            <span>
              {{ t('upstreamPools.exclude') }} #{{ item.index + 1 }} · {{ item.status }} · {{ item.detail }}
              · {{ draft.lines[item.index]?.remote_group || '—' }} → {{ item.remote_group || '—' }}
              · {{ draft.lines[item.index]?.observed_rate ?? '—' }} → {{ item.observed_rate ?? '—' }}
              · {{ (draft.lines[item.index]?.observed_models || []).join(', ') || '—' }} → {{ (item.observed_models || []).join(', ') || '—' }}
            </span>
          </label>
        </div>
        <button
          v-if="!inspectionStale && inspection.some(item => item.observed_models?.length && !draft.lines[item.index]?.account_id)"
          type="button"
          class="btn btn-secondary"
          @click="applyInspectedModels">{{ t('upstreamPools.acceptInitialModels') }}</button>
        <button
          v-if="excluded.length && !inspectionStale"
          type="button"
          class="btn btn-secondary"
          @click="removeExcluded">{{ t('upstreamPools.applyExclusions') }}</button>
        <p>{{ t('upstreamPools.callsEstimate') }}: {{ estimatedCalls }}</p><p>{{ t('upstreamPools.costUnknown') }}</p>
      </section>
      <section class="space-y-3 text-sm [overflow-wrap:anywhere]" data-testid="pool-draft-preview">
        <AppHeading as="h3" variant="subsection">{{ t('upstreamPools.draftPreview') }}</AppHeading>
        <p>{{ t('upstreamPools.newCount') }}: {{ draft.lines.filter(line => !line.account_id).length }} · {{ t('upstreamPools.linkCount') }}: {{ draft.lines.filter(line => line.account_id).length }}</p>
        <ul><li v-for="(line, index) in draft.lines" :key="index">{{ line.account_id ? `#${line.account_id}` : line.api_key ? `••••${line.api_key.length > 4 ? line.api_key.slice(-4) : ''}` : line.provider_key_id || '—' }} · {{ line.name || '—' }} · {{ line.remote_group || '—' }}</li></ul>
        <p v-if="duplicateDraft" role="alert" class="text-[var(--ritel-danger)]">{{ t('upstreamPools.duplicateWarning') }}</p>
      </section>
      <fieldset v-if="localGroups.length" class="min-w-0 space-y-2">
        <legend class="font-medium">{{ t('upstreamPools.batchGroups') }}</legend>
        <div class="choice-list">
          <label v-for="group in localGroups" :key="group.id">
            <input v-model="defaultGroupIds" type="checkbox" :value="group.id" />
            <span>{{ group.name }} · #{{ group.id }}</span>
          </label>
        </div>
      </fieldset>
      <button v-if="providerKeys.length" class="btn btn-secondary" type="button" @click="addProviderLines">{{ t('upstreamPools.allProviderKeys') }}</button>
      <label class="block">{{ t('upstreamPools.addKeysInBulkOne') }}<textarea
        v-model="bulkKeys"
        class="input w-full"
        rows="3"
        autocomplete="off" />
      </label>
      <button type="button" class="btn btn-secondary" @click="addBulk">{{ t('upstreamPools.addToDraftLines') }}</button>
      <button type="button" class="btn btn-secondary" @click="addLine">{{ t('upstreamPools.addLine') }}</button>
    </fieldset>
    <p v-if="error" role="alert" class="text-[var(--ritel-danger)]">{{ error }}</p>
    <div class="flex flex-wrap gap-2">
      <button type="submit" class="btn btn-tonal" :disabled="!canSubmit">{{ t('upstreamPools.save') }}</button>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ t('upstreamPools.cancel') }}</button>
    </div>
  </form>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UpstreamChannel } from '@/api/admin/upstreamChannels'
import AppHeading from '@/components/common/AppHeading.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { extractApiErrorMessage } from '@/utils/apiError'
import { client, defaultRule, defaultScheduling, editPool, emptyLine, endpoint, parseCosts, poolPayload, schedulingFields,
  type Line, type ModelRoute, type Pool } from './poolDraft'

const props = defineProps<{ initial: Pool; localGroups: { id: number; name: string }[]; initialGroups: number[] }>()
const emit = defineEmits<{ saved: []; cancel: [] }>()
const { t } = useI18n()
const draft = ref(editPool(props.initial))
const costInputs = ref(draft.value.lines.map(line => Object.keys(line.model_costs || {}).length ? JSON.stringify(line.model_costs) : ''))
const copyModels = ref<string[]>(draft.value.lines.map(() => ''))
const defaultGroupIds = ref([...props.initialGroups])
const busy = ref(false)
const error = ref('')
const channelError = ref('')
const channelOptions = ref<UpstreamChannel[]>([])
const providers = ref<{ id: number; name: string; site_type: string; base_url: string }[]>([])
const providerKeys = ref<{ id: string; name: string; group_name: string; available: boolean }[]>([])
const bulkRemote = ref(''), bulkGroup = ref(0), bulkKeys = ref('')
const ruleFields = ['interval_minutes', 'rest_minutes', 'failures', 'passes', 'daily_limit', 'trace_interval_minutes'] as const
const probeEfforts = ['minimal', 'low', 'medium', 'high', 'xhigh', 'disabled']
const keys = new WeakMap<Line, number>()
let nextKey = 0
function lineKey(line: Line) {
  if (!keys.has(line)) keys.set(line, ++nextKey)
  return keys.get(line)!
}
const message = (cause: unknown) => extractApiErrorMessage(cause, t('common.error'))
let alive = true
let keyRequest = 0
onBeforeUnmount(() => { alive = false; keyRequest++ })
onMounted(() => {
  void loadChannels()
  if (draft.value.id) {
    void loadProviders()
    void loadKeys()
  }
})
async function loadChannels() {
  channelError.value = ''
  try {
    const { listUpstreamChannels } = await import('@/api/admin/upstreamChannels')
    const options: UpstreamChannel[] = []
    for (let page = 1; alive; page++) {
      const { items, total } = await listUpstreamChannels('', page)
      if (!items?.length) break
      options.push(...items)
      if (!Number.isFinite(total) || options.length >= total) break
    }
    channelOptions.value = options
  } catch (e) { channelError.value = message(e) }
}
async function loadProviders() {
  try {
    const api = await client()
    const all: typeof providers.value = []
    for (let page = 1; alive; page++) {
      const { data } = await api.get('/admin/providers', { params: { search: '', status: '', page, page_size: 100 } })
      if (!data.items?.length) break
      all.push(...data.items)
      if (!Number.isFinite(data.total) || all.length >= data.total) break
    }
    providers.value = all
  } catch (e) { error.value = message(e) }
}
function selectProvider() {
  const provider = providers.value.find(item => item.id === draft.value.provider_id)
  if (provider) {
    draft.value.kind = provider.site_type === 'newapi' ? 'new_api' : 'sub2api'
    draft.value.base_url = provider.base_url.replace(/\/+$/, '')
  }
  for (const line of draft.value.lines) if (!line.account_id) line.provider_key_id = ''
  void loadKeys()
}
async function loadKeys() {
  const request = ++keyRequest
  const id = draft.value.provider_id
  providerKeys.value = []
  if (!id) return
  try {
    const { data } = await (await client()).get(`/admin/providers/${id}/keys`)
    if (request === keyRequest) providerKeys.value = data.keys || []
  } catch (e) { if (request === keyRequest) error.value = message(e) }
}
function copyQuote(line: Line, index: number) {
  try {
    const costs = parseCosts(costInputs.value[index])
    costInputs.value[index] = JSON.stringify({ ...costs, [copyModels.value[index]!]: line.observed_rate })
  } catch { error.value = t('upstreamPools.modelCostsMustBeA') }
}
function applyRule() {
  const rule = draft.value.lines[0]?.rule
  if (!rule) { error.value = t('upstreamPools.configureTheFirstLineRule'); return }
  for (const line of draft.value.lines) {
    if (line.platform === 'gateway' || (bulkRemote.value && line.remote_group !== bulkRemote.value)) continue
    if (bulkGroup.value && !line.group_ids?.includes(bulkGroup.value)) continue
    line.rule = { ...rule, group_ids: [...(rule.group_ids ?? [])] }
  }
}
function fillProviderLine(line: Line) {
  const selected = providerKeys.value.find(key => key.id === line.provider_key_id)
  if (!selected) return
  line.api_key = ''
  line.remote_group = selected.group_name || ''
  line.name = selected.name || line.remote_group || 'Key #' + selected.id
}
function addProviderLines() {
  const selected = new Set(draft.value.lines.map(line => line.provider_key_id))
  const available = providerKeys.value.filter(key => key.available && !selected.has(key.id))
  if (available.length + draft.value.lines.length > 100) {
    error.value = t('upstreamPools.tooMany')
    return
  }
  for (const key of available) {
    addLine()
    const line = draft.value.lines[draft.value.lines.length - 1]
    line.provider_key_id = key.id
    fillProviderLine(line)
  }
}
function addBulk() {
  const pool = draft.value
  const seen = new Set(pool.lines.map(l => l.api_key?.trim()))
  const pending = []
  for (const row of bulkKeys.value.split(/\r?\n/)) {
    if (!row.trim()) continue
    const fields = row.trim().split(/[,，\t]/).map(part => part.trim())
    const [group, key, limit] = fields.length === 1 ? ['',fields[0],''] : fields
    const cap = limit ? Number(limit) : pool.concurrency
    if (!key || fields.length>3 || !Number.isSafeInteger(cap) || cap<1 || cap>1000000) {
      error.value = t('upstreamPools.invalidBulk')
      return
    }
    if (seen.has(key)) continue
    seen.add(key)
    pending.push({ group, key, cap })
  }
  if (pending.length + pool.lines.length > 100) {
    error.value = t('upstreamPools.tooMany')
    return
  }
  for (const {group,key,cap} of pending) {
    addLine()
    const line = pool.lines[pool.lines.length - 1]
    line.name = group || pool.name + ' #' + pool.lines.length
    line.remote_group = group
    line.api_key = key
    line.concurrency = cap
  }
  bulkKeys.value = ''
  error.value = ''
}
interface InspectionItem { index: number; status: string; detail: string; remote_group?: string; observed_rate?: number; observed_models?: string[] }
const inspection = ref<InspectionItem[]>([]), excluded = ref<number[]>([]), inspectedSnapshot = ref('')
const draftSnapshot = computed(() => JSON.stringify({ draft: draft.value, costs: costInputs.value }))
const inspectionStale = computed(() => inspectedSnapshot.value !== draftSnapshot.value)
const estimatedCalls = computed(() => (draft.value?.lines || []).reduce((sum, line) => {
    const r = line.rule
    if (!r) return sum
    const checks = r.enabled && r.interval_minutes > 0 ? Math.ceil(1440 / r.interval_minutes) * 2 : 0
    const traces = r.trace_enabled && r.trace_interval_minutes > 0 ? Math.ceil(1440 / r.trace_interval_minutes) * 3 : 0
    return sum + Math.min(r.daily_limit || 0, checks + traces)
}, 0))
function setInitialModels(line: Line, event: Event) {
  const raw = (event.target as HTMLInputElement).value
  line.initial_models = [...new Set(raw.split(/[,，\s]+/).filter(Boolean))]
}
function applyInspectedModels() {
  if (inspectionStale.value) return
  for (const item of inspection.value) {
    const line = draft.value.lines[item.index]
    if (!line || line.account_id || line.platform === 'gateway' || line.initial_models?.length || excluded.value.includes(item.index)) continue
    if (item.observed_models?.length) line.initial_models = [...item.observed_models]
  }
  inspectedSnapshot.value = draftSnapshot.value
}
function removeExcluded() {
    if (inspectionStale.value) return
    draft.value.lines = draft.value.lines.filter((_, i) => !excluded.value.includes(i))
    costInputs.value = costInputs.value.filter((_, i) => !excluded.value.includes(i))
    copyModels.value = copyModels.value.filter((_, i) => !excluded.value.includes(i))
    excluded.value = []; inspection.value = []
}
const duplicateDraft = computed(() => {
    const seen = new Set<string>()
    for (const line of draft.value?.lines || []) {
        const key = line.account_id ? `account:${line.account_id}` : line.api_key?.trim() ? `key:${line.api_key.trim()}` : line.provider_key_id ? `provider:${line.provider_key_id}` : ''
        if (key && seen.has(key)) return true
        if (key) seen.add(key)
    }
    return false
})
function addLine() {
  if (draft.value.lines.length >= 100) { error.value = t('upstreamPools.tooMany'); return }
  draft.value.lines.push(emptyLine(draft.value.concurrency || 1, defaultGroupIds.value))
  costInputs.value.push('')
  copyModels.value.push('')
}
function removeLine(index: number) {
  draft.value.lines.splice(index, 1)
  costInputs.value.splice(index, 1)
  copyModels.value.splice(index, 1)
}
function setAccountId(line: Line, event: Event) {
  const id = Number((event.target as HTMLInputElement).value)
  line.account_id = Number.isSafeInteger(id) && id > 0 ? id : 0
  if (line.account_id) { line.api_key = ''; line.provider_key_id = ''; line.initial_models = [] }
}
function parseGroups(event: Event) {
  return (event.target as HTMLInputElement).value.split(/[,，]/).map(Number).filter(n => Number.isSafeInteger(n) && n > 0)
}
function addModelRoute(line: Line) {
  (line.model_routes ||= []).push({ model: '', protocol: 'inherit', pricing: 'inherit', currency: 'USD' })
}
function resetRoutePrices(route: ModelRoute) {
  delete route.per_request
  delete route.input_per_million
  delete route.output_per_million
}
function payload() {
  error.value = ''
  try { return poolPayload(draft.value, costInputs.value) }
  catch (e) { error.value = e instanceof Error ? t(e.message) : t('common.error') }
}
async function inspectDraft() {
  if (busy.value || duplicateDraft.value) return
  const body = payload()
  if (!body) return
  const snapshot = draftSnapshot.value
  busy.value = true
  inspection.value = []
  excluded.value = []
  try {
    const api = await client()
    if (!alive) return
    const { data } = await api.post(`${endpoint}/inspect`, body, { timeout: 120000 })
    inspection.value = data.items || []
    inspectedSnapshot.value = snapshot
  } catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
const canSubmit = computed(() => !busy.value && !duplicateDraft.value &&
  (!draft.value.upstream_channel_id || draft.value.confirm_upstream_channel_binding))
let operation: { key: string; snapshot: string } | undefined
async function save() {
  if (!canSubmit.value) return
  const body = payload()
  if (!body) return
  const snapshot = JSON.stringify(body)
  if (operation && operation.snapshot !== snapshot) {
    error.value = t('upstreamPools.previousSaveOutcomeIsUncertain')
    return
  }
  busy.value = true
  try {
    operation ??= { key: crypto.randomUUID(), snapshot }
    const api = await client()
    if (!alive) return
    await api.post(endpoint, body, { headers: { 'Idempotency-Key': operation.key } })
    if (alive) emit('saved')
  } catch (e) {
    const rejection = e as { status?: number; response?: { status?: number } }
    const status = rejection?.status ?? rejection?.response?.status
    if (status && [400, 403, 404, 422].includes(status)) operation = undefined
    error.value = message(e)
  } finally { busy.value = false }
}
defineExpose({ busy })
</script>
