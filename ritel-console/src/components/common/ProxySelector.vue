<template>
  <div class="relative min-w-0">
    <button ref="trigger" type="button" class="select-trigger flex w-full min-w-0 items-center justify-between gap-2 text-sm"
      :class="{ 'select-trigger-open': open }" :aria-expanded="open" aria-haspopup="dialog" :aria-controls="open ? panelId : undefined"
      :aria-labelledby="ariaLabelledby" :disabled="disabled" @click="open = !open" @keydown.down.prevent="open = true">
      <span class="select-value min-w-0 truncate text-left" :title="selectedLabel">{{ selectedLabel }}</span>
      <Icon name="chevronDown" class="shrink-0 text-ink-muted" :class="{ 'rotate-180': open }" size="md" />
    </button>
    <Teleport to="body">
      <div v-if="open" :id="panelId" ref="panel" role="dialog" :aria-label="t('admin.proxies.searchProxies')"
        class="select-dropdown dropdown min-w-0 overflow-y-auto overscroll-contain" :style="position" @click.stop @keydown="handleNavigation">
        <div class="flex min-w-0 items-center gap-2 px-2">
          <label class="flex min-h-11 min-w-0 flex-1 items-center gap-2" data-field-role="filter">
            <Icon name="search" size="sm" class="shrink-0 text-ink-muted" />
            <span class="sr-only">{{ t('admin.proxies.searchProxies') }}</span>
            <input ref="searchInput" v-model="search" type="text" :placeholder="t('admin.proxies.searchProxies')"
              class="select-search-input min-w-0 flex-1 bg-transparent text-sm" @keydown.enter.prevent />
          </label>
          <button v-if="options.length" type="button" class="batch-test-btn btn btn-ghost btn-icon shrink-0"
            :disabled="batchTesting" :aria-label="t('admin.proxies.batchTest')" :title="t('admin.proxies.batchTest')" @click="testAll">
            <LoadingSpinner v-if="batchTesting" size="sm" />
            <Icon v-else name="play" size="sm" />
          </button>
        </div>
        <div v-if="nativeIpv6?.status?.configured" class="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-3 p-2">
          <button type="button" class="btn btn-secondary btn-sm" data-testid="allocate-ipv6"
            :disabled="nativeIpv6.allocating || !nativeIpv6.status.available" @click="allocateIpv6">
            {{ t('admin.proxies.nativeIpv6.allocate') }}
          </button>
          <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.nativeIpv6" :user-id="nativeIpv6.userId" />
          <p v-if="allocationError || !nativeIpv6.status.available" role="alert" class="input-error-text w-full [overflow-wrap:anywhere]">
            {{ allocationError || nativeIpv6.status.error || t('admin.proxies.nativeIpv6.unavailable') }}
          </p>
        </div>
        <div class="select-options max-h-60 overflow-y-auto overscroll-contain">
          <button v-for="option in defaults" :key="option.label" type="button" class="select-option dropdown-item"
            :data-testid="option.value === 0 ? 'proxy-direct' : undefined" :disabled="nativeIpv6?.allocating"
            :aria-pressed="modelValue === option.value" @click="selectOption(option.value)">
            <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ option.label }}</span>
            <Icon v-if="modelValue === option.value" name="check" size="sm" />
          </button>
          <div v-for="proxy in filtered" :key="proxy.id" class="flex min-w-0 items-center gap-1">
            <button type="button" class="select-option dropdown-item min-w-0 flex-1 flex-wrap"
              :aria-disabled="assigned(proxy)" :disabled="assigned(proxy) || nativeIpv6?.allocating"
              :aria-pressed="modelValue === proxy.id" @click="selectOption(proxy.id)">
              <span class="grid min-w-0 flex-1 basis-28 gap-1 whitespace-normal [overflow-wrap:anywhere]">
                <span class="font-medium">{{ proxy.name }}</span>
                <span class="text-sm text-ink-muted">{{ formatProxyUrl(proxy) }}</span>
                <StatusBadge v-if="results[proxy.id]" class="justify-self-start" :status="results[proxy.id].success ? 'success' : 'failed'"
                  :label="resultLabel(results[proxy.id])" />
              </span>
              <span v-if="assigned(proxy)" class="text-sm">{{ t('admin.accounts.ipv6Assigned') }}</span>
              <span v-else-if="proxy.account_count !== undefined" class="text-sm tabular-nums" data-test="proxy-account-count"
                :title="t('admin.proxies.selectorAccountCountTitle')">{{ t('admin.proxies.selectorAccountCount', proxy.account_count) }}</span>
              <Icon v-if="modelValue === proxy.id" name="check" size="sm" />
            </button>
            <button type="button" class="test-btn btn btn-ghost btn-icon shrink-0" :disabled="testing.has(proxy.id)"
              :aria-label="`${t('admin.proxies.testConnection')} ${proxy.name}`" :title="t('admin.proxies.testConnection')" @click="test(proxy)">
              <LoadingSpinner v-if="testing.has(proxy.id)" size="sm" />
              <Icon v-else name="play" size="sm" />
            </button>
          </div>
          <div v-if="!filtered.length && search" role="status" class="px-4 py-6 text-center text-sm text-ink-muted">{{ t('common.noOptionsFound') }}</div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Icon from '@/components/icons/Icon.vue'
import LoadingSpinner from './LoadingSpinner.vue'
import NewFeatureBadge from './NewFeatureBadge.vue'
import StatusBadge from './StatusBadge.vue'
import type { AccountNativeIpv6 } from '@/composables/useAccountProxies'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { Proxy } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'
import { isSharedProxy } from '@/utils/oauthProxyPool'
import { formatProxyUrl } from '@/utils/proxyUrl'

const props = defineProps<{
  modelValue: number | null
  proxies: Proxy[]
  disabled?: boolean
  ariaLabelledby?: string
  nativeIpv6?: AccountNativeIpv6
  autoAssignIpv6?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>()
const { t } = useI18n()
const { trigger, panel, open, position, onKeydown, close, closeAndFocus } = useFloatingMenu({ width: 320, height: 360 })
const panelId = useId()
const searchInput = ref<HTMLInputElement | null>(null)
const search = ref('')
const allocationError = ref('')
const options = computed(() => props.nativeIpv6 ? props.proxies : props.proxies.filter(isSharedProxy))
const assigned = (proxy: Proxy) => !isSharedProxy(proxy) && (proxy.account_count ?? 0) > 0 && proxy.id !== props.nativeIpv6?.currentProxyId
const defaults = computed(() => props.autoAssignIpv6 ? [
  { value: null, label: t('admin.accounts.autoAssignIpv6') },
  { value: 0, label: t('admin.accounts.directConnection') },
] : [{ value: null, label: t('admin.accounts.noProxy') }])
const selectedLabel = computed(() => {
  const proxy = options.value.find(item => item.id === props.modelValue)
  if (proxy) return `${proxy.name} (${formatProxyUrl(proxy)})`
  return defaults.value.find(option => option.value === props.modelValue)?.label ?? defaults.value[0].label
})
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase()
  return query ? options.value.filter(proxy => proxy.name.toLowerCase().includes(query) || proxy.host.toLowerCase().includes(query)) : options.value
})
watch(() => props.disabled, disabled => { if (disabled) close() })
watch(open, visible => {
  if (visible) void nextTick(() => searchInput.value?.focus())
  else search.value = ''
})
function handleNavigation(event: KeyboardEvent) {
  if (event.target === searchInput.value) {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || event.isComposing) return
    event.preventDefault()
    const choices = panel.value?.querySelectorAll<HTMLButtonElement>('.select-option:enabled')
    if (choices?.length) choices[event.key === 'ArrowUp' ? choices.length - 1 : 0].focus()
  } else onKeydown(event)
}
function selectOption(value: number | null) {
  if (props.disabled || props.nativeIpv6?.allocating) return
  allocationError.value = ''
  emit('update:modelValue', value)
  closeAndFocus()
}
async function allocateIpv6() {
  const native = props.nativeIpv6
  if (props.disabled || !native?.status?.available || native.allocating) return
  allocationError.value = ''
  try {
    const id = await native.allocate()
    if (id !== null) selectOption(id)
  } catch (error) {
    allocationError.value = extractApiErrorMessage(error, t('admin.proxies.nativeIpv6.allocateFailed'))
  }
}

type Result = Pick<Awaited<ReturnType<typeof adminAPI.proxies.testProxy>>, 'success' | 'country' | 'latency_ms'>
const results = reactive<Record<number, Result>>({})
const testing = reactive(new Set<number>())
const batchTesting = ref(false)
function resultLabel(result: Result) {
  if (!result.success) return t('admin.proxies.testFailed')
  return [result.country, result.latency_ms != null ? `${result.latency_ms}ms` : ''].filter(Boolean).join(' · ') || t('common.success')
}
async function test(proxy: Proxy) {
  if (testing.has(proxy.id)) return
  testing.add(proxy.id)
  try { results[proxy.id] = await adminAPI.proxies.testProxy(proxy.id) }
  catch { results[proxy.id] = { success: false } }
  finally { testing.delete(proxy.id) }
}
async function testAll() {
  if (batchTesting.value) return
  batchTesting.value = true
  try { await Promise.all(options.value.map(test)) }
  finally { batchTesting.value = false }
}
</script>

<style scoped>
.select-option[aria-pressed='true'] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.select-option:disabled { cursor: not-allowed; opacity: .6; }
</style>
