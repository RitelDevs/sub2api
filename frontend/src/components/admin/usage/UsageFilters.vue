<template>
  <div class="usage-filters" :data-mode="mode">
    <div class="filter-controls usage-filter-controls">
      <slot name="before-filters" />
      <UsageSearchField v-if="!observerMode" ref="userSearchRef" v-model="userKeyword" class="usage-filter-field" name="user" :label="t('admin.usage.userFilter')" :placeholder="t('admin.usage.searchUserPlaceholder')"
        :options="userOptions" :open="showUserDropdown" :clearable="!!filters.user_id" :show-label="isForm"
        @search="debounceUserSearch" @focus="showUserDropdown = true" @clear="clearUser" @select="selectUser($event.user)" />
      <div class="usage-filter-field" :data-set="isSet(filters.model)">
        <label :id="`${uid}-model`" :class="labelClass">{{ t('usage.model') }}</label>
        <Select v-model="filters.model" :aria-labelledby="`${uid}-model`" :aria-label="t('usage.model')" :placeholder="t('usage.model')" :options="modelOptions" searchable creatable @change="emitChange" />
      </div>
      <div class="usage-filter-field" :data-set="isSet(filters.group_id)">
        <label :id="`${uid}-group_id`" :class="labelClass">{{ t('admin.usage.group') }}</label>
        <Select v-model="filters.group_id" :aria-labelledby="`${uid}-group_id`" :aria-label="t('admin.usage.group')" :placeholder="t('admin.usage.group')" :options="groupOptions" searchable @change="emitChange" />
      </div>
      <button v-if="!isForm" type="button" class="chip" :aria-expanded="moreOpen" :data-on="moreCount > 0" @click="moreOpen = !moreOpen">
        {{ moreLabel }}<template v-if="moreCount"> {{ moreCount }}</template><Icon name="chevronDown" size="sm" :class="{ 'rotate-180': moreOpen }" />
      </button>
      <div v-if="showActions" class="usage-filter-actions">
        <RefreshButton @click="$emit('refresh')" />
        <button type="button" class="btn btn-ghost" @click="$emit('reset')">{{ t('common.reset') }}</button>
      </div>
      <div v-if="showActions" class="usage-filter-tools">
        <slot name="after-reset" />
        <template v-if="showRecordActions && mode === 'usage'">
          <MoreActions>
            <button type="button" class="btn btn-ghost justify-start" :disabled="exporting" @click="$emit('export')">{{ t('usage.exportExcel') }}</button>
            <button v-if="!observerMode" type="button" class="btn btn-danger justify-start" :disabled="!!filters.platform" :title="filters.platform ? t('admin.usage.platformCleanupUnavailable') : undefined" @click="$emit('cleanup')">{{ t('admin.usage.cleanup.button') }}</button>
          </MoreActions>
        </template>
      </div>
    </div>

    <div v-show="isForm || moreOpen" class="filter-controls usage-filter-controls">
      <UsageSearchField ref="apiKeySearchRef" v-model="apiKeyKeyword" class="usage-filter-field" name="api-key" :label="t('usage.apiKeyFilter')" :placeholder="t('admin.usage.searchApiKeyPlaceholder')"
        :options="apiKeyOptions" :open="showApiKeyDropdown" :clearable="!!filters.api_key_id" :show-label="isForm"
        @search="debounceApiKeySearch" @focus="onApiKeyFocus" @clear="onClearApiKey" @select="selectApiKey($event.key)" />
      <div v-if="showPlatformFilter" data-testid="usage-platform-filter" class="usage-filter-field" :data-set="isSet(filters.platform)">
        <label for="usage-platform" :class="labelClass">{{ t('admin.usage.platform') }}</label>
        <Select id="usage-platform" :model-value="filters.platform ?? null" :options="platformOptions" :aria-label="t('admin.usage.platform')" :title="t('admin.usage.platformHistoryHint')" searchable
          @update:model-value="filters.platform = $event || undefined" @change="emitChange" />
        <NewFeatureBadge v-if="noticeUserId != null" :notice-id="mode === 'errors' ? NEW_FEATURE_NOTICES.adminErrorPlatform : NEW_FEATURE_NOTICES.adminUsagePlatform" :user-id="noticeUserId" />
      </div>
      <UsageSearchField ref="accountSearchRef" v-model="accountKeyword" class="usage-filter-field" name="account" :label="t('admin.usage.account')" :placeholder="t('admin.usage.searchAccountPlaceholder')"
        :options="accountOptions" :open="showAccountDropdown" :clearable="!!filters.account_id" :show-label="isForm"
        @search="debounceAccountSearch" @focus="showAccountDropdown = true" @clear="clearAccount" @select="selectAccount($event.account)" />
      <div v-if="showBilling" class="usage-filter-field" :data-set="isSet(filters.request_type)">
        <label :id="`${uid}-request_type`" :class="labelClass">{{ t('usage.type') }}</label>
        <Select v-model="filters.request_type" :aria-labelledby="`${uid}-request_type`" :aria-label="t('usage.type')" :options="requestTypeOptions" @change="emitChange" />
      </div>
      <div v-if="showDimensions" class="usage-filter-field" :data-set="isSet(filters.native_compaction_v2)">
        <label :id="`${uid}-native_compaction_v2`" :class="labelClass">{{ t('usage.compactionFilter') }}</label>
        <Select v-model="filters.native_compaction_v2" :aria-labelledby="`${uid}-native_compaction_v2`" :aria-label="t('usage.compactionFilter')" :options="compactionOptions" @change="emitChange" />
      </div>
      <div v-if="showBilling" class="usage-filter-field" :data-set="isSet(filters.billing_type)">
        <label :id="`${uid}-billing_type`" :class="labelClass">{{ t('admin.usage.billingType') }}</label>
        <Select v-model="filters.billing_type" :aria-labelledby="`${uid}-billing_type`" :aria-label="t('admin.usage.billingType')" :options="billingTypeOptions" @change="emitChange" />
      </div>
      <div v-if="showDimensions" class="usage-filter-field" :data-set="isSet(filters.billing_mode)">
        <label :id="`${uid}-billing_mode`" :class="labelClass">{{ t('admin.usage.billingMode') }}</label>
        <Select v-model="filters.billing_mode" :aria-labelledby="`${uid}-billing_mode`" :aria-label="t('admin.usage.billingMode')" :options="billingModeOptions" @change="emitChange" />
      </div>
      <div v-if="showDimensions" class="usage-filter-field" :data-set="isSet(filters.upstream_model_mismatch)">
        <label :id="`${uid}-upstream_model_mismatch`" :class="labelClass">{{ t('admin.usage.upstreamModelAudit') }}</label>
        <Select v-model="filters.upstream_model_mismatch" :aria-labelledby="`${uid}-upstream_model_mismatch`" :aria-label="t('admin.usage.upstreamModelAudit')" :options="upstreamModelMismatchOptions" @change="emitChange" />
      </div>
      <div v-if="mode === 'errors'" class="usage-filter-field" :data-set="isSet(filters.error_phase)">
        <label :id="`${uid}-error_phase`" :class="labelClass">{{ t('admin.ops.errorLog.type') }}</label>
        <Select v-model="filters.error_phase" :aria-labelledby="`${uid}-error_phase`" :aria-label="t('admin.ops.errorLog.type')" :options="errorPhaseOptions" @change="emitChange" />
      </div>
      <div v-if="mode === 'errors'" class="usage-filter-field" :data-set="isSet(filters.error_category)">
        <label :id="`${uid}-error_category`" :class="labelClass">{{ t('usage.errors.category') }}</label>
        <Select v-model="filters.error_category" :aria-labelledby="`${uid}-error_category`" :aria-label="t('usage.errors.category')" :options="errorCategoryOptions" @change="emitChange" />
      </div>
      <div v-if="mode === 'errors'" class="usage-filter-field" :data-set="isSet(filters.status_code)">
        <label :id="`${uid}-status_code`" :class="labelClass">{{ t('admin.ops.errorLog.status') }}</label>
        <Select v-model="filters.status_code" :aria-labelledby="`${uid}-status_code`" :aria-label="t('admin.ops.errorLog.status')" :options="statusCodeOptions" @change="emitChange" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import MoreActions from '@/components/common/MoreActions.vue'
import { useId, ref, onMounted, onUnmounted, toRef, watch, computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import UsageSearchField from './UsageSearchField.vue'
import { usageWords } from '@/components/user/usageAnalytics'
import { observerUsageAPI, type UsageFilterOption } from '@/api/observerUsage'
import { observerUsageContext } from './observerUsageContext'
import { adminAPI } from '@/api/admin'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import { COMMON_ERROR_STATUS_CODES } from '@/utils/errorBadges'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import type { SimpleUser } from '@/api/admin/usage'

type ModelValue = Record<string, any>

interface Props {
  modelValue: ModelValue
  noticeUserId?: number
  exporting: boolean
  startDate: string
  endDate: string
  showActions?: boolean
  /** Cleanup and spreadsheet export belong to the record list. */
  showRecordActions?: boolean
  modelOptions?: string[]
  /**
   * errors 模式:隐藏用量专属字段/按钮,显示错误类型+状态码(错误请求 tab 用)
   * ranking 模式:保留共享筛选，隐藏清理/导出按钮(用户排行 tab 用)
   * latency 模式:仅保留延迟报告接口支持的共享筛选
   * cleanup 模式:只显示清理接口支持的筛选项(清理弹窗用)
   */
  mode?: 'usage' | 'errors' | 'ranking' | 'connections' | 'latency' | 'cleanup'
}

const props = withDefaults(defineProps<Props>(), {
  showActions: true,
  showRecordActions: true,
  mode: 'usage'
})
const emit = defineEmits([
  'update:modelValue',
  'change',
  'refresh',
  'reset',
  'export',
  'cleanup'
])

const { t, locale } = useI18n()
const uid = useId()
const moreLabel = computed(() => usageWords(locale?.value ?? 'en').moreFilters)
const observerMode = inject(observerUsageContext, false)
const filters = toRef(props, 'modelValue')

// 清理弹窗里它是一张表单：字段名写出来，也不折叠。
const isForm = computed(() => props.mode === 'cleanup')
const labelClass = computed(() => isForm.value ? 'input-label' : 'sr-only')
const showBilling = computed(() => !['errors', 'connections', 'latency'].includes(props.mode))
const showDimensions = computed(() => props.mode === 'usage' || props.mode === 'ranking')
const isSet = (value: unknown) => value != null && value !== '' || undefined
const moreFields = computed(() => ['api_key_id', 'account_id', ...(showPlatformFilter.value ? ['platform'] : []),
  ...(showBilling.value ? ['request_type', 'billing_type'] : []),
  ...(showDimensions.value ? ['native_compaction_v2', 'billing_mode', 'upstream_model_mismatch'] : []),
  ...(props.mode === 'errors' ? ['error_phase', 'error_category', 'status_code'] : [])])
const moreCount = computed(() => moreFields.value.filter(field => isSet(filters.value[field])).length)
const moreOpen = ref(false)

type SearchField = { $el: HTMLElement }
const userSearchRef = ref<SearchField | null>(null)
const apiKeySearchRef = ref<SearchField | null>(null)
const accountSearchRef = ref<SearchField | null>(null)

const userKeyword = ref('')
const userResults = ref<SimpleUser[]>([])
const showUserDropdown = ref(false)
let userSearchTimeout: ReturnType<typeof setTimeout> | null = null
let userSearchSequence = 0

const apiKeyKeyword = ref('')
const apiKeyResults = ref<UsageFilterOption[]>([])
const showApiKeyDropdown = ref(false)
let apiKeySearchTimeout: ReturnType<typeof setTimeout> | null = null
let apiKeySearchSequence = 0

interface SimpleAccount {
  id: number
  name: string
}
const accountKeyword = ref('')
const accountResults = ref<SimpleAccount[]>([])
const showAccountDropdown = ref(false)
let accountSearchTimeout: ReturnType<typeof setTimeout> | null = null

const modelOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allModels') },
  ...(props.modelOptions ?? []).map((m) => ({ value: m, label: m })),
])
const showPlatformFilter = computed(() => !observerMode && (props.mode === 'usage' || props.mode === 'errors'))
const platformOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allPlatforms') },
  ...CONCRETE_PLATFORM_OPTIONS,
  { value: 'unknown', label: t('admin.usage.unknownPlatform') },
])
const groupOptions = ref<SelectOption[]>([{ value: null, label: t('admin.usage.allGroups') }])

const requestTypeOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'ws_v2', label: t('usage.ws') },
  { value: 'live', label: t('usage.live') },
  { value: 'stream', label: t('usage.stream') },
  { value: 'sync', label: t('usage.sync') },
  { value: 'cyber', label: t('usage.cyber') }
])

const compactionOptions = ref<SelectOption[]>([
  { value: null, label: t('usage.allCompactionTypes') },
  { value: true, label: t('usage.compactionOnly') }
])

const billingTypeOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allBillingTypes') },
  { value: 0, label: t('admin.usage.billingTypeBalance') },
  { value: 1, label: t('admin.usage.billingTypeSubscription') }
])

// 错误类型对应后端 phase 参数(与错误表"类型"徽章同语义)
const errorPhaseOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'upstream', label: t('admin.ops.errorLog.typeUpstream') },
  { value: 'account_auth', label: t('admin.ops.errorLog.typeAccountAuth') },
  { value: 'request', label: t('admin.ops.errorLog.typeRequest') },
  { value: 'auth', label: t('admin.ops.errorLog.typeAuth') },
  { value: 'routing', label: t('admin.ops.errorLog.typeRouting') },
  { value: 'internal', label: t('admin.ops.errorLog.typeInternal') },
])

// 分类码同用户端 /usage 错误筛选;"other" 无法反查为过滤条件,刻意不列
const errorCategoryCodes = ['auth', 'rate_limit', 'quota', 'invalid_request', 'service_unavailable', 'upstream', 'internal', 'cyber', 'session_blocked', 'session_identity']

const errorCategoryOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allCategories') },
  ...errorCategoryCodes.map((c) => ({ value: c, label: t('usage.errors.categories.' + c) })),
])

const statusCodeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allStatuses') },
  ...COMMON_ERROR_STATUS_CODES.map((c) => ({ value: c, label: String(c) })),
])

const billingModeOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allBillingModes') },
  { value: 'token', label: t('admin.usage.billingModeToken') },
  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
  { value: 'image', label: t('admin.usage.billingModeImage') },
  { value: 'video', label: t('admin.usage.billingModeVideo') }
])

const upstreamModelMismatchOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allUpstreamModelAudit') },
  { value: true, label: t('admin.usage.upstreamModelMismatchOnly') },
  { value: false, label: t('admin.usage.upstreamModelMatchedOnly') }
])

const userOptions = computed(() => userResults.value.map(user => ({ id: user.id, label: user.email, deleted: user.deleted, user })))
const apiKeyOptions = computed(() => apiKeyResults.value.map(key => ({ id: key.id, label: key.name, deleted: key.deleted, key })))
const accountOptions = computed(() => accountResults.value.map(account => ({ id: account.id, label: account.name, account })))

const emitChange = () => emit('change')

const clearPendingUserSearch = () => {
  if (userSearchTimeout) {
    clearTimeout(userSearchTimeout)
    userSearchTimeout = null
  }
  userSearchSequence += 1
}

const debounceUserSearch = () => {
  if (observerMode) return
  clearPendingUserSearch()
  const query = userKeyword.value.trim()
  if (!query) {
    userResults.value = []
    return
  }

  const sequence = userSearchSequence
  userSearchTimeout = setTimeout(async () => {
    userSearchTimeout = null
    try {
      const results = await adminAPI.usage.searchUsers(query)
      if (sequence === userSearchSequence) {
        userResults.value = results.sort((a, b) => Number(a.deleted) - Number(b.deleted))
      }
    } catch {
      if (sequence === userSearchSequence) {
        userResults.value = []
      }
    }
  }, 300)
}

const clearPendingApiKeySearch = () => {
  if (apiKeySearchTimeout) {
    clearTimeout(apiKeySearchTimeout)
    apiKeySearchTimeout = null
  }
  apiKeySearchSequence += 1
}

const searchApiKeys = async (userId: number | undefined, query: string, sequence: number) => {
  try {
    const results = observerMode
      ? await observerUsageAPI.filterOptions('api_key', query)
      : await adminAPI.usage.searchApiKeys(userId, query)
    if (sequence === apiKeySearchSequence && userId === filters.value.user_id) {
      apiKeyResults.value = results
    }
  } catch {
    if (sequence === apiKeySearchSequence && userId === filters.value.user_id) {
      apiKeyResults.value = []
    }
  }
}

const debounceApiKeySearch = () => {
  clearPendingApiKeySearch()
  apiKeyResults.value = []
  const sequence = apiKeySearchSequence
  const userId = filters.value.user_id
  const query = apiKeyKeyword.value || ''
  apiKeySearchTimeout = setTimeout(() => {
    apiKeySearchTimeout = null
    void searchApiKeys(userId, query, sequence)
  }, 300)
}

const selectUser = async (u: SimpleUser) => {
  if (observerMode) return
  clearPendingUserSearch()
  userKeyword.value = u.email
  showUserDropdown.value = false
  filters.value.user_id = u.id
  clearApiKey()

  emitChange()
  // Auto-load keys in the selected user's scope without delaying filtering.
  await searchApiKeys(u.id, '', apiKeySearchSequence)
}

const clearUser = () => {
  clearPendingUserSearch()
  userKeyword.value = ''
  userResults.value = []
  showUserDropdown.value = false
  filters.value.user_id = undefined
  clearApiKey()
  emitChange()
}

const selectApiKey = (k: UsageFilterOption) => {
  clearPendingApiKeySearch()
  apiKeyKeyword.value = `${k.name || String(k.id)}${k.deleted ? ` (${t('admin.usage.userDeletedBadge')})` : ''}`
  showApiKeyDropdown.value = false
  filters.value.api_key_id = k.id
  emitChange()
}

const clearApiKey = () => {
  clearPendingApiKeySearch()
  apiKeyKeyword.value = ''
  apiKeyResults.value = []
  showApiKeyDropdown.value = false
  filters.value.api_key_id = undefined
}

const onClearApiKey = () => {
  clearApiKey()
  emitChange()
}

const debounceAccountSearch = () => {
  if (accountSearchTimeout) clearTimeout(accountSearchTimeout)
  accountSearchTimeout = setTimeout(async () => {
    if (!accountKeyword.value) {
      accountResults.value = []
      return
    }
    try {
      const res = observerMode
        ? { items: await observerUsageAPI.filterOptions('account', accountKeyword.value) }
        : await adminAPI.accounts.list(1, 20, { search: accountKeyword.value })
      accountResults.value = res.items.map((a) => ({ id: a.id, name: a.name }))
    } catch {
      accountResults.value = []
    }
  }, 300)
}

const selectAccount = (a: SimpleAccount) => {
  accountKeyword.value = a.name
  showAccountDropdown.value = false
  filters.value.account_id = a.id
  emitChange()
}

const clearAccount = () => {
  accountKeyword.value = ''
  accountResults.value = []
  showAccountDropdown.value = false
  filters.value.account_id = undefined
  emitChange()
}

const onApiKeyFocus = () => {
  showApiKeyDropdown.value = true
  // Trigger search if no results yet
  if (apiKeyResults.value.length === 0) {
    debounceApiKeySearch()
  }
}

const onDocumentClick = (e: MouseEvent) => {
  const target = e.target as Node | null
  if (!target) return

  const clickedInsideUser = userSearchRef.value?.$el.contains(target) ?? false
  const clickedInsideApiKey = apiKeySearchRef.value?.$el.contains(target) ?? false
  const clickedInsideAccount = accountSearchRef.value?.$el.contains(target) ?? false

  if (!clickedInsideUser) showUserDropdown.value = false
  if (!clickedInsideApiKey) showApiKeyDropdown.value = false
  if (!clickedInsideAccount) showAccountDropdown.value = false
}

watch(
  () => props.startDate,
  (value) => {
    filters.value.start_date = value
  },
  { immediate: true }
)

watch(
  () => props.endDate,
  (value) => {
    filters.value.end_date = value
  },
  { immediate: true }
)

watch(
  () => filters.value.user_id,
  (userId) => {
    if (!userId) {
      clearPendingUserSearch()
      userKeyword.value = ''
      userResults.value = []
    }
  }
)

watch(
  () => filters.value.api_key_id,
  (apiKeyId) => {
    if (!apiKeyId) {
      clearPendingApiKeySearch()
      apiKeyKeyword.value = ''
      apiKeyResults.value = []
    }
  },
  { flush: 'sync' }
)

watch(
  () => filters.value.account_id,
  (accountId) => {
    if (!accountId) {
      accountKeyword.value = ''
      accountResults.value = []
    }
  }
)

onMounted(async () => {
  document.addEventListener('click', onDocumentClick)
  try {
    const gs = observerMode
      ? { items: await observerUsageAPI.filterOptions('group') }
      : await adminAPI.groups.list(1, 1000)
    groupOptions.value.push(...gs.items.map((g: any) => ({ value: g.id, label: g.name })))
  } catch {
    // Ignore filter option loading errors (page still usable)
  }
})

onUnmounted(() => {
  clearPendingUserSearch()
  clearPendingApiKeySearch()
  if (accountSearchTimeout) clearTimeout(accountSearchTimeout)
  document.removeEventListener('click', onDocumentClick)
})

// 供外部(如用户排行下钻)在程序化设置 user_id 后回显选中的用户邮箱
const setUserKeyword = (email: string) => {
  clearPendingUserSearch()
  userKeyword.value = email
  userResults.value = []
  showUserDropdown.value = false
}

const getUserSearchRevision = () => userSearchSequence

defineExpose({ getUserSearchRevision, setUserKeyword })
</script>

<style scoped>
.usage-filters { display: grid; gap: 8px; }
.usage-filter-field { position: relative; flex: 0 1 180px; }
.usage-filter-field[data-set] :deep(.select-trigger), .usage-filter-field :deep([data-set] .input) { border-radius: 22px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.usage-filter-actions, .usage-filter-tools { display: flex; align-items: center; gap: 2px; }
.usage-filter-actions .btn-icon { padding: 0; }
.usage-filter-tools { flex-wrap: wrap; gap: 8px; margin-left: auto; }
.usage-filters[data-mode='cleanup'] { gap: 16px; }
.usage-filters[data-mode='cleanup'] .filter-controls { align-items: flex-end; gap: 16px; }
.usage-filters[data-mode='cleanup'] .usage-filter-field { flex: 1 1 220px; }
@media (max-width: 767px) {
  .usage-filter-field { flex: 1 1 calc(50% - 4px); }
  .usage-filter-actions button, .usage-filter-controls > button { min-height: 44px; min-width: 44px; }
  .usage-filter-controls > :deep(.usage-time-filter) { flex: 1 1 100%; }
}
</style>
