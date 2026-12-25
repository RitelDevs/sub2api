<template>
  <section ref="workbench" class="key-workbench" :aria-label="copy.details">
    <div class="kw-layout" :class="{ 'is-single': !focused && !loadingFirst, 'kw-inspected': detailRequested && focused }">
      <div class="kw-directory">
        <div class="kw-bar">
          <label class="kw-search">
            <Icon name="search" size="md" aria-hidden="true" />
            <span class="sr-only">{{ copy.search }}</span>
            <input ref="searchInput" v-model="keyword" type="search" :placeholder="copy.search" autocomplete="off" @keydown.enter="submitSearch" />
          </label>
          <slot name="tools" />
        </div>
        <div v-if="usageError" class="kw-notice" role="status">
          {{ t('usage.statsUnavailable') }}
          <button class="btn btn-secondary btn-sm" type="button" data-test="retry-key-usage" @click="emit('retry-usage')">{{ copy.retry }}</button>
        </div>
        <div v-if="selectedIds.length" class="kw-notice is-selection">
          {{ copy.selected(selectedIds.length) }}
          <button class="btn btn-secondary btn-sm" type="button" data-test="edit-selected-keys" @click="emit('edit-selected')">{{ copy.editSelected }}</button>
        </div>

        <template v-if="rows.length">
          <!-- 虚拟列表替换行时，给足高度，免得 WebKit 夹断滚动位置。 -->
          <DocumentRows as="ul" :items="rows" item-key="id" :estimate-height="rowHeight" item-class="kw-item" class="kw-list" :style="{ minHeight: `${rows.length * rowHeight}px` }">
            <template #default="{ item }">
              <div class="kw-row" :data-current="focused?.id === item.id" :data-off="!item.active || undefined" @click="inspectRow($event, item.id)">
                <label class="kw-select" :title="item.managed ? undefined : copy.select">
                  <input type="checkbox" class="sr-only" :checked="selectedIds.includes(item.id)" :disabled="!!item.managed || item.busy"
                    :aria-label="`${copy.select} ${item.name}`" @change="emit('toggle-selection', item.id)" />
                  <BrandShape :shape="markFor(item.name).shape" :tone="selectedIds.includes(item.id) || focused?.id === item.id ? 'solid' : item.active ? markFor(item.name).tone : 'neutral'" :size="44" class="kw-mark" aria-hidden="true">
                    <Icon v-if="selectedIds.includes(item.id)" name="check" size="sm" :stroke-width="3" /><b v-else>{{ initial(item.name) }}</b>
                  </BrandShape>
                </label>
                <button type="button" class="kw-identity" :aria-pressed="focused?.id === item.id" :data-key-id="item.id"
                  :aria-label="`${copy.details} · ${item.name}`" :aria-controls="`${uid}-detail`" @click="inspect(item.id)">
                  <strong :title="item.name">{{ item.name }}</strong>
                  <code>{{ item.maskedKey }}</code>
                </button>
                <span class="kw-row-group">{{ item.active && !item.dailyExhausted ? item.groupName : item.statusLabel }}</span>
                <span class="kw-row-spend" :title="copy.spend" :aria-busy="item.usagePending || undefined">
                  <span class="sr-only">{{ copy.spend }} </span>
                  <span v-if="item.usagePending" class="kw-spend-placeholder skeleton"><span class="sr-only">{{ t('common.loading') }}</span></span>
                  <template v-else>{{ item.usageLabel ?? '—' }}</template>
                </span>
                <button v-if="!item.managed" type="button" class="kw-row-connect workspace-icon-action" :disabled="!item.active || item.busy"
                  :aria-label="`${copy.connect} · ${item.name}`" :title="item.active ? copy.connect : item.statusLabel" @click="emit('connect', item.id)">
                  <Icon name="link" size="md" aria-hidden="true" />
                </button>
              </div>
            </template>
          </DocumentRows>
          <div v-if="loadError || loadingMore || hasMore" class="kw-list-foot">
            <span v-if="loadError || loadingMore" :role="loadError ? 'alert' : 'status'">{{ loadError ? copy.partialError : copy.loading }}</span>
            <button v-if="loadError || hasMore" type="button" class="btn btn-secondary btn-sm" :aria-disabled="loading || loadingMore || undefined"
              @click="requestPage" @blur="keyboardAppend = null">{{ loadError ? copy.retry : copy.more }}</button>
          </div>
        </template>
        <div v-else-if="loadingFirst" class="segmented" role="status" :aria-label="copy.loading"><i v-for="n in 6" :key="n" class="skeleton kw-row-skeleton" /></div>
        <div v-else class="kw-empty empty-state" :role="loadError ? 'alert' : 'status'" :aria-busy="loading">
          <BrandShape :shape="loadError ? 'burst' : 'cookie9'" :tone="loadError ? 'rose' : 'orange'" :size="96" aria-hidden="true"><Icon :name="loadError ? 'exclamationCircle' : filtered ? 'search' : 'key'" size="xl" /></BrandShape>
          <AppHeading as="h3" variant="empty">{{ loading ? copy.loading : loadError ? copy.error : filtered ? copy.noMatch : copy.empty }}</AppHeading>
          <template v-if="!loading">
            <button v-if="loadError" class="btn btn-secondary" type="button" @click="emit('retry')">{{ copy.retry }}</button>
            <button v-else-if="filtered" class="btn btn-secondary" type="button" @click="clearFilters">{{ copy.clear }}</button>
            <button v-else class="btn btn-primary" type="button" @click="emit('create')">{{ copy.create }}</button>
          </template>
        </div>
      </div>

      <section v-if="focused" :id="`${uid}-detail`" class="kw-detail card card-body" :aria-label="copy.details">
        <button v-if="detailRequested" type="button" class="kw-return btn btn-secondary btn-sm" @click="returnToDirectory"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ copy.backToList }}</button>
        <header>
          <div class="min-w-0">
            <h2 ref="detailTitle" class="kw-credential-name" tabindex="-1">{{ focused.name }}</h2>
            <p class="kw-signature"><code>{{ focused.maskedKey }}</code></p>
          </div>
          <button v-if="!focused.managed" type="button" class="btn btn-tonal" :disabled="focused.busy" data-testid="copy-key" @click="emit('copy', focused.id)">{{ focused.copied ? copy.copied : copy.copy }}</button>
        </header>
        <KeyQuotaGauge :key="focused.id" :used="focused.quotaUsed" :limit="focused.quotaLimit" />
        <slot v-if="focused.dailyLimit > 0" name="daily" :row="focused" />
        <dl class="kw-metadata segmented">
          <div><dt>{{ copy.group }}</dt><dd>{{ focused.groupName }}</dd></div>
          <div><dt>{{ copy.status }}</dt><dd :data-off="!focused.active || focused.dailyExhausted || undefined">{{ focused.statusLabel }}</dd></div>
          <div v-if="focused.usageLabel !== undefined">
            <dt>{{ copy.spend }}</dt>
            <dd class="kw-amount" :aria-busy="focused.usagePending || undefined">
              <span v-if="focused.usagePending" class="kw-spend-placeholder skeleton"><span class="sr-only">{{ t('common.loading') }}</span></span>
              <template v-else>{{ focused.usageLabel }}</template>
            </dd>
          </div>
          <div v-if="focused.expiryLabel !== undefined"><dt>{{ copy.expires }}</dt><dd>{{ focused.expiryLabel }}</dd></div>
        </dl>
        <div class="kw-detail-actions">
          <button v-if="focused.managed === 'pelican'" type="button" class="btn btn-danger" :disabled="focused.busy" @click="emit('delete-pelican', focused.id)">
            <Icon name="trash" size="sm" aria-hidden="true" />{{ t('common.delete') }}
          </button>
          <router-link v-else-if="focused.managed" class="btn btn-primary" to="/settings/app-grants">{{ t('apps.grants') }}</router-link>
          <template v-else>
            <button type="button" class="btn btn-primary" :disabled="!focused.active || focused.busy" @click="emit('connect', focused.id)">{{ copy.connect }}</button>
            <button type="button" class="btn btn-secondary" :disabled="focused.busy" @click="emit('edit', focused.id)">{{ copy.edit }}</button>
            <button v-if="focused.switchable" type="button" class="btn btn-secondary" :disabled="focused.busy" data-testid="toggle-key-status" @click="emit('toggle-status', focused.id)">{{ focused.active ? copy.disable : copy.enable }}</button>
          </template>
        </div>
        <div v-if="focused.managed !== 'pelican'" class="kw-more">
          <button type="button" class="btn btn-ghost btn-sm" data-testid="key-requests" @click="emit('usage', focused.id)">{{ copy.usage }}</button>
          <button v-if="!focused.managed" type="button" class="btn btn-ghost btn-sm kw-remove" :disabled="focused.busy" data-testid="delete-key" @click="emit('remove', focused.id)">{{ copy.remove }}</button>
        </div>
      </section>
      <div v-else-if="loadingFirst" class="kw-detail kw-detail-skeleton skeleton" aria-hidden="true" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'
import Icon from '@/components/icons/Icon.vue'
import KeyQuotaGauge from './KeyQuotaGauge.vue'
import { keyWorkbenchText, type KeyWorkbenchRow } from './keyWorkbenchTypes'

const props = defineProps<{
  rows: KeyWorkbenchRow[]
  /** 从链接打开、但还没出现在列表里的密钥。 */
  linked?: KeyWorkbenchRow | null
  activeId: number | null
  search: string
  selectedIds: number[]
  loading?: boolean
  loadError?: boolean
  usageError?: boolean
  hasFilters?: boolean
  hasMore?: boolean
  loadingMore?: boolean
}>()
const emit = defineEmits<{
  'update:search': [value: string]
  'update:activeId': [id: number | null]
  'submit-search': []
  'toggle-selection': [id: number]
  'edit-selected': []
  connect: [id: number]
  copy: [id: number]
  edit: [id: number]
  'toggle-status': [id: number]
  usage: [id: number]
  remove: [id: number]
  'delete-pelican': [id: number]
  'clear-filters': []
  retry: []
  'retry-usage': []
  'load-more': []
  create: []
}>()

const { locale, t } = useI18n()
const copy = computed(() => keyWorkbenchText(locale.value))
const uid = useId()
const workbench = ref<HTMLElement | null>(null)
const detailTitle = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const detailRequested = ref(false)
const rowHeight = 76
let directoryScroll = 0
const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '?'
const loadingFirst = computed(() => props.loading && !props.rows.length)
const focused = computed(() => props.rows.find(row => row.id === props.activeId)
  ?? (props.linked?.id === props.activeId ? props.linked : undefined) ?? props.rows[0])
const filtered = computed(() => props.hasFilters || Boolean(props.search.trim()))
const keyword = computed({ get: () => props.search, set: value => emit('update:search', value) })

function submitSearch(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  emit('submit-search')
}

// 链接指定的密钥直接打开详情；手机上详情和列表是两屏。
watch(() => props.linked, linked => { if (linked && linked.id === props.activeId) detailRequested.value = true }, { immediate: true })
watch(() => props.rows, rows => {
  if (props.activeId === null || rows.some(row => row.id === props.activeId) || props.linked?.id === props.activeId) return
  emit('update:activeId', null)
  detailRequested.value = false
})

let keyboardAppend: { button: HTMLButtonElement; count: number } | null = null
function requestPage(event: MouseEvent) {
  if (props.loading || props.loadingMore) return
  const button = event.currentTarget as HTMLButtonElement
  keyboardAppend = event.detail === 0 && document.activeElement === button ? { button, count: props.rows.length } : null
  if (props.loadError) emit('retry')
  else emit('load-more')
}

watch(() => props.loadingMore, async loading => {
  if (loading || !keyboardAppend) return
  const { button, count } = keyboardAppend
  keyboardAppend = null
  const firstNew = props.rows[count]
  if (!firstNew || document.activeElement !== button) return
  await nextTick()
  // Completing the last page removes the button and leaves focus on the body.
  const stillCurrent = () => props.rows[count]?.id === firstNew.id &&
    (document.activeElement === button || (!button.isConnected && document.activeElement === document.body))
  if (!stillCurrent()) return
  const findRow = () => workbench.value?.querySelector<HTMLButtonElement>(`.kw-identity[data-key-id="${firstNew.id}"]`)
  const list = workbench.value?.querySelector('.kw-list')
  if (!findRow() && list) {
    // Crossing the virtualization threshold can replace the entire visible window.
    const top = window.scrollY + list.getBoundingClientRect().top + count * rowHeight - window.innerHeight / 2
    window.scrollTo({ top, behavior: 'instant' })
    await new Promise(requestAnimationFrame)
  }
  if (stillCurrent()) findRow()?.focus()
})

async function clearFilters() {
  emit('clear-filters')
  await nextTick()
  searchInput.value?.focus()
}

const singlePane = () => (workbench.value?.clientWidth ?? 0) < 760

async function returnToDirectory() {
  detailRequested.value = false
  const id = focused.value?.id
  const findRow = () => workbench.value?.querySelector<HTMLButtonElement>(`.kw-identity[data-key-id="${id}"]`)
  await nextTick()
  // 手机上列表刚重新出现，先回到离开时的位置，那一行才会渲染出来。
  if (singlePane() || !findRow()) {
    window.scrollTo({ top: directoryScroll, behavior: 'instant' })
    await new Promise(requestAnimationFrame)
    if (detailRequested.value || id !== focused.value?.id) return
  }
  const target = findRow() ?? searchInput.value
  target?.focus({ preventScroll: true })
  target?.scrollIntoView?.({ block: 'nearest' })
}

function inspectRow(event: MouseEvent, id: number) {
  if (!(event.target instanceof Element) || event.target.closest('button, input, label')) return
  if (window.getSelection()?.type !== 'Range') void inspect(id)
}

async function inspect(id: number) {
  directoryScroll = window.scrollY
  detailRequested.value = true
  emit('update:activeId', id)
  await nextTick()
  detailTitle.value?.focus({ preventScroll: true })
  if (singlePane()) detailTitle.value?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
}
</script>

<style scoped>
.key-workbench { container: workbench / inline-size; min-width: 0; }
.kw-layout { display: grid; align-items: start; grid-template-columns: minmax(0, 1.42fr) minmax(330px, 1fr); gap: var(--ritel-gap); }
.kw-layout.is-single { grid-template-columns: minmax(0, 1fr); }
.kw-directory { display: grid; min-width: 0; gap: var(--ritel-gap); container: keylist / inline-size; }
.kw-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.kw-search { display: flex; flex: 1 1 220px; min-width: 0; height: 56px; align-items: center; gap: 14px; padding: 0 22px; border-radius: 28px; background: var(--ritel-surface-2); color: var(--ritel-muted); cursor: text; transition: background-color var(--ritel-duration-fx); }
.kw-search:focus-within { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.kw-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ritel-fg); font-size: 1rem; }
.kw-search input::placeholder { color: var(--ritel-muted); opacity: 1; }
.kw-notice { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 56px; padding: 8px 8px 8px 22px; border-radius: 28px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.kw-notice.is-selection { background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); font-weight: 600; }
.kw-list :deep(.kw-item) { padding-bottom: 4px; }
.kw-row { display: grid; grid-template-columns: 44px minmax(0, 1.5fr) minmax(0, 1fr) minmax(64px, auto) 40px; align-items: center; gap: 16px; min-height: 72px; padding: 8px 12px 8px 20px; border-radius: 10px; background: var(--ritel-surface-2); cursor: pointer; transition: border-radius var(--ritel-move-def), background-color var(--ritel-duration-fx); }
.kw-list :deep(.kw-item:first-child) .kw-row { border-top-left-radius: 26px; border-top-right-radius: 26px; }
.kw-list :deep(.kw-item:last-child) .kw-row { border-bottom-left-radius: 26px; border-bottom-right-radius: 26px; }
.kw-list :deep(.kw-item) .kw-row[data-current='true'] { border-radius: 36px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.kw-select { position: relative; display: grid; width: 44px; height: 44px; cursor: pointer; }
.kw-mark { display: grid; place-items: center; transition: transform var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
.kw-select:hover .kw-mark { transform: rotate(-12deg) scale(1.08); }
.kw-select:focus-within { border-radius: 14px; outline: 3px solid var(--ritel-focus); outline-offset: 2px; }
.kw-identity { display: grid; min-width: 0; min-height: 44px; align-content: center; gap: 1px; text-align: left; }
.kw-identity strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.kw-identity code, .kw-signature code { overflow-wrap: anywhere; color: var(--ritel-muted); font-family: var(--ritel-mono); font-size: .875rem; }
.kw-row[data-current='true'] code { color: inherit; opacity: .8; }
.kw-row-group { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kw-row[data-off] .kw-row-group { color: var(--ritel-muted); }
.kw-row-spend { font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.kw-spend-placeholder { display: inline-block; width: 6ch; height: .8em; }
.kw-row-connect { color: var(--ritel-primary); }
.kw-row-connect:disabled { opacity: .3; cursor: not-allowed; }
.kw-row-skeleton { display: block; height: 72px; }
.kw-list-foot { display: flex; align-items: center; justify-content: center; gap: 12px; color: var(--ritel-muted); }
.kw-empty { gap: 18px; padding-block: 72px; }
.kw-empty .brand-shape { display: grid; place-items: center; }
.kw-detail { position: sticky; top: 18px; display: grid; min-width: 0; gap: 22px; }
.kw-detail header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.kw-credential-name { font-family: var(--ritel-heading); font-size: 2rem; font-weight: 800; line-height: 1.25; outline: none; overflow-wrap: anywhere; }
.kw-metadata > div { display: flex; min-height: 50px; align-items: center; justify-content: space-between; gap: 16px; padding: 8px 20px; }
.kw-metadata dt { flex: none; color: var(--ritel-muted); }
.kw-metadata dd { min-width: 0; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; overflow-wrap: anywhere; }
.kw-metadata dd[data-off] { color: var(--ritel-orange-deep); }
.kw-detail-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.kw-detail-actions .btn { flex: 1 1 auto; }
.kw-detail-actions .btn-primary { flex-grow: 1.6; }
.kw-more { display: flex; justify-content: space-between; margin: -10px -6px -8px; }
.kw-remove { color: var(--ritel-danger); }
.kw-detail-skeleton { min-height: 560px; border-radius: var(--ritel-radius-card); }
@container workbench (min-width: 760px) { .kw-return { position: absolute; clip-path: inset(50%); } .kw-return:focus-visible { position: static; justify-self: start; clip-path: none; } }
@container workbench (max-width: 759px) {
  .kw-layout { grid-template-columns: minmax(0, 1fr); }
  .kw-layout:not(.kw-inspected) .kw-detail, .kw-inspected .kw-directory { display: none; }
  .kw-detail { position: static; }
  .kw-return { justify-self: start; min-height: 44px; }
}
@container keylist (max-width: 560px) {
  .kw-row { grid-template-columns: 44px minmax(0, 1fr) auto; gap: 0 14px; padding: 8px 18px 8px 14px; }
  .kw-select, .kw-identity { grid-row: 1 / 3; }
  .kw-row-spend { grid-area: 1 / 3; align-self: end; }
  .kw-row-group { grid-area: 2 / 3; max-width: 9em; align-self: start; color: var(--ritel-muted); font-size: .875rem; text-align: right; }
  .kw-row-connect { display: none; }
}
</style>
