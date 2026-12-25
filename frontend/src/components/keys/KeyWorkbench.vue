<template>
  <section ref="workbench" class="key-workbench" :data-presentation="direction" :data-floating="usesFloatingConsole(direction) || undefined" :aria-labelledby="`${uid}-title`">
    <WorkbenchHeading :id="`${uid}-title`" :title="copy.title">
      <template v-if="(rows.length || loadingPrism) && !advanced" #summary>
        <p class="kw-summary" role="status">
          <span v-if="loadingPrism">{{ copy.loading }}</span>
          <template v-else>
            <span>{{ copy.loaded(rows.length) }}</span>
            <span aria-hidden="true">·</span>
            <span>{{ copy.enableSummary(activeCount) }}</span>
          </template>
        </p>
      </template>
      <template #actions>
        <button ref="modeButton" type="button" class="kw-button kw-mode" :aria-pressed="advanced" @click="emit('toggle-advanced')">
          <Icon :name="advanced ? 'arrowLeft' : 'grid'" size="sm" aria-hidden="true" />
          {{ advanced ? copy.back : copy.advanced }}
        </button>
        <button type="button" class="kw-button kw-primary" data-testid="keys-create-btn" @click="emit('create')">
          <Icon name="plus" size="sm" aria-hidden="true" />{{ copy.create }}
        </button>
      </template>
    </WorkbenchHeading>

    <div v-if="$slots.notices" class="kw-notices"><slot name="notices" /></div>

    <slot v-if="advanced" name="advanced" />
    <div v-else class="kw-layout" :class="{ 'kw-layout-empty': !focused && !loadingPrism, 'kw-inspected': detailRequested }">
      <section class="kw-directory" :aria-labelledby="`${uid}-directory`">
        <div class="kw-directory-bar">
          <h2 :id="`${uid}-directory`">{{ copy.directory }}</h2>
          <label class="kw-search">
            <Icon name="search" size="sm" aria-hidden="true" />
            <span class="sr-only">{{ copy.search }}</span>
            <input ref="searchInput" v-model="keyword" type="search" :placeholder="copy.search" autocomplete="off" @keydown.enter="submitSearch" />
          </label>
        </div>
        <div v-if="usageError" class="kw-filter-summary kw-usage-retry" role="status">
          {{ t('usage.statsUnavailable') }}
          <button class="kw-text-action" type="button" data-test="retry-key-usage" @click="emit('retry-usage')">
            <Icon name="refresh" size="sm" aria-hidden="true" />{{ copy.retry }}
          </button>
        </div>
        <div v-if="selectedIds.length || filtered" class="kw-filter-summary">
          <button v-if="selectedIds.length" class="kw-text-action" type="button" @click="manageSelected">
            {{ copy.selected(selectedIds.length) }} · {{ copy.manageSelected }}<Icon name="arrowRight" size="xs" aria-hidden="true" />
          </button>
          <button v-if="filtered && rows.length" type="button" class="kw-text-action" @click="clearFilters">
            {{ copy.clear }}<Icon name="x" size="xs" aria-hidden="true" />
          </button>
        </div>
        <template v-if="rows.length">
          <div class="kw-columns" aria-hidden="true">
            <span>{{ copy.name }}</span><span>{{ copy.group }}</span><span>{{ copy.spend }}</span><span>{{ copy.status }}</span>
          </div>
          <!-- Keep WebKit from clamping scroll while the virtual window replaces its rows. -->
          <DocumentRows as="ul" :items="rows" item-key="id" :estimate-height="rowHeight" class="kw-list"
            :style="usesFloatingConsole(direction) ? { minHeight: `${rows.length * rowHeight}px` } : undefined">
            <template #default="{ item }">
              <div class="kw-row" :class="{ 'kw-current': focused?.id === item.id }" @click="inspectRow($event, item.id)">
                <label class="kw-select">
                  <input type="checkbox" :checked="selectedIds.includes(item.id)" :disabled="isManaged(item) || item.busy"
                    :aria-label="`${copy.select} ${item.name}`" @change="emit('toggle-selection', item.id)" />
                </label>
                <button type="button" class="kw-identity" :aria-pressed="focused?.id === item.id"
                  :data-key-id="item.id" :aria-label="`${copy.details} · ${item.name}`" :aria-controls="`${uid}-detail`" @click="inspect(item.id)">
                  <span class="kw-name" :title="item.name">{{ item.name }}</span>
                  <code>{{ item.maskedKey }}</code>
                </button>
                <span class="kw-row-group"><span class="sr-only">{{ copy.group }} </span>{{ item.groupName }}</span>
                <span class="kw-row-spend" :title="copy.spend" :aria-busy="item.usagePending || undefined">
                  <span class="sr-only">{{ copy.spend }} </span>
                  <span v-if="item.usagePending" class="kw-spend-placeholder"><span class="sr-only">{{ t('common.loading') }}</span></span>
                  <template v-else>{{ item.usageLabel ?? '—' }}</template>
                </span>
                <span class="kw-state" :data-active="item.active"><i aria-hidden="true" />{{ item.statusLabel }}</span>
                <button v-if="!isManaged(item)" type="button" class="kw-row-connect" :disabled="!item.active || item.busy"
                  :aria-label="`${copy.connect} · ${item.name}`" :title="item.active ? copy.connect : item.statusLabel" @click="emit('connect', item.id)">
                  <Icon name="link" size="sm" aria-hidden="true" />
                </button>
              </div>
            </template>
          </DocumentRows>
          <div v-if="loadError || loadingMore || hasMore" class="kw-list-foot">
            <span v-if="loadError || loadingMore" :role="loadError ? 'alert' : 'status'">{{ loadError ? copy.partialError : copy.loading }}</span>
            <button v-if="loadError || hasMore" type="button" class="kw-text-action" :aria-disabled="loading || loadingMore || undefined"
              @click="requestPage" @blur="keyboardAppend = null">
              {{ loadError ? copy.retry : copy.more }}<Icon v-if="!loadError" name="chevronDown" size="sm" aria-hidden="true" />
            </button>
          </div>
        </template>
        <div v-else-if="loadingPrism" class="kw-loading-rows" aria-hidden="true"><i /><i /><i /></div>
        <div v-else class="kw-empty" :role="loadError ? 'alert' : 'status'" :aria-busy="loading">
          <Icon :name="loadError ? 'exclamationCircle' : filtered ? 'search' : 'key'" size="xl" aria-hidden="true" />
          <h3>{{ loading ? copy.loading : loadError ? copy.error : filtered ? copy.noMatch : copy.empty }}</h3>
          <template v-if="!loading">
            <button v-if="loadError" class="kw-button" type="button" @click="emit('retry')">{{ copy.retry }}</button>
            <template v-else-if="filtered">
              <p>{{ copy.noMatchHint }}</p>
              <button class="kw-button" type="button" @click="clearFilters">{{ copy.clear }}</button>
            </template>
            <p v-else>{{ copy.emptyHint }}</p>
          </template>
        </div>
      </section>

      <section v-if="focused" :id="`${uid}-detail`" class="kw-detail" :aria-label="copy.details">
        <div class="kw-credential" data-companion-ledge>
          <div class="kw-credential-meta">
            <Icon name="key" size="lg" aria-hidden="true" />
            <span class="kw-credential-label">{{ copy.credential }}</span>
          </div>
          <h2 ref="detailTitle" class="kw-credential-name" tabindex="-1">{{ focused.name }}</h2>
          <div class="kw-signature"><code>{{ focused.maskedKey }}</code><span class="kw-credential-id">ID {{ focused.id }}</span></div>
        </div>
        <PrismOptics :key="focused.id" :used="focused.quotaUsed" :limit="focused.quotaLimit" :subject="focused.name"
          :title="prismText(locale).quota" :locale="locale" :motion="prismScene === 'full'" :halo="prismScene === 'full'" :horizon="prismScene !== 'eco'" class="kw-optics" />
        <div class="kw-meta-card" data-companion-ledge>
        <dl class="kw-metadata">
          <div><dt>{{ copy.group }}</dt><dd>{{ focused.groupName }}</dd></div>
          <div><dt>{{ copy.status }}</dt><dd class="kw-state" :data-active="focused.active"><i aria-hidden="true" />{{ focused.statusLabel }}</dd></div>
          <div v-if="focused.usageLabel !== undefined">
            <dt>{{ copy.spend }}</dt>
            <dd class="kw-amount" :aria-busy="focused.usagePending || undefined">
              <span v-if="focused.usagePending" class="kw-spend-placeholder"><span class="sr-only">{{ t('common.loading') }}</span></span>
              <template v-else>{{ focused.usageLabel }}</template>
            </dd>
          </div>
          <div v-if="focused.expiryLabel !== undefined"><dt>{{ copy.expires }}</dt><dd>{{ focused.expiryLabel }}</dd></div>
        </dl>
        <div class="kw-detail-actions">
          <button v-if="pelicanKeyIds?.has(focused.id)" type="button" class="kw-text-action !text-red-600 dark:!text-red-400"
            :disabled="focused.busy" @click="emit('delete-pelican', focused.id)">
            <Icon name="trash" size="sm" aria-hidden="true" />{{ t('common.delete') }}
          </button>
          <template v-else>
            <router-link v-if="focused.managed" class="kw-button kw-connect" to="/settings/app-grants">{{ t('apps.grants') }}</router-link>
            <button v-else type="button" class="kw-button kw-connect" :disabled="!focused.active || focused.busy" @click="emit('connect', focused.id)">
              <Icon name="terminal" size="sm" aria-hidden="true" />{{ copy.connect }}<Icon name="arrowRight" size="sm" aria-hidden="true" />
            </button>
            <button v-if="!focused.managed" type="button" class="kw-text-action" :disabled="focused.busy" @click="emit('edit', focused.id)"><Icon name="edit" size="sm" aria-hidden="true" />{{ copy.edit }}</button>
            <button type="button" class="kw-text-action" @click="emit('usage', focused.id)"><Icon name="document" size="sm" aria-hidden="true" />{{ copy.usage }}</button>
          </template>
        </div>
        </div>
        <button v-if="usesFloatingConsole(direction) && detailRequested" type="button" class="kw-return kw-text-action" @click="returnToDirectory"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ copy.backToList }}</button>
      </section>
      <div v-else-if="loadingPrism" class="kw-detail kw-loading-detail" aria-hidden="true">
        <div class="kw-credential"></div>
        <div class="kw-optics"></div>
        <div class="kw-detail-actions"></div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DocumentRows from '@/components/common/DocumentRows.vue'
import Icon from '@/components/icons/Icon.vue'
import WorkbenchHeading from '@/design/console/WorkbenchHeading.vue'
import { usesFloatingConsole, type ConsoleDirection } from '@/design/console/appearance'
import { prismText, usePrismPreferences } from '@/design/console/prism/preferences'
import PrismOptics from '@/design/console/prism/PrismOptics.vue'
import { keyWorkbenchText, type KeyWorkbenchRow } from './keyWorkbenchTypes'

const props = defineProps<{
  direction: ConsoleDirection
  rows: KeyWorkbenchRow[]
  pelicanKeyIds?: ReadonlySet<number>
  search: string
  selectedIds: number[]
  activeId?: number | null
  loading?: boolean
  loadError?: boolean
  usageError?: boolean
  hasFilters?: boolean
  hasMore?: boolean
  loadingMore?: boolean
  advanced?: boolean
}>()
const emit = defineEmits<{
  'update:search': [value: string]
  'submit-search': []
  'toggle-selection': [id: number]
  inspect: [id: number]
  connect: [id: number]
  edit: [id: number]
  'delete-pelican': [id: number]
  usage: [id: number]
  'clear-filters': []
  retry: []
  'retry-usage': []
  'load-more': []
  create: []
  'toggle-advanced': []
}>()

const { locale, t } = useI18n()
const copy = computed(() => keyWorkbenchText(locale?.value ?? 'en'))
const uid = useId()
const workbench = ref<HTMLElement | null>(null)
const detailTitle = ref<HTMLElement | null>(null)
const modeButton = ref<HTMLButtonElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const inspectedId = ref<number | null>(null)
const detailRequested = ref(false)
const rowHeight = computed(() => usesFloatingConsole(props.direction) ? 72 : 76)
let directoryScroll = 0
const loadingPrism = computed(() => props.direction === 'prism' && props.loading && !props.rows.length)
const focused = computed(() => props.rows.find(row => row.id === (props.activeId ?? inspectedId.value)) ?? props.rows[0])
const prismScene = computed(() => props.direction === 'prism' ? usePrismPreferences().scene.value : null)
const activeCount = computed(() => props.rows.filter(row => row.active).length)
const filtered = computed(() => props.hasFilters || Boolean(props.search.trim()))
const keyword = computed({ get: () => props.search, set: value => emit('update:search', value) })

function isManaged(row: KeyWorkbenchRow) {
  return row.managed || props.pelicanKeyIds?.has(row.id)
}

function submitSearch(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  emit('submit-search')
}

watch(() => props.rows, rows => {
  if (inspectedId.value !== null && !rows.some(row => row.id === inspectedId.value)) {
    inspectedId.value = null
    detailRequested.value = false
  }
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
    const top = window.scrollY + list.getBoundingClientRect().top + count * rowHeight.value - window.innerHeight / 2
    window.scrollTo({ top, behavior: 'instant' })
    await new Promise(requestAnimationFrame)
  }
  if (stillCurrent()) findRow()?.focus()
})

async function manageSelected() {
  emit('toggle-advanced')
  await nextTick()
  modeButton.value?.focus()
}
async function clearFilters() {
  emit('clear-filters')
  await nextTick()
  searchInput.value?.focus()
}

async function returnToDirectory() {
  detailRequested.value = false
  const id = focused.value?.id
  const findRow = () => workbench.value?.querySelector<HTMLButtonElement>(`.kw-identity[data-key-id="${id}"]`)
  await nextTick()
  // The original button may have left the virtual window while reading details.
  if (id === inspectedId.value && !findRow()) {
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
  inspectedId.value = id
  detailRequested.value = true
  emit('inspect', id)
  await nextTick()
  detailTitle.value?.focus({ preventScroll: true })
  if ((workbench.value?.clientWidth ?? 0) < 760) {
    await nextTick()
    detailTitle.value?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
  }
}
</script>

<style scoped>
.key-workbench {
  container: workbench / inline-size;
  width: 100%; min-width: 0; color: var(--console-text);
}
.kw-directory-bar, .kw-detail-actions, .kw-filter-summary, .kw-list-foot {
  display: flex; align-items: center; gap: .65rem; flex-wrap: wrap;
}
.kw-summary { display: flex; align-items: baseline; flex-wrap: wrap; gap: .4rem; margin: 0; color: var(--console-muted); font-size: .85rem; font-variant-numeric: tabular-nums; }
.kw-button, .kw-row-connect, .kw-text-action, .kw-identity {
  display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
  border: 0; background: none; color: inherit; font: inherit; cursor: pointer;
}
.kw-button, .kw-row-connect { min-height: 44px; border-radius: 12px; border: 1px solid var(--console-line); background: var(--console-panel-solid); }
.kw-button { padding: .5rem .9rem; font-size: .875rem; font-weight: 580; }
.kw-mode { background: transparent; }
.kw-notices { margin-block: 0 1rem; }
.kw-notices:not(:has(section)) { display: none; }
.kw-primary { color: var(--console-on-accent); background: var(--console-accent); border-color: transparent; }
.kw-layout { display: grid; align-items: start; gap: var(--console-gap, 1.3rem); grid-template-columns: minmax(0, 1.65fr) minmax(15rem, .85fr); grid-template-areas: 'list detail'; }
.kw-layout.kw-layout-empty { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'list'; }
.kw-directory, .kw-detail { min-width: 0; background: var(--console-panel); border: 1px solid var(--console-line); border-radius: var(--console-radius); }
.kw-directory { grid-area: list; container: keylist / inline-size; }
.kw-directory-bar { justify-content: space-between; gap: .75rem 1rem; padding: 1rem 1.25rem; border-bottom: 1px solid var(--console-line); }
.kw-directory-bar h2 { margin: 0; color: var(--console-text); font: inherit; font-size: 1rem; font-weight: 620; }
.kw-search { display: flex; align-items: center; flex: 0 1 14rem; gap: .5rem; min-width: 0; min-height: 40px; padding-inline: .75rem; border: 1px solid var(--console-line); border-radius: 10px; background: var(--console-panel-solid); color: var(--console-muted); }
.kw-search input { width: 100%; min-width: 0; border: 0; box-shadow: none; border-radius: 0; background: transparent; color: var(--console-text); font: inherit; font-size: .875rem; }
.kw-search input::placeholder { color: var(--console-muted); opacity: 1; }
.kw-search:focus-within { outline: 2px solid var(--console-accent-ink); outline-offset: 2px; }
.kw-search input:focus-visible { outline: none; }
.kw-list { padding: .45rem .65rem; margin: 0; list-style: none; }
.kw-row, .kw-columns { display: grid; grid-template-columns: 32px minmax(0, 1.6fr) minmax(0, 1fr) minmax(4.25rem, .6fr) minmax(4.25rem, .65fr) 44px; gap: .6rem; align-items: center; }
.kw-columns { padding: .65rem 1.15rem; border-bottom: 1px solid var(--console-line); color: var(--console-muted); font-size: .76rem; }
.kw-columns > :first-child { grid-column: 2; }
.kw-row { min-height: 76px; padding: .45rem .5rem; border: 1px solid transparent; border-radius: 12px; }
.kw-row-group, .kw-row-spend { min-width: 0; overflow-wrap: anywhere; font-size: .83rem; }
.kw-row-group { color: var(--console-muted); }
.kw-row-spend { font-variant-numeric: tabular-nums; }
.kw-spend-placeholder { display: inline-block; width: 6ch; max-width: 100%; height: .7em; border-radius: 3px; background: currentColor; opacity: .16; }
.kw-current { background: var(--console-selected); }
.kw-select { display: grid; place-items: center; min-height: 44px; cursor: pointer; }
.kw-select input { accent-color: var(--console-accent-ink); height: 16px; width: 16px; cursor: pointer; }
.kw-identity { align-items: flex-start; flex-direction: column; min-width: 0; min-height: 44px; gap: .3rem; padding: .25rem 0; text-align: start; }
.kw-name { overflow-wrap: anywhere; color: var(--console-text); font-weight: 620; line-height: 1.25; }
.kw-identity code, .kw-credential code, .kw-credential-id { font-family: var(--ritel-mono, ui-monospace, monospace); font-variant-numeric: tabular-nums; }
.kw-identity code { font-size: .75rem; color: var(--console-muted); overflow-wrap: anywhere; }
.kw-state { display: inline-flex; align-items: center; gap: .35rem; color: var(--console-muted); font-size: .78rem; }
.kw-state i { width: .45rem; height: .45rem; flex: 0 0 auto; border-radius: 50%; background: var(--console-warning); }
.kw-state[data-active='true'] i { background: var(--console-success); }
.kw-row-connect { width: 42px; border-color: transparent; background: transparent; color: var(--console-accent-ink); }
.kw-row-connect svg { width: 18px; height: 18px; }
.kw-text-action { min-height: 40px; color: var(--console-accent-ink); font-weight: 560; font-size: .84rem; }
.kw-list-foot, .kw-filter-summary { padding: .6rem 1.25rem; }
.kw-list-foot { justify-content: space-between; min-height: 48px; border-top: 1px solid var(--console-line); color: var(--console-muted); font-size: .8rem; }
.kw-filter-summary:empty { display: none; }
.kw-usage-retry { padding-block: 0; font-size: .85rem; color: var(--console-muted); }
.kw-empty { display: flex; align-items: center; gap: .75rem; flex-direction: column; padding: 3.5rem 1.5rem; text-align: center; }
.kw-empty > svg { color: var(--console-accent-ink); }
.kw-empty h3 { margin: 0; font: inherit; font-weight: 650; font-size: 1.15rem; }
.kw-empty p { margin: 0; color: var(--console-muted); font-size: .9rem; }
.kw-detail { grid-area: detail; padding: .65rem; }
.kw-credential { position: relative; isolation: isolate; overflow: hidden; padding: 1.15rem; border-radius: max(8px, calc(var(--console-radius) - 6px)); background: var(--console-selected); color: var(--console-text); }
.kw-credential-meta { display: flex; align-items: center; justify-content: space-between; gap: .75rem; color: var(--console-accent-ink); }
.kw-credential-id { font-size: .72rem; letter-spacing: .015em; }
.kw-credential-name { margin: 1.2rem 0 .35rem; font: inherit; font-size: clamp(1.13rem, 2.5vw, 1.65rem); font-weight: 610; line-height: 1.15; letter-spacing: -.025em; overflow-wrap: anywhere; }
.kw-credential code { display: block; overflow-wrap: anywhere; font-size: .82rem; color: var(--console-muted); }
.kw-metadata { display: grid; gap: .6rem; margin: 0; padding: 1.25rem .6rem; }
.kw-metadata > div { display: grid; grid-template-columns: minmax(0, .8fr) minmax(0, 1.2fr); gap: .5rem; align-items: baseline; }
.kw-metadata dt { color: var(--console-muted); font-size: .825rem; }
.kw-metadata dd { margin: 0; font-size: .875rem; font-weight: 550; justify-self: end; text-align: end; overflow-wrap: anywhere; }
.kw-amount { min-inline-size: 6ch; font-variant-numeric: tabular-nums; }
.kw-detail-actions { justify-content: space-between; padding: .2rem .4rem 0; gap: 0 .75rem; }
.kw-connect { width: 100%; justify-content: flex-start; color: color-mix(in srgb, var(--console-accent-ink) 80%, var(--console-text)); background: var(--console-selected); border-color: transparent; }
.kw-connect svg:last-child { margin-inline-start: auto; }
.kw-return { display: inline-flex; justify-self: start; }
.key-workbench button:is(:disabled, [aria-disabled='true']) { opacity: .5; cursor: not-allowed; }
.key-workbench :is(button, input[type='checkbox'], .kw-credential-name):focus-visible { outline: 2px solid var(--console-accent-ink); outline-offset: 2px; }
@media (prefers-reduced-motion: no-preference) {
  .kw-row { transition: background-color var(--console-fast) var(--console-ease); }
  .kw-button, .kw-row-connect { transition: border-color var(--console-fast) var(--console-ease); }
}
@media (hover: hover) {
  .kw-identity:hover .kw-name, .kw-text-action:hover:not(:disabled) { text-decoration: underline; text-underline-offset: .22em; }
  .kw-button:hover:not(:disabled), .kw-row-connect:hover:not(:disabled) { border-color: var(--console-accent-ink); }
}
.key-workbench[data-floating] {
  --key-plate: #27251f;
  --key-plate-text: #f5f3ee;
  --key-plate-muted: #d5cfc0;
  --key-rule: color-mix(in srgb, var(--console-text) 20%, transparent);
}
.key-workbench[data-floating] .kw-mode { padding-inline: .2rem; border: 0; border-radius: 0; color: var(--console-muted); background: transparent; }
.key-workbench[data-floating] .kw-mode:hover { color: var(--console-text); }
.key-workbench[data-floating] .kw-primary { padding-inline: 1.1rem; border-radius: 999px; }
.key-workbench[data-floating] .kw-layout:not(.kw-layout-empty) { grid-template-columns: minmax(0, 1.85fr) minmax(16.5rem, .82fr); gap: clamp(1.6rem, 3.75vw, 3.8rem); }
.key-workbench[data-floating] :is(.kw-directory, .kw-detail) { border: 0; background: transparent; border-radius: 0; }
.key-workbench[data-floating] .kw-directory-bar { padding: .55rem 0 .9rem; border-top: 1px solid var(--key-rule); border-bottom: 0; }
.key-workbench[data-floating] .kw-directory-bar h2 { font-size: 1.12rem; font-weight: 610; }
.key-workbench[data-floating] .kw-search { display: inline-flex; padding: 0 .1rem .1rem .4rem; border: none; border-bottom: 1px solid var(--key-rule); border-radius: 0; background: transparent; min-height: 38px; }
.key-workbench[data-floating] .kw-columns { border-block: 1px solid var(--key-rule); padding: .65rem .45rem; font-size: .77rem; }
.key-workbench[data-floating] :is(.kw-columns > :nth-child(3), .kw-row-spend) { text-align: end; padding-inline-end: .5rem; }
.key-workbench[data-floating] .kw-list { padding: 0; }
.key-workbench[data-floating] .kw-name { display: block; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.key-workbench[data-floating] .kw-row { min-height: 72px; border: 0; border-bottom: 1px solid var(--console-line); border-radius: 0; padding: .5rem .45rem; }
.key-workbench[data-floating] .kw-current { background: color-mix(in srgb, var(--console-selected) 70%, transparent); }
.key-workbench[data-floating] .kw-state i { width: .35rem; height: .35rem; }
.key-workbench[data-floating] .kw-list-foot { justify-content: flex-end; padding: .45rem 0 0; border: 0; }
.key-workbench[data-floating] .kw-detail { padding: 0; }
.key-workbench[data-floating] .kw-credential-ink {
  display: flex; flex-direction: column; justify-content: space-between; min-height: 12.7rem; gap: 1.55rem;
  border-radius: 14px; padding: clamp(1.1rem, 1.9vw, 1.6rem); color: var(--key-plate-text);
  background: var(--key-plate);
  box-shadow: 0 4px 10px rgb(31 28 20 / .09), inset 0 0 0 1px rgb(255 255 255 / .12);
}
.kw-imprint { position: absolute; z-index: -1; height: 118%; width: auto; max-width: none; inset: -5% -18% auto auto; opacity: .115; pointer-events: none; }
.kw-credential-ink .kw-credential-meta { color: var(--key-plate-muted); align-items: baseline; }
.kw-issuer { font-family: var(--ritel-heading, 'Cinzel', Georgia, serif); font-variant: small-caps; font-size: 1.1rem; line-height: 1; letter-spacing: .025em; color: var(--key-plate-text); }
.kw-issuer > span { font-family: var(--ritel-display, 'Cormorant Garamond', Georgia, serif); font-weight: 600; letter-spacing: 0; }
.kw-credential-label { font-size: .78rem; font-weight: 500; }
.kw-credential-ink .kw-credential-name { margin: auto 0 0; color: var(--key-plate-text); font-family: var(--ritel-display, 'Cormorant Garamond', 'I.MingCP', Georgia, serif); font-weight: 600; font-size: clamp(1.6rem, 2.6vw, 2.35rem); }
.kw-credential-ink .kw-signature { display: flex; align-items: baseline; flex-wrap: wrap; gap: .35rem .6rem; justify-content: space-between; padding-top: .65rem; margin-top: -.65rem; border-top: 1px solid rgb(247 245 239 / .3); }
.kw-credential-ink .kw-signature :is(code, .kw-credential-id) { color: var(--key-plate-muted); letter-spacing: .015em; }
.kw-credential-ink .kw-signature code { color: var(--key-plate-text); }
.key-workbench[data-floating] .kw-metadata { padding: 1.05rem .1rem; row-gap: .5rem; border-bottom: 1px solid var(--key-rule); }
.key-workbench[data-floating] .kw-detail-actions { justify-content: flex-start; gap: .1rem .85rem; padding: .65rem .05rem 0; }
.key-workbench[data-floating] .kw-connect { width: auto; border: 0; border-radius: 999px; background: var(--console-selected); padding-inline: .8rem; }
.key-workbench[data-floating] .kw-connect svg:last-child { display: none; }
.key-workbench[data-floating] .kw-credential-name:focus-visible { outline-color: var(--key-plate-text); }
/* The directory, credential and optical instrument form one inspection surface. */
.key-workbench[data-presentation='prism'] .kw-layout:not(.kw-layout-empty) { grid-template-columns: minmax(0, 1.58fr) minmax(17rem, .84fr); gap: var(--console-gap); }
.key-workbench[data-presentation='prism'] .kw-primary, .key-workbench[data-presentation='prism'] .kw-connect { border-radius: 7px; box-shadow: var(--prism-bevel); }
.key-workbench[data-presentation='prism'] .kw-directory { border: 1px solid var(--console-line); border-radius: var(--console-radius); background: var(--console-panel-solid); box-shadow: var(--prism-bevel),var(--console-depth); overflow: hidden; }
.key-workbench[data-presentation='prism'] .kw-directory-bar { padding: 14px 18px; border: 0; }
.key-workbench[data-presentation='prism'] .kw-directory-bar h2 { font: 550 1.4rem/1.25 var(--ritel-display, Georgia, serif); }
.key-workbench[data-presentation='prism'] .kw-search { border: 1px solid var(--console-line); border-radius: 9px; background: color-mix(in srgb,var(--prism-side) 65%,var(--console-panel-solid)); padding: 0 11px; min-height: 36px; }
.key-workbench[data-presentation='prism'] .kw-columns { padding-inline: 12px; background: color-mix(in srgb,var(--prism-side) 60%,var(--console-panel-solid)); border-color: var(--console-line); }
.key-workbench[data-presentation='prism'] :is(.kw-columns > :nth-child(3), .kw-row-spend) { padding-inline-end: 16px; }
.key-workbench[data-presentation='prism'] .kw-row { padding-inline: 12px; }
.key-workbench[data-presentation='prism'] .kw-current { background: linear-gradient(110deg,var(--console-selected),color-mix(in srgb,var(--console-selected) 32%,var(--console-panel-solid))); box-shadow: inset 2px 0 0 var(--console-accent-ink); }
.key-workbench[data-presentation='prism'] .kw-list-foot { padding: 2px 17px; }
.key-workbench[data-presentation='prism'] .kw-detail { display: grid; gap: 0; }
.kw-loading-rows { display: grid; gap: 1px; }
.kw-loading-rows i { height: 72px; border-top: 1px solid var(--console-line); }
.kw-loading-rows i::before { content: ''; display: block; margin: 28px 12%; width: 36%; height: 12px; background: var(--console-selected); border-radius: 3px; }
.kw-loading-detail .kw-credential { min-block-size: 124px; }
.kw-loading-detail .kw-optics { min-block-size: 168px; border-radius: 13px; background: var(--console-panel-solid); }
.kw-loading-detail .kw-detail-actions { min-block-size: 44px; }
.key-workbench[data-presentation='prism'] .kw-credential-ink { --key-plate-text:#f5f3ee; --key-plate-muted:#d2cbbc; color:var(--key-plate-text); position:relative; min-height: 138px; padding: 17px 20px; gap:13px; border-radius: 10px; background: linear-gradient(119deg,#272622 0%,#37352e 51%,#292825 51.2%,#454239 68%,#302f2a 68.2%,#262521 88%); box-shadow: inset 0 1px 0 #b4ae9b7d, inset 0 -1px #0f0f0e,0 4px 14px -10px #281e16aa; }
[data-prism-palette='obsidian'] .key-workbench .kw-credential-ink, [data-prism-palette='crystal'] .key-workbench .kw-credential-ink { background:linear-gradient(119deg,#20212b,#373b4a 51%,#282d3c 51.2%,#434958 68%,#303645 68.2%,#222431 88%); }
.key-workbench[data-presentation='prism'] .kw-credential-name { font-size:clamp(1.5rem,2.1vw,2rem); margin:0; }
.key-workbench[data-presentation='prism'] .kw-imprint { height:132%; top:-7%; right:-8%; opacity:.085; }
.key-workbench[data-presentation='prism'] .kw-optics { margin-top:10px; }
.key-workbench[data-presentation='prism'] .kw-meta-card { margin-top: 10px; padding: 14px 16px; border: 1px solid var(--console-line); border-radius: 11px; background: var(--console-panel-solid); box-shadow: var(--prism-bevel); }
.key-workbench[data-presentation='prism'] .kw-metadata { padding: 0 0 12px; border-bottom: 1px solid var(--console-line); }
.key-workbench[data-presentation='prism'] .kw-detail-actions { justify-content: flex-start; gap: 6px 10px; padding: 10px 0 0; }
.key-workbench[data-presentation='prism'] .kw-detail-actions .kw-text-action { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--console-line); border-radius: 8px; background: color-mix(in srgb,var(--prism-side) 55%,var(--console-panel-solid)); text-decoration: none; }
.key-workbench[data-presentation='prism'] .kw-detail-actions .kw-text-action:hover:not(:disabled) { border-color: var(--console-accent-ink); background: var(--console-selected); text-decoration: none; }
@container keylist (max-width: 649px) {
  .kw-columns, .kw-row-group { display: none; }
  .kw-row { grid-template-columns: 32px minmax(0, 1fr) fit-content(44%) 44px; row-gap: 0; }
  .kw-select, .kw-identity, .kw-row-connect { grid-row: 1 / 3; }
  .kw-row .kw-state { grid-area: 1 / 3; place-self: end; }
  .kw-row .kw-row-spend { grid-area: 2 / 3; place-self: start end; min-inline-size: 6ch; text-align: end; font-size: .8rem; }
  .key-workbench[data-floating] .kw-row .kw-row-spend { padding-inline-end: 0; }
}
@container workbench (min-width: 760px) {
  .key-workbench[data-presentation='prism'] .kw-detail { position: sticky; top: 112px; }
  .kw-return:not(:focus-visible) { position: absolute; width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); }
}
@container workbench (max-width: 759px) {
  .key-workbench[data-presentation] .kw-layout:not(.kw-layout-empty) { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'detail' 'list'; }
  .key-workbench[data-presentation] .kw-detail { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: .5rem .85rem; }
  .kw-credential { grid-row: span 2; }
  .kw-metadata { align-content: center; gap: .4rem; padding: .4rem .25rem; }
  .key-workbench[data-presentation] .kw-detail-actions { justify-content: flex-start; padding: 0; }
  .kw-text-action { min-height: 44px; }
  .kw-search input { font-size: 16px; }
  .key-workbench[data-floating] .kw-layout { gap: 1.2rem; }
  .key-workbench[data-floating] .kw-credential-ink { min-height: 8.5rem; gap: 1.05rem; padding: .9rem 1.05rem; }
  .kw-credential-ink .kw-credential-name { font-size: 1.55rem; }
}
@container workbench (max-width: 495px) {
  .kw-directory-bar { padding: 1rem; }
  .kw-search { flex: 1 1 100%; }
  .kw-row { grid-template-columns: 24px minmax(0, 1fr) fit-content(44%) 36px; column-gap: .3rem; padding-inline: .25rem; }
  .kw-row-connect { width: 36px; }
  .key-workbench[data-presentation] .kw-detail { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .kw-credential { grid-row: auto; }
  .key-workbench[data-presentation] .kw-metadata { display: flex; flex-wrap: wrap; justify-content: space-between; padding: .8rem .5rem; }
  .kw-metadata > div { display: block; }
  .kw-metadata dd { text-align: start; }
  .key-workbench[data-presentation] .kw-detail-actions { display: flex; padding-inline: .35rem; gap: .35rem .55rem; }
  .kw-connect { width: auto; gap: .5rem; }
  .kw-connect svg:last-child { display: none; }
  .key-workbench[data-floating] .kw-layout:not(.kw-inspected) .kw-metadata { display: none; }
  .key-workbench[data-floating] .kw-detail-actions { padding: .4rem 0 0; }
  .key-workbench[data-floating] .kw-credential-ink { min-height: 7.4rem; }
  .key-workbench[data-floating] .kw-directory-bar { flex-wrap: nowrap; }
  .key-workbench[data-floating] .kw-directory-bar h2 { flex: none; }
  .key-workbench[data-floating] .kw-search { flex: 0 1 11.25rem; }
}
@container workbench (max-width:759px) {
  .key-workbench[data-presentation='prism'] .kw-detail { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); gap:8px; }
  .key-workbench[data-presentation='prism'] .kw-credential { grid-column:1; grid-row:1; min-height:116px; padding:12px; }
  .key-workbench[data-presentation='prism'] .kw-optics { grid-column:2; grid-row:1; margin:0; }
  .key-workbench[data-presentation='prism'] .kw-meta-card, .key-workbench[data-presentation='prism'] .kw-return { grid-column:1 / -1; margin-top: 0; }
}
@container workbench (max-width:495px) {
  .key-workbench[data-presentation='prism'] :deep(.workbench-titles) { flex-basis: 100%; }
  .key-workbench[data-presentation='prism'] .kw-detail { grid-template-columns:minmax(0,1fr); gap:8px; }
  .key-workbench[data-presentation='prism'] .kw-credential { grid-row:1; grid-column:1; min-height:124px; gap:10px; }
  .key-workbench[data-presentation='prism'] .kw-meta-card { grid-row:2; grid-column:1; padding:12px; }
  .key-workbench[data-presentation='prism'] .kw-metadata,
  .key-workbench[data-presentation='prism'] .kw-layout:not(.kw-inspected) .kw-metadata { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 12px; padding:0 0 10px; }
  .key-workbench[data-presentation='prism'] .kw-detail-actions { padding:10px 0 0; }
  .key-workbench[data-presentation='prism'] .kw-optics { grid-row:3; grid-column:1; }
  .key-workbench[data-presentation='prism'] .kw-directory-bar { padding:8px 10px; }
}
</style>
