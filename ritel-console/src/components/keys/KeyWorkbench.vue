<template>
  <section ref="workbench" class="key-workbench" :aria-label="copy.backToList">
    <div class="kw-layout" :class="{ 'is-single': !focused && !loadingFirst, 'kw-inspected': detailRequested && focused }">
      <div class="kw-directory">
        <template v-if="displayRows.length">
          <div class="kw-columns" aria-hidden="true">
            <span>{{ copy.name }}</span><span>{{ copy.group }}</span><span>{{ copy.spend }}</span>
          </div>
          <!-- 虚拟列表替换行时，给足高度，免得 WebKit 夹断滚动位置。 -->
          <DocumentRows as="ul" :items="displayRows" item-key="id" :estimate-height="rowHeight" item-class="kw-item" class="kw-list" :style="{ minHeight: `${displayRows.length * rowHeight}px` }">
            <template #default="{ item }">
              <div class="kw-row" :data-current="focused?.id === item.id" @click="inspectRow($event, item.id)">
                <label class="kw-select" :title="item.managed || !rows.length ? undefined : copy.select">
                  <input type="checkbox" class="sr-only" :checked="selectedIds.includes(item.id)" :disabled="!rows.length || !!item.managed || item.busy"
                    :aria-label="`${copy.select} ${item.name}`" @change="emit('toggle-selection', item.id)" />
                  <BrandShape :shape="markFor(item.name).shape" :tone="selectedIds.includes(item.id) || focused?.id === item.id ? 'solid' : item.active ? markFor(item.name).tone : 'neutral'" :size="44" class="kw-mark" aria-hidden="true">
                    <Icon v-if="selectedIds.includes(item.id)" name="check" size="sm" :stroke-width="3" /><b v-else>{{ initial(item.name) }}</b>
                  </BrandShape>
                </label>
                <button type="button" class="kw-identity" :aria-pressed="focused?.id === item.id" :data-key-id="item.id"
                  :aria-label="`${copy.details} · ${item.name}`" :aria-describedby="`${uid}-signature-${item.id}`" :aria-controls="`${uid}-detail`" @click.stop="inspect(item.id)">
                  <strong :title="item.name">{{ item.name }}</strong>
                  <code :id="`${uid}-signature-${item.id}`">{{ item.maskedKey }}</code>
                </button>
                <span v-if="item.active && !item.dailyExhausted" class="kw-row-group" :title="item.groupName">{{ item.groupName }}</span>
                <span v-else class="kw-row-group" data-warning :title="item.statusLabel">{{ item.statusLabel }}</span>
                <span class="kw-row-spend" :title="copy.spend" :aria-busy="item.usagePending || undefined">
                  <span class="sr-only">{{ copy.spend }} </span>
                  <span v-if="item.usagePending" class="kw-spend-placeholder skeleton"><span class="sr-only">{{ t('common.loading') }}</span></span>
                  <KeyUsageAmount v-else data-testid="key-row-analysis" :record="item" :period="copy.spend"
                    :amount="item.usageLabel" :interactive="item.canAnalyze" @analyze="emit('analysis', $event)" />
                </span>
                <div v-if="!item.managed" class="kw-shortcuts" @click.stop>
                  <button type="button" class="btn btn-ghost btn-sm btn-icon kw-row-connect" :disabled="!item.active || item.busy" aria-haspopup="dialog"
                    :aria-label="`${connectLabel} · ${item.name}`" :title="item.active ? connectLabel : item.statusLabel" @click="emit('connect', item.id)">
                    <Icon name="link" size="md" aria-hidden="true" />
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm btn-icon kw-row-copy" :disabled="item.busy"
                    :aria-label="`${item.copied ? copy.copied : t('keys.copyKey')} · ${item.name}`" :title="item.copied ? copy.copied : t('keys.copyKey')" @click="emit('copy', item.id)">
                    <Icon :name="item.copied ? 'check' : 'copy'" size="md" aria-hidden="true" />
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm btn-icon kw-row-edit" :disabled="item.busy" aria-haspopup="dialog" :aria-label="`${copy.edit} · ${item.name}`" :title="copy.edit" @click="emit('edit', item.id)">
                    <Icon name="edit" size="md" aria-hidden="true" />
                  </button>
                </div>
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
        <EmptyState v-else-if="loadError" class="kw-empty" role="alert" shape="burst" tone="rose" icon="exclamationCircle"
          :title="copy.error" :action-text="copy.retry" :action-icon="false" @action="emit('retry')" />
        <EmptyState v-else-if="hasFilters" class="kw-empty" role="status" icon="search" :title="copy.noMatch"
          :action-text="copy.clear" :action-icon="false" @action="emit('clear-filters')" />
        <EmptyState v-else class="kw-empty" role="status" icon="key" shape="cookie9" :title="copy.empty">
          <template #action>
            <button type="button" class="btn btn-tonal" aria-haspopup="dialog" @click="emit('create')"><Icon name="plus" size="sm" aria-hidden="true" />{{ copy.create }}</button>
          </template>
        </EmptyState>
      </div>

      <section v-if="focused" :id="`${uid}-detail`" class="kw-detail card card-body" :aria-label="copy.details">
        <button v-if="detailRequested" type="button" class="kw-return btn btn-secondary btn-sm" @click="returnToDirectory"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ copy.backToList }}</button>
        <header>
          <BrandShape v-bind="markFor(focused.name)" :size="56" aria-hidden="true"><Icon name="key" size="lg" /></BrandShape>
          <div ref="detailTitle" class="kw-title" tabindex="-1">
            <AppHeading as="h2" variant="section" class="kw-credential-name">{{ focused.name }}</AppHeading>
            <code class="kw-signature">{{ focused.maskedKey }}</code>
          </div>
          <StatusBadge :label="focused.statusLabel" :status="focused.active && !focused.dailyExhausted ? 'active' : 'inactive'" />
        </header>
        <div class="kw-detail-actions">
          <button v-if="focused.managed === 'pelican'" type="button" class="btn btn-danger" :disabled="focused.busy" @click="emit('delete-pelican', focused.id)">
            <Icon name="trash" size="sm" aria-hidden="true" />{{ t('common.delete') }}
          </button>
          <router-link v-else-if="focused.managed" class="btn btn-tonal" to="/settings/app-grants">{{ t('apps.grants') }}</router-link>
          <template v-else>
            <button v-if="focused.active" type="button" class="btn btn-tonal" :disabled="focused.busy" aria-haspopup="dialog" @click="emit('connect', focused.id)">
              <Icon name="link" size="md" aria-hidden="true" />{{ connectLabel }}
            </button>
            <button v-else-if="focused.switchable" type="button" class="btn btn-tonal" :disabled="focused.busy" data-testid="toggle-key-status" @click="emit('toggle-status', focused.id)">
              <Icon name="play" size="sm" aria-hidden="true" />{{ copy.enable }}
            </button>
            <button v-else type="button" class="btn btn-tonal" :disabled="focused.busy" aria-haspopup="dialog" @click="emit('edit', focused.id)">
              <Icon name="edit" size="sm" aria-hidden="true" />{{ t('keys.editKey') }}
            </button>
            <button type="button" class="btn btn-secondary" :disabled="focused.busy" data-testid="copy-key" @click="emit('copy', focused.id)">
              <Icon :name="focused.copied ? 'check' : 'copy'" size="md" aria-hidden="true" />{{ focused.copied ? copy.copied : t('keys.copyKey') }}
            </button>
          </template>
        </div>
        <div class="kw-metrics">
          <div class="kw-spent" :class="{ 'is-wide': (focused.usageLabel?.length ?? 0) > 9 }">
            <span>{{ copy.spend }}</span>
            <strong class="kw-amount ritel-number-display" :aria-busy="focused.usagePending || undefined">
              <span v-if="focused.usagePending" class="kw-spend-placeholder skeleton"><span class="sr-only">{{ t('common.loading') }}</span></span>
              <KeyUsageAmount v-else data-testid="key-detail-analysis" :record="focused" :period="copy.spend"
                :amount="focused.usageLabel" :interactive="focused.canAnalyze" @analyze="emit('analysis', $event)" />
            </strong>
          </div>
          <KeyQuotaGauge :used="focused.quotaUsed" :limit="focused.quotaLimit" />
          <div v-if="focused.dailyLimit > 0" class="col-span-full"><slot name="daily" :row="focused" /></div>
        </div>
        <div v-if="!focused.managed || (focused.managed === 'app' && showRequests)" class="kw-more">
          <button v-if="!focused.managed && (focused.active || focused.switchable)" type="button" class="btn btn-ghost btn-sm" :disabled="focused.busy" aria-haspopup="dialog" @click="emit('edit', focused.id)"><Icon name="edit" size="sm" aria-hidden="true" />{{ copy.edit }}</button>
          <button v-if="showRequests" type="button" class="btn btn-ghost btn-sm" data-testid="key-requests" :data-key-id="focused.id" @click="emit('usage', focused.id)"><Icon name="document" size="sm" aria-hidden="true" />{{ copy.usage }}</button>
          <button v-if="!focused.managed && focused.switchable && focused.active" type="button" class="btn btn-ghost btn-sm" :disabled="focused.busy" data-testid="toggle-key-status" @click="emit('toggle-status', focused.id)"><Icon name="ban" size="sm" aria-hidden="true" />{{ copy.disable }}</button>
          <button v-if="!focused.managed" type="button" class="btn btn-danger btn-sm ml-auto" :disabled="focused.busy" data-testid="delete-key" aria-haspopup="dialog" @click="emit('remove', focused.id)"><Icon name="trash" size="sm" aria-hidden="true" />{{ copy.remove }}</button>
        </div>
        <dl class="kw-metadata">
          <div><dt>{{ copy.group }}</dt><dd>{{ focused.groupName }}</dd></div>
          <div><dt>{{ copy.expires }}</dt><dd>{{ focused.expiryLabel }}</dd></div>
          <div><dt>{{ t('keys.lastUsedAt') }}</dt><dd>{{ focused.lastUsedLabel }}</dd></div>
        </dl>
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
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import KeyUsageAmount from '@/features/user-keys/KeyUsageAmount.vue'
import KeyQuotaGauge from './KeyQuotaGauge.vue'
import { keyWorkbenchText, type KeyWorkbenchRow } from './keyWorkbenchTypes'

const props = defineProps<{
  rows: KeyWorkbenchRow[]
  /** 从链接打开、但还没出现在列表里的密钥。 */
  linked?: KeyWorkbenchRow | null
  activeId: number | null
  selectedIds: number[]
  showRequests?: boolean
  loading?: boolean
  loadError?: boolean
  hasFilters?: boolean
  hasMore?: boolean
  loadingMore?: boolean
}>()
const emit = defineEmits<{
  'update:activeId': [id: number | null]
  'toggle-selection': [id: number]
  connect: [id: number]
  copy: [id: number]
  edit: [id: number]
  'toggle-status': [id: number]
  usage: [id: number]
  analysis: [id: number]
  remove: [id: number]
  'delete-pelican': [id: number]
  'clear-filters': []
  'focus-search': []
  retry: []
  'load-more': []
  create: []
}>()

const { locale, t } = useI18n()
const copy = computed(() => keyWorkbenchText(locale.value))
const connectLabel = computed(() => t('consoleUi.navigation.connect'))
const uid = useId()
const workbench = ref<HTMLElement | null>(null)
const detailTitle = ref<HTMLElement | null>(null)
const detailRequested = ref(false)
const rowHeight = 76
let directoryScroll = 0
const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '?'
const loadingFirst = computed(() => props.loading && !props.rows.length)
// A first creation can precede the refreshed list. Keep the confirmed key visible until it catches up.
const displayRows = computed(() => !props.rows.length && props.linked && !props.hasFilters && !props.loadError && !props.loading
  ? [props.linked] : props.rows)
const focused = computed(() => props.rows.find(row => row.id === props.activeId)
  ?? (props.linked?.id === props.activeId ? props.linked : undefined) ?? props.rows[0])
// 链接指定的密钥直接打开详情；手机上详情和列表是两屏。
watch(() => props.linked?.id, id => {
  if (id && id === props.activeId) detailRequested.value = true
}, { immediate: true })
watch(() => props.rows, rows => {
  if (props.activeId === null) { detailRequested.value = false; return }
  if (rows.some(row => row.id === props.activeId) || props.linked?.id === props.activeId) return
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
  const target = findRow()
  if (!target) return emit('focus-search')
  target.focus({ preventScroll: true })
  target.scrollIntoView?.({ block: 'nearest' })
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
.kw-list :deep(.kw-item) { padding-bottom: 4px; }
.kw-columns, .kw-row { display: grid; grid-template-columns: 44px minmax(0, 1.35fr) minmax(0, 1fr) minmax(7.25rem, .7fr) 132px; align-items: center; gap: 10px; padding-inline: 16px 10px; }
.kw-columns { color: var(--ritel-muted); font-size: .875rem; }
.kw-columns span:first-child { grid-column: 2; }
.kw-columns span:last-child { text-align: right; }
.kw-row { min-height: 72px; padding-block: 8px; border-radius: 10px; background: var(--ritel-surface-2); cursor: pointer; transition: border-radius var(--ritel-move-def), background-color var(--ritel-duration-fx); }
.kw-list :deep(.kw-item:first-child) .kw-row { border-top-left-radius: 26px; border-top-right-radius: 26px; }
.kw-list :deep(.kw-item:last-child) .kw-row { border-bottom-left-radius: 26px; border-bottom-right-radius: 26px; }
.kw-list :deep(.kw-item) .kw-row[data-current='true'] { border-radius: 36px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.kw-select { position: relative; display: grid; width: 44px; height: 44px; cursor: pointer; }
.kw-mark { display: grid; place-items: center; transition: transform var(--ritel-move-fast), background-color var(--ritel-duration-fx); }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .kw-select:has(:enabled):hover .kw-mark { transform: rotate(-12deg) scale(1.08); }
}
.kw-select:focus-within { border-radius: 14px; outline: 3px solid var(--ritel-focus); outline-offset: 2px; }
.kw-identity { display: grid; min-width: 0; min-height: 44px; align-content: center; gap: 1px; text-align: left; }
.kw-identity strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.kw-identity code, .kw-signature { overflow-wrap: anywhere; color: var(--ritel-muted); font-family: var(--ritel-mono); font-size: .875rem; }
.kw-row[data-current='true'] code { color: inherit; opacity: .8; }
.kw-row-group { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kw-row-group[data-warning] { color: var(--ritel-orange-deep); white-space: normal; overflow-wrap: anywhere; font-size: .875rem; }
.kw-row-spend { overflow-wrap: anywhere; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.kw-spend-placeholder { display: inline-block; width: 6ch; height: .8em; }
.kw-shortcuts { display: flex; align-items: center; justify-content: flex-end; }
.kw-shortcuts .btn { min-width: 44px; min-height: 44px; padding: 0; }
.kw-row-skeleton { display: block; height: 72px; }
.kw-list-foot { display: flex; align-items: center; justify-content: center; gap: 12px; color: var(--ritel-muted); }
.kw-detail { container: keydetail / inline-size; position: sticky; top: 18px; display: grid; min-width: 0; gap: 20px; overflow-wrap: anywhere; }
.kw-detail header, .kw-more { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.kw-detail header .badge { max-width: 100%; white-space: normal; }
.kw-title { min-width: min(128px, 100%); flex: 1; outline: none; }
.kw-detail-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.kw-detail-actions .btn { min-width: 0; flex: 1 1 0; padding-inline: 12px; white-space: normal; }
.kw-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 20px; border-radius: 26px; background: var(--ritel-surface-2); }

.kw-spent { display: grid; min-width: 0; align-content: start; gap: 4px; color: var(--ritel-muted); font-size: .875rem; }
.kw-amount { min-width: 0; color: var(--ritel-fg); font-size: clamp(1.375rem, 2.1vw, 2rem); }
.kw-spent:not(.is-wide) .kw-amount button { margin-block: min(0px, (1lh - 44px) / 2); }
.kw-spent.is-wide { grid-column: 1 / -1; }
.kw-spent.is-wide .kw-amount { font-size: clamp(1rem, 6cqi, 1.75rem); }
.kw-metadata { display: grid; gap: 12px; }
.kw-metadata > div { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.kw-metadata dt { flex: none; color: var(--ritel-muted); }
.kw-metadata dd { min-width: 0; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.kw-more { gap: 0; margin: -6px -10px; }
.kw-more .btn { min-height: 44px; padding-inline: 8px; gap: 6px; }
.kw-more .btn, .kw-shortcuts .btn { scroll-margin-block: 12px 100px; }
.kw-detail-skeleton { min-height: 430px; border-radius: var(--ritel-radius-card); }
@container keydetail (max-width: 350px) {
  .kw-detail-actions .btn { padding-inline: 8px; gap: 6px; font-size: .9375rem; }
  .kw-more { justify-content: space-around; margin-inline: -6px; }
  .kw-more .btn { flex-direction: column; gap: 4px; min-width: 44px; padding-inline: 6px; font-size: .875rem; }
}
@container keydetail (max-width: 290px) {
  .kw-more .btn { padding-inline: 4px; }
  .kw-detail-actions .btn { flex-basis: auto; }
}
@container workbench (min-width: 760px) { .kw-return { position: absolute; clip-path: inset(50%); } .kw-return:focus-visible { position: static; justify-self: start; clip-path: none; } }
@container workbench (max-width: 759px) {
  .kw-layout { grid-template-columns: minmax(0, 1fr); }
  .kw-layout:not(.kw-inspected) .kw-detail, .kw-inspected .kw-directory { display: none; }
  .kw-detail { position: static; padding: 18px 20px 20px; gap: 16px; }
  .kw-list :deep(.kw-item) .kw-row[data-current='true'] { background: var(--ritel-surface-2); color: var(--ritel-fg); }
  .kw-return { justify-self: start; min-height: 44px; }
}
@container keylist (max-width: 570px) {
  .kw-columns, .kw-row { grid-template-columns: 44px minmax(0, 1fr) minmax(7.25rem, .7fr) 132px; gap: 0 8px; padding-inline: 12px 8px; }
  .kw-columns span:nth-child(2) { display: none; }
  .kw-select, .kw-identity, .kw-shortcuts { grid-row: 1 / 3; }
  .kw-row-spend { grid-area: 1 / 3; align-self: end; }
  .kw-row-group { grid-area: 2 / 3; align-self: start; font-size: .875rem; text-align: right; }
  .kw-shortcuts { grid-column: 4; }
}
@container keylist (max-width: 453px) {
  .kw-columns, .kw-row-spend { display: none; }
  .kw-row { grid-template-columns: 44px minmax(0, 1fr) auto; gap: 0 8px; padding-block: 10px; }
  .kw-identity { grid-row: 1; }
  .kw-row-group { grid-area: 2 / 2; text-align: left; }
  .kw-shortcuts { grid-column: 3; }
  .kw-row-group:not([data-warning]) { color: var(--ritel-muted); }
}
@container keylist (max-width: 335px) {
  .kw-shortcuts .kw-row-edit { display: none; }
  .kw-row { gap: 0 4px; padding-inline: 8px; }
  .kw-identity code { font-size: .8125rem; }
}
</style>
