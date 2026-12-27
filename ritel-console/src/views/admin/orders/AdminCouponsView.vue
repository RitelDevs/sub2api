<template>
  <AppLayout :title="t('coupon.adminTitle')">
    <template #actions>
      <button class="btn btn-primary" :disabled="busy" @click="editTemplate(blank())"><Icon name="plus" size="sm" />{{ t('coupon.create') }}</button>
    </template>
    <div class="open-page [overflow-wrap:anywhere]">
      <BaseDialog :show="!!form" :title="t(form?.id ? 'coupon.edit' : 'coupon.create')" width="wide" :show-close-button="!busy" :close-on-escape="!busy" @close="!busy && (form = null)">
        <form v-if="form" id="coupon-template-form" class="space-y-4" @submit.prevent="save">
          <p class="text-sm text-ink-muted">{{ t('coupon.templateHint') }}</p>
          <fieldset :disabled="busy" class="grid gap-4 md:grid-cols-3">
            <label>{{ t('coupon.name') }}<input v-model.trim="form.name" class="input" maxlength="100" required /></label>
            <label>{{ t('coupon.kind') }}<select v-model="form.kind" class="input"><option v-for="kind in ['fixed', 'percent', 'bonus']" :key="kind" :value="kind">{{ t('coupon.' + kind) }}</option></select></label>
            <label>{{ t('coupon.currency') }}<select v-model="form.currency" class="input"><option v-for="currency in currencies" :key="currency">{{ currency }}</option></select></label>
            <label>{{ t('coupon.minAmount') }}<input v-model.number="form.min_amount" class="input" type="number" min="0" max="1000000000" step="0.01" required /></label>
            <label>{{ t('coupon.value') }}<input v-model.number="form.value" class="input" type="number" min="0.01" :max="form.kind === 'percent' ? 99.99 : form.kind === 'bonus' ? 1000 : 1000000000" step="0.01" required /></label>
            <label v-if="form.kind !== 'bonus'">{{ t('coupon.maxDiscount') }}<input v-model.number="form.max_discount" class="input" type="number" min="0" max="1000000000" step="0.01" required /></label>
            <label>{{ t('coupon.validDays') }}<input v-model.number="form.valid_days" class="input" type="number" min="1" max="3650" required /></label>
            <label>{{ t('coupon.maxIssues') }}<input v-model.number="form.max_issues" class="input" type="number" min="0" max="10000000" required /></label>
            <label>{{ t('coupon.perUserLimit') }}<input v-model.number="form.per_user_limit" class="input" type="number" min="0" max="10000" required /></label>
            <label class="flex items-center gap-2"><Toggle v-model="form.stackable" :aria-label="t('coupon.stackable')" />{{ t('coupon.stackable') }}</label>
            <label class="flex items-center gap-2"><Toggle v-model="form.enabled" :aria-label="t('coupon.enabled')" />{{ t('coupon.enabled') }}</label>
          </fieldset>
          <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
        </form>
        <template #footer>
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="form = null">{{ t('common.cancel') }}</button>
          <button type="submit" form="coupon-template-form" class="btn btn-primary" :disabled="busy">{{ t('common.save') }}</button>
        </template>
      </BaseDialog>
      <div class="flex flex-wrap items-center gap-2">
        <SegmentedControl v-model="view" test-id-prefix="coupon-view" :label="t('coupon.adminTitle')" :options="views" />
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.qqRewardCoupons" :user-id="auth.user?.id" />
      </div>
      <p v-if="notice" role="status" class="card card-tone-leaf px-6 py-4">{{ notice }}</p>
      <section v-if="view === 'templates'" class="open-page">
        <div v-if="templateError" role="alert" class="flex items-center justify-between gap-2 p-4">{{ templateError }}<button class="btn btn-secondary" @click="loadTemplates">{{ t('common.retry') }}</button></div>
        <LoadingSpinner v-else-if="templatesLoading" />
        <EmptyState v-else-if="!templates.length" :title="t('empty.noData')" />
        <div v-else class="grid gap-[var(--ritel-gap)] md:grid-cols-2 xl:grid-cols-3">
          <article v-for="c in templates" :key="c.id" class="card flex min-w-0 flex-col gap-2 p-6">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <AppHeading as="h3" variant="subsection">{{ c.name }}</AppHeading>
              <StatusBadge :status="c.enabled ? 'active' : 'disabled'" :tone="c.enabled ? 'success' : 'neutral'" :label="t(c.enabled ? 'common.enabled' : 'common.disabled')" />
            </div>
            <p>{{ rule(c) }}</p>
            <p class="text-sm text-ink-muted">#{{ c.id }} · {{ t('coupon.issued') }} {{ c.issued_count }} / {{ c.max_issues || '∞' }}</p>
            <div class="-mx-2 mt-auto flex flex-wrap items-center gap-1 pt-2">
              <button class="btn btn-tonal btn-sm" :disabled="busy || !c.enabled" data-testid="coupon-issue" @click="prepareIssue(c.id)">{{ t('coupon.issue') }}</button>
              <button class="btn btn-ghost btn-sm" :disabled="busy" :aria-label="`${t('common.edit')} · ${c.name}`" @click="editTemplate(c)">{{ t('common.edit') }}</button>
              <button class="btn btn-ghost btn-sm" @click="showRecords(c.id)">{{ t('coupon.records') }}</button>
            </div>
          </article>
        </div>
        <details class="px-5 text-ink-muted"><summary class="py-2.5 font-semibold">{{ t('coupon.rulesTitle') }}</summary>{{ t('coupon.rules') }}</details>
      </section>
      <TablePageLayout v-else-if="view === 'records'">
        <template #filters>
          <FilterBar :resettable="false" @submit="searchRecords">
            <input v-model="search" class="input filter-bar-search" :aria-label="t('coupon.search')" :placeholder="t('coupon.search')" />
            <select v-model="filterTemplate" class="input" @change="searchRecords" :aria-label="t('coupon.templates')"><option :value="0">{{ t('coupon.templates') }}</option><option v-for="c in templates" :key="c.id" :value="c.id">{{ c.name }}</option></select>
            <select v-model="status" class="input" @change="searchRecords" :aria-label="t('coupon.status')"><option value="">{{ t('coupon.all') }}</option><option v-for="s in statuses" :key="s" :value="s">{{ t('coupon.' + s) }}</option></select>
          </FilterBar>
          <div v-if="recordError" role="alert" class="mt-3 flex items-center justify-between gap-2 text-[var(--ritel-danger)]">{{ recordError }}<button class="btn btn-secondary" @click="loadRecords">{{ t('common.retry') }}</button></div>
        </template>
        <template #table>
          <DataTable v-if="!recordError" :data="items" :columns="columns" :loading="recordsLoading" column-order-key="table-columns:admin-coupons:v1" :primary-columns="['name', 'user', 'status', 'source', 'expires', 'actions']">
              <template #cell-name="{ row }"><strong>{{ row.snapshot.name }}</strong><span class="cell-note">#{{ row.id }}</span></template>
              <template #cell-user="{ row }"><span class="block truncate" :title="row.user_email">{{ row.user_email || '#' + row.user_id }}</span></template>
              <template #cell-status="{ row }"><StatusBadge :status="row.status" :tone="row.status === 'available' ? 'success' : row.status === 'reserved' ? 'warning' : 'neutral'" :label="t('coupon.' + row.status)" /></template>
              <template #cell-source="{ row }">{{ te('coupon.sources.' + row.source) ? t('coupon.sources.' + row.source) : row.source }}</template>
              <template #cell-order="{ row }">{{ row.order_id ? '#' + row.order_id : '—' }}<p v-if="row.order_status" class="text-sm text-ink-muted">{{ t('payment.status.' + row.order_status.toLowerCase(), row.order_status) }}</p></template>
              <template #cell-benefit="{ row }">{{ row.snapshot.currency }} {{ row.discount_amount.toFixed(2) }}<p v-if="row.bonus_amount">+ USD {{ row.bonus_amount.toFixed(2) }}</p></template>
              <template #cell-expires="{ row }">{{ date(row.expires_at) }}</template>
              <template #cell-usedAt="{ row }">{{ row.used_at ? date(row.used_at) : '—' }}</template>
              <template #cell-actions="{ row }"><button v-if="row.status === 'available'" class="btn btn-danger btn-sm" :disabled="busy" @click="revoke(row.id)">{{ t('coupon.revoke') }}</button></template>
              <template #empty><EmptyState :title="t('coupon.noCoupons')" /></template>
            </DataTable>
        </template>
        <template v-if="total > 20" #pagination><Pagination :page="page" :page-size="20" :total="total" @update:page="page = $event; loadRecords()" /></template>
      </TablePageLayout>
      <CouponUsageHistory v-else admin />
      <BaseDialog :show="issuing" :title="t('coupon.issue')" width="wide" :show-close-button="!busy" :close-on-escape="!busy" @close="!busy && (issuing = false)">
        <form id="coupon-issue-form" class="space-y-4" @submit.prevent="issue">
          <p class="text-sm text-ink-muted">{{ t('coupon.issueHint') }}</p>
          <fieldset class="grid gap-4 sm:grid-cols-[2fr_1fr]" :disabled="busy">
            <label>{{ t('coupon.template') }}<select v-model.number="issueTemplate" class="input" required><option :value="0" disabled>{{ t('coupon.template') }}</option><option v-for="c in templates.filter(c => c.enabled)" :key="c.id" :value="c.id">#{{ c.id }} {{ c.name }}</option></select></label>
            <label>{{ t('coupon.quantity') }}<input v-model.number="quantity" class="input" type="number" min="1" max="100" required /></label>
            <div ref="userSearchRef" class="min-w-0 sm:col-span-2">
              <label for="coupon-user-search">{{ t('coupon.users') }}</label>
              <div>
                <input
                  id="coupon-user-search"
                  v-model="userKeyword"
                  type="text"
                  class="input"
                  autocomplete="off"
                  :placeholder="t('coupon.userSearchPlaceholder')"
                  :disabled="selectedUsers.length >= 100"
                  aria-describedby="coupon-user-search-hint"
                  @input="searchUsers"
                  @focus="showUserDropdown = true"
                  @keydown.enter.prevent
                  @keydown.esc.prevent="showUserDropdown = false"
                />
                <div v-if="showUserDropdown && userKeyword.trim()" class="mt-1 max-h-60 overflow-auto rounded-[26px] bg-surface-2 p-2">
                  <p v-if="userSearchLoading" role="status" class="px-4 py-2 text-sm text-ink-muted">{{ t('common.loading') }}</p>
                  <p v-else-if="userSearchFailed" role="alert" class="px-4 py-2 text-sm text-[var(--ritel-danger)]">{{ t('coupon.userSearchFailed') }}</p>
                  <template v-else>
                    <button v-for="user in availableUsers" :key="user.id" type="button" class="min-h-11 w-full rounded-[18px] px-4 py-2 text-left hover:bg-surface-3" @click="selectUser(user)">
                      <span class="break-all">{{ user.email }}</span><span class="ml-2 text-sm text-ink-muted">#{{ user.id }}</span>
                    </button>
                    <p v-if="!availableUsers.length" class="px-4 py-2 text-sm text-ink-muted">{{ t('coupon.noMatchingUsers') }}</p>
                  </template>
                </div>
              </div>
              <p id="coupon-user-search-hint" class="mt-1 text-sm text-ink-muted">{{ t('coupon.userSearchHint') }}</p>
              <div v-if="selectedUsers.length" class="mt-2 flex flex-wrap gap-2">
                <span v-for="user in selectedUsers" :key="user.id" class="inline-flex max-w-full items-center gap-1 rounded-full bg-surface-2 pl-4 text-sm">
                  <span class="truncate" :title="user.email">{{ user.email }} · #{{ user.id }}</span>
                  <button type="button" class="grid h-11 w-11 shrink-0 place-items-center" :aria-label="t('coupon.removeUser', { email: user.email })" @click="selectedUsers = selectedUsers.filter(u => u.id !== user.id)"><Icon name="x" size="xs" /></button>
                </span>
              </div>
            </div>
          </fieldset>
          <p v-if="error && !form" role="alert" class="input-error-text">{{ error }}</p>
        </form>
        <template #footer>
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="issuing = false">{{ t('common.cancel') }}</button>
          <button type="submit" form="coupon-issue-form" class="btn btn-primary" data-testid="coupon-issue-submit" :disabled="busy || !canIssue || !selectedUsers.length || !!userKeyword.trim()">{{ t('coupon.issue') }}</button>
        </template>
      </BaseDialog>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import Toggle from '@/components/common/Toggle.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
const auth = useAuthStore()
import CouponUsageHistory from '@/components/payment/CouponUsageHistory.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import Pagination from '@/components/common/Pagination.vue'
import { useListSearch } from '@/composables/useListSearch'
import { adminCouponAPI, type CouponTemplate, type UserCoupon } from '@/api/coupons'
import { searchUsers as searchUsageUsers, type SimpleUser } from '@/api/admin/usage'
const { t, te } = useI18n()
const columns = computed(() => ['name', 'user', 'status', 'source', 'order', 'benefit', 'expires', 'usedAt', 'actions'].map(key => ({
  key, label: t(key === 'actions' ? 'common.actions' : `coupon.${key}`),
})))
type View = 'templates' | 'records' | 'usage'
const view = ref<View>('templates')
const views = computed(() => (['templates', 'records', 'usage'] as const).map(value => ({ value, label: t(`coupon.${value}`) })))
const issuing = ref(false)
const recordError = ref(''), templateError = ref('')
const recordsLoading = ref(false), templatesLoading = ref(false)
const canIssue = computed(() => templates.value.some(item => item.id === issueTemplate.value && item.enabled))
function editTemplate(template: CouponTemplate) {
  error.value = notice.value = ''
  form.value = { ...template }
}
function prepareIssue(id: number) {
  error.value = notice.value = ''
  issueTemplate.value = id
  issuing.value = true
}
function showRecords(id: number) {
  filterTemplate.value = id
  view.value = 'records'
  searchRecords()
}
const templates = ref<CouponTemplate[]>([]), items = ref<UserCoupon[]>([]), form = ref<CouponTemplate | null>(null)
const issueTemplate = ref(0), quantity = ref(1), filterTemplate = ref(0), status = ref(''), page = ref(1), total = ref(0)
const { search, appliedSearch, applySearch: searchRecords } = useListSearch(() => {
  page.value = 1
  void loadRecords()
})
const busy = ref(false), error = ref(''), notice = ref('')
const userSearchRef = ref<HTMLElement | null>(null), userKeyword = ref(''), selectedUsers = ref<SimpleUser[]>([]), userResults = ref<SimpleUser[]>([])
const showUserDropdown = ref(false), userSearchLoading = ref(false), userSearchFailed = ref(false)
const availableUsers = computed(() => userResults.value.filter(user => !user.deleted && !selectedUsers.value.some(selected => selected.id === user.id)))
let userSearchTimer: ReturnType<typeof setTimeout> | undefined, userSearchVersion = 0
const currencies = ['CNY', 'USD', 'EUR', 'HKD', 'JPY', 'GBP', 'SGD', 'AUD', 'CAD'], statuses = ['available', 'reserved', 'used', 'expired', 'revoked']
let lastBatch = '', requestID = '', recordsVersion = 0
function blank(): CouponTemplate { return { id: 0, name: '', kind: 'fixed', currency: 'CNY', min_amount: 100, value: 10, max_discount: 0, valid_days: 7, stackable: false, enabled: true, max_issues: 1000, per_user_limit: 1, issued_count: 0 } }
function date(v: string) { return formatTimestamp(v) }
function rule(c: CouponTemplate) { return t('coupon.' + ({ fixed: 'ruleFixed', percent: 'rulePercent', bonus: 'ruleBonus' }[c.kind]), { currency: c.currency, min: c.min_amount, value: c.value }) }
function cancelUserSearch() {
  clearTimeout(userSearchTimer)
  userSearchTimer = undefined
  userSearchVersion++
  userSearchLoading.value = false
}
function resetUserSearch() {
  cancelUserSearch()
  userKeyword.value = ''
  userResults.value = []
  showUserDropdown.value = false
  userSearchFailed.value = false
}
function searchUsers() {
  cancelUserSearch()
  userResults.value = []
  userSearchFailed.value = false
  const keyword = userKeyword.value.trim()
  showUserDropdown.value = !!keyword
  if (!keyword) return
  const version = userSearchVersion
  userSearchLoading.value = true
  userSearchTimer = setTimeout(async () => {
    userSearchTimer = undefined
    try {
      const users = await searchUsageUsers(keyword)
      if (version === userSearchVersion) userResults.value = users
    } catch {
      if (version === userSearchVersion) userSearchFailed.value = true
    } finally {
      if (version === userSearchVersion) userSearchLoading.value = false
    }
  }, 300)
}
function selectUser(user: SimpleUser) {
  if (busy.value || user.deleted || selectedUsers.value.length >= 100 || selectedUsers.value.some(selected => selected.id === user.id)) return
  selectedUsers.value.push(user)
  resetUserSearch()
}
onClickOutside(userSearchRef, () => { showUserDropdown.value = false })
onBeforeUnmount(cancelUserSearch)
async function loadTemplates() {
  templatesLoading.value = true
  templateError.value = ''
  try {
    templates.value = (await adminCouponAPI.templates()).data
    if (!canIssue.value) issueTemplate.value = 0
  } catch (e) { templateError.value = (e as Error).message || t('common.error') }
  finally { templatesLoading.value = false }
}
async function loadRecords() {
  const version = ++recordsVersion
  recordsLoading.value = true
  recordError.value = ''
  try {
    const { data } = await adminCouponAPI.list({ page: page.value, page_size: 20, search: appliedSearch.value, status: status.value, template_id: filterTemplate.value || undefined })
    if (version !== recordsVersion) return
    items.value = data.items
    total.value = data.total
  } catch (e) {
    if (version === recordsVersion) recordError.value = (e as Error).message || t('common.error')
  } finally {
    if (version === recordsVersion) recordsLoading.value = false
  }
}
async function save() { if (!form.value || busy.value) return; busy.value = true; error.value = ''; try { await adminCouponAPI.save(form.value); form.value = null; notice.value = t('coupon.saved'); await loadTemplates() } catch (e) { error.value = (e as Error).message } finally { busy.value = false } }
async function issue() {
  if (busy.value || !canIssue.value) return
  notice.value = ''
  const ids = [...new Set(selectedUsers.value.map(user => user.id))]
  if (userKeyword.value.trim() || !ids.length || ids.length > 100 || ids.some(id => !Number.isSafeInteger(id) || id < 1) || !Number.isInteger(quantity.value) || quantity.value < 1 || quantity.value > 100 || ids.length * quantity.value > 1000) { error.value = t('coupon.invalidUsers'); return }
  const batch = JSON.stringify([issueTemplate.value, ids, quantity.value]); if (batch !== lastBatch) { requestID = crypto.randomUUID(); lastBatch = batch }
  busy.value = true; error.value = ''
  try { const { data } = await adminCouponAPI.issue({ template_id: issueTemplate.value, user_ids: ids, quantity: quantity.value, request_id: requestID }); notice.value = t('coupon.issueSuccess', { count: data.count }); issuing.value = false; selectedUsers.value = []; resetUserSearch(); lastBatch = ''; await loadTemplates(); await loadRecords() } catch (e) { error.value = (e as Error).message } finally { busy.value = false }
}
async function revoke(id: number) { if (busy.value || !window.confirm(t('coupon.revokeConfirm'))) return; busy.value = true; try { await adminCouponAPI.revoke(id); await loadRecords() } catch (e) { recordError.value = (e as Error).message } finally { busy.value = false } }
onMounted(() => Promise.all([loadTemplates(), loadRecords()]))
</script>
