<template>
  <AppLayout>
    <template #actions>
      <button class="btn btn-secondary" :disabled="busy || !catalog" @click="openSource">{{ p('choose') }}</button>
      <button class="btn" :class="tab === 'catalog' ? 'btn-primary' : 'btn-tonal'" :disabled="busy || !catalog" @click="openEdit()">{{ p('add') }}</button>
    </template>
    <div class="open-page">
      <div v-if="busy && !catalog" class="skeleton h-48" role="status" :aria-label="p('ongoing')" />
      <p v-if="error && !dialog" role="alert" class="alert-error">{{ error }}</p>
      <p v-if="message" role="status" class="text-sm text-ink">{{ message }}</p>
      <section v-if="catalog" class="card card-tone-blue p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="min-w-0">
            <div class="text-sm text-ink-muted">{{ p('source') }}</div>
            <strong class="font-medium">{{ activeSourceName }}</strong>
            <p class="break-all text-sm text-ink-muted">{{ catalog.status.url }}</p>
          </div>
          <button class="btn btn-secondary" :disabled="busy || !catalog.status.url" @click="checkSource">
            {{ busy ? p('ongoing') : p('check') }}
          </button>
        </div>
        <dl class="mt-4 grid grid-cols-2 gap-3 pt-2 text-sm lg:grid-cols-4">
          <div>
            <dt>{{ p('version') }}</dt>
            <dd class="font-mono" :title="catalog.status.hash">
              {{ catalog.status.hash.slice(0, 12) || '—' }}
            </dd>
          </div>
          <div>
            <dt>{{ p('checked') }}</dt>
            <dd>{{ date(catalog.status.checked_at) }}</dd>
          </div>
          <div>
            <dt>{{ p('applied') }}</dt>
            <dd>{{ date(catalog.status.applied_at) }}</dd>
          </div>
          <div>
            <dt>{{ p('interval') }}</dt>
            <dd>
              {{
                !catalog.managed
                  ? p('legacy')
                  : catalog.status.minutes
                    ? t('priceCatalog.minutes', { n: catalog.status.minutes })
                    : p('off')
              }}
            </dd>
          </div>
        </dl>
        <p
          v-if="catalog.status.result"
          class="mt-3 text-sm"
          :class="!catalog.status.result.startsWith('OK') && 'text-[var(--ritel-danger)]'"
        >
          {{ checkResult }}
        </p>
      </section>
      <div class="flex flex-wrap items-center gap-2">
        <SegmentedControl v-model="tab" :options="tabOptions" :label="p('title')">
          <template #default="{ option }"><span :data-testid="option.value + '-tab'">{{ option.label }}</span></template>
        </SegmentedControl>
        <RefreshButton class="ml-auto" :label="p('reload')" :disabled="busy" @click="refresh" />
      </div>
      <section v-if="catalog && tab === 'catalog'" class="space-y-3">
        <FilterBar>
          <input v-model="search" type="search" class="input filter-bar-search" :placeholder="p('search')" :aria-label="p('search')" />
          <select v-model="sourceFilter" class="input" :aria-label="p('source')">
            <option value="">{{ p('all') }}</option>
            <option v-for="key in sourceTypes" :key="key" :value="key">{{ p(key) }}</option>
          </select>
          <template #tools><span class="text-sm text-ink-muted">{{ p('unit') }}</span><div ref="tableTools" class="inline-table-tools" /></template>
        </FilterBar>
        <DataTable :toolbar-target="tableTools" :columns="columns" :data="visibleRows" row-key="model" column-order-key="table-columns:price-catalog:v1">
          <template #cell-model="{ row }">
            <strong class="break-all font-mono font-medium">{{ row.model }}</strong>
            <small class="cell-note">{{ row.litellm_provider }}</small>
          </template>
          <template #cell-source="{ value }">
            <StatusBadge v-bind="catalogBadge(value)" />
          </template>
          <template v-for="key in rates" :key="key" #[`cell-${key}`]="{ row }">
            <span class="tabular-nums">{{ row.image_only ? '—' : amount(row, key) }}</span>
          </template>
          <template #cell-actions="{ row }">
            <button class="btn btn-ghost btn-sm" :disabled="busy" @click="openEdit(row)">{{ p('edit') }}</button>
          </template>
          <template #empty><EmptyState :title="p('noRows')" /></template>
        </DataTable>
      </section>
      <section v-if="catalog && tab === 'diff'" class="space-y-3">
        <div v-if="!catalog.status.pending_hash" class="card p-8 text-center">
          <h2 class="font-medium">{{ p('noPreview') }}</h2>
          <p class="mt-1 text-sm text-ink-muted">{{ p('checkFirst') }}</p>
        </div>
        <template v-else
          ><div class="flex flex-wrap items-center gap-3">
            <div class="flex-1">
              <p class="text-sm">{{ p('reviewHint') }}</p>
              <p class="mt-1 text-sm text-ink-muted">{{ p('previewHint') }}</p>
              <p v-for="r in catalog.reference_sources" :key="r.url" class="text-sm text-ink-muted">
                {{ referenceName(r.url) }} · {{ r.error || r.hash?.slice(0, 12) }}
              </p>
              <code class="text-sm text-ink-muted">{{ catalog.status.pending_hash.slice(0, 12) }}</code>
            </div>
            <button
              class="btn btn-primary"
              :disabled="busy || selections.size === 0"
              data-testid="apply-prices"
              @click="applyPreview"
            >
              {{ p('apply') }} · {{ selections.size }}
            </button>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="kind in kinds"
              :key="kind"
              class="btn btn-sm"
              :aria-pressed="kind === diffFilter"
              :class="kind === diffFilter ? 'btn-tonal' : 'btn-secondary'"
              @click="diffFilter = kind"
            >
              {{ p(kind || 'allChanges') }} · {{ count(kind) }}
            </button>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              class="btn btn-secondary text-xs"
              :disabled="!visibleDiff.length || busy"
              @click="selectPagePrimary"
            >
              {{ p('selectPage') }}</button
            ><button v-if="selections.size" class="link" :disabled="busy" @click="selections.clear()">
              {{ p('clearQuotes') }}
            </button>
          </div>
          <div class="segmented">
            <article v-for="d in visibleDiff" :key="d.model" :data-model="d.model" class="p-5">
              <div class="flex flex-wrap items-center gap-2">
                <StatusBadge v-bind="catalogBadge(d.kind)" />
                <strong class="break-all font-mono text-sm">{{ d.model }}</strong>
                <StatusBadge v-bind="catalogBadge(d.verification)" />
                <StatusBadge v-if="d.conflict" v-bind="catalogBadge('conflict')" />
                <label class="ml-auto flex max-w-full flex-wrap items-center gap-2 text-xs"
                  >{{ p('selectPrice') }}
                  <select
                    class="input w-auto max-w-full"
                    :value="selections.get(d.model) ?? ''"
                    @change="chooseQuote(d.model, ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">{{ p('skipRow') }}</option>
                    <option value="primary">
                      {{ d.kind === 'removed' ? p('withdrawPrice') : p('primaryQuote') }}
                    </option>
                    <option
                      v-for="e in (d.evidence ?? []).filter((item) => item.price)"
                      :key="e.url"
                      :value="e.url"
                    >
                      {{ referenceName(e.url) }}
                    </option>
                  </select>
                </label>
              </div>
              <div class="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                <span v-for="k in changedRates(d)" :key="k"
                  >{{ p(k) }} <span class="text-ink-muted">{{ amount(d.before, k) }}</span> →
                  <b>{{ amount(chosenCard(d), k) }}</b></span
                >
              </div>
              <details class="mt-2 min-w-0 text-xs">
                <summary class="min-h-11 py-3 text-ink-muted">{{ p('detail') }}</summary>
                <dl class="segmented">
                  <div v-for="field in sourceFields(d)" :key="field" class="grid grid-cols-2 gap-3 !bg-surface-3 p-4 sm:grid-cols-4">
                    <dt class="col-span-full break-all font-mono sm:col-span-1">{{ field }}</dt>
                    <dd class="break-all tabular-nums"><span class="block text-ink-muted">{{ p('before') }}</span>{{ d.before?.[field] ?? '—' }}</dd>
                    <dd class="break-all tabular-nums"><span class="block text-ink-muted">{{ p('after') }}</span>{{ d.after?.[field] ?? '—' }}</dd>
                    <dd v-for="e in d.evidence" :key="e.url" class="break-all tabular-nums">
                      <span class="block text-ink-muted">{{ referenceName(e.url) }} · {{ p(e.status) }}</span>{{ e.price?.[field] ?? '—' }}
                    </dd>
                  </div>
                </dl>
              </details>
            </article>
            <p v-if="!filteredDiff.length" class="p-5 text-center text-sm text-ink-muted">
              {{ p('noChanges') }}
            </p>
          </div>
        </template>
      </section>
      <footer v-if="pageCount > 1" class="flex items-center justify-end gap-3 text-sm">
        <button class="btn btn-secondary" :disabled="page <= 1" @click="page--">{{ p('prev') }}</button
        ><span>{{ t('priceCatalog.page', { page, total: pageCount }) }}</span
        ><button class="btn btn-secondary" :disabled="page >= pageCount" @click="page++">
          {{ p('next') }}
        </button>
      </footer>
    </div>
    <BaseDialog :show="dialog === 'source'" :title="p('choose')" width="extra-wide" @close="close">
      <div class="space-y-4">
        <input
          v-model="sourceSearch"
          type="search"
          class="input"
          :aria-label="p('searchSource')"
          :placeholder="p('searchSource')"
        />
        <div class="overflow-x-auto rounded-3xl bg-surface-2">
          <table class="w-full text-sm">
            <thead>
              <tr>
                <th>{{ p('preset') }}</th>
                <th>{{ p('endpoint') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="entry in shownSources"
                :key="entry.key"
                :class="sourceKey === entry.key && 'card-tone-primary'"
              >
                <td>
                  <label class="flex cursor-pointer items-center gap-2"
                    ><input v-model="sourceKey" type="radio" name="catalog-source" :value="entry.key" />{{
                      p(entry.key)
                    }}</label
                  >
                </td>
                <td class="break-all text-sm text-ink-muted">{{ entry.url || p('customHint') }}</td>
              </tr>
              <tr v-if="!shownSources.length">
                <td colspan="2">{{ p('emptySource') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <label v-if="sourceKey === 'custom'" class="block text-sm"
          >{{ p('endpoint')
          }}<input v-model.trim="customURL" class="input mt-1" type="url" placeholder="https://…/prices.json"
        /></label>
        <label class="flex flex-wrap items-center gap-3 text-sm"
          >{{ p('interval')
          }}<select v-model.number="minutes" class="input w-auto max-w-full">
            <option :value="0">{{ p('off') }}</option>
            <option v-for="n in intervals" :key="n" :value="n">{{ t('priceCatalog.minutes', { n }) }}</option>
          </select></label
        >
        <p class="text-sm text-ink-muted">{{ p('selectHint') }}</p>
        <p class="text-sm text-ink-muted">{{ p('referenceHint') }}</p>
        <p v-if="error" role="alert" class="alert-error">{{ error }}</p>
      </div>
      <template #footer
        ><button class="btn btn-secondary" :disabled="busy" @click="close">{{ p('cancel') }}</button
        ><button class="btn btn-primary" :disabled="busy || !selectedURL" @click="saveSource">
          {{ p('save') }}
        </button></template
      >
    </BaseDialog>
    <BaseDialog
      :show="dialog === 'edit'"
      :title="editing ? p('edit') : p('add')"
      :description="p('unitHelp')"
      @close="close"
    >
      <form id="global-price-edit" class="grid grid-cols-2 gap-4" @submit.prevent="saveModel">
        <label class="col-span-2"
          >{{ p('model')
          }}<input
            v-model.trim="form.model"
            required
            maxlength="512"
            :readonly="!!editing"
            class="input mt-1" /></label
        ><label class="col-span-2"
          >{{ p('provider') }}<input v-model.trim="form.provider" maxlength="128" class="input mt-1" /></label
        ><label v-for="k in rates" :key="k"
          >{{ p(k)
          }}<input
            v-model.number="form[k]"
            required
            type="number"
            min="0"
            max="1000000000"
            step="any"
            class="input mt-1"
        /></label>
      </form>
      <p v-if="error" role="alert" class="alert-error mt-3">{{ error }}</p>
      <template #footer
        ><button
          v-if="editing?.source === 'manual'"
          class="link mr-auto"
          :disabled="busy"
          @click="dialog = 'reset'"
        >
          {{ p('reset') }}</button
        ><button class="btn btn-secondary" :disabled="busy" @click="close">{{ p('cancel') }}</button
        ><button type="submit" form="global-price-edit" class="btn btn-primary" :disabled="busy">
          {{ p('save') }}
        </button></template
      >
    </BaseDialog>
    <BaseDialog :show="dialog === 'reset'" :title="p('reset')" @close="close"
      ><strong>{{ editing?.model }}</strong>
      <p class="mt-2 text-sm">{{ p('confirmReset') }}</p>
      <p v-if="error" role="alert" class="alert-error">{{ error }}</p>
      <template #footer
        ><button class="btn btn-secondary" :disabled="busy" @click="dialog = 'edit'">{{ p('cancel') }}</button
        ><button class="btn btn-primary" :disabled="busy" @click="resetModel">
          {{ p('reset') }}
        </button></template
      ></BaseDialog
    >
  </AppLayout>
</template>

<script setup lang="ts">
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import DataTable from '@/components/common/DataTable.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import {
  priceCatalogAPI as api,
  type PriceCatalog,
  type PriceCard,
  type PriceRow,
  type PriceSource,
  type CatalogChange,
  type PriceEdit,
} from '@/api/admin/priceCatalog'

const { t, locale } = useI18n()
const p = (k: string) => t('priceCatalog.' + k)
const catalog = ref<PriceCatalog | null>(null)
const error = ref(''),
  message = ref(''),
  busy = ref(false)
const tabs = ['catalog', 'diff'] as const
const tab = ref<(typeof tabs)[number]>('catalog')
const rates = ['input', 'output', 'read', 'write'] as const
const tabOptions = computed(() => tabs.map(value => ({
  value, label: `${p(value)} · ${(value === 'catalog' ? catalog.value?.rows : catalog.value?.changes)?.length ?? 0}`,
})))
const columns = computed(() => ['model', 'source', ...rates, 'actions'].map(key => ({
  key, label: key === 'actions' ? t('common.actions') : p(key), primary: true,
  // 隐藏其他列后单元格左右各有 24px 内边距，仍需容纳英文 File override。
  width: key === 'source' ? 152 : undefined,
})))
const fields = {
  input: 'input_cost_per_token',
  output: 'output_cost_per_token',
  read: 'cache_read_input_token_cost',
  write: 'cache_creation_input_token_cost',
} as const
const sourceTypes = ['builtin', 'synced', 'manual', 'file']
const search = ref(''),
  sourceFilter = ref(''),
  diffFilter = ref(''),
  page = ref(1)
const kinds = ['', 'added', 'changed', 'removed', 'conflict', 'different', 'unverified']
const matches = (d: CatalogChange, k: string) =>
  !k || (k === 'conflict' ? d.conflict : d.kind === k || d.verification === k)
const count = (k: string) => catalog.value?.changes.filter((d) => matches(d, k)).length ?? 0
const filteredRows = computed(() =>
  (catalog.value?.rows ?? []).filter(
    (r) =>
      (!sourceFilter.value || r.source === sourceFilter.value) &&
      (r.model + ' ' + r.litellm_provider).toLowerCase().includes(search.value.trim().toLowerCase()),
  ),
)
const filteredDiff = computed(() =>
  (catalog.value?.changes ?? []).filter((d) => matches(d, diffFilter.value)),
)
const pageCount = computed(() =>
  Math.max(1, Math.ceil((tab.value === 'catalog' ? filteredRows.value : filteredDiff.value).length / 40)),
)
const visibleRows = computed(() => filteredRows.value.slice((page.value - 1) * 40, page.value * 40))
const visibleDiff = computed(() => filteredDiff.value.slice((page.value - 1) * 40, page.value * 40))
watch([tab, search, sourceFilter, diffFilter], () => {
  page.value = 1
})
watch(pageCount, (n) => {
  page.value = Math.min(page.value, n)
})
const amount = (card: PriceCard | null, k: keyof typeof fields) =>
  card ? (card[fields[k]] * 1e6).toLocaleString(locale.value, { maximumSignificantDigits: 12 }) : '—'
const changedRates = (d: CatalogChange) =>
  rates.filter((k) => d.before?.[fields[k]] !== chosenCard(d)?.[fields[k]])
const diffFields = (d: CatalogChange) =>
  Array.from(new Set([...Object.keys(d.before ?? {}), ...Object.keys(d.after ?? {})]))
    .filter((k) => d.before?.[k] !== d.after?.[k])
    .sort()
const date = (v: string | null) => (v ? formatTimestamp(v) : p('never'))
type CatalogStatusLabel = PriceSource | CatalogChange['kind'] | CatalogChange['verification'] | 'conflict'
const badgeTones: Record<CatalogStatusLabel, BadgeTone> = {
  builtin: 'neutral', synced: 'info', manual: 'orange', file: 'neutral',
  added: 'info', changed: 'neutral', removed: 'primary',
  matched: 'info', different: 'orange', unverified: 'orange', conflict: 'orange',
}
const catalogBadge = (status: CatalogStatusLabel) => ({ status, label: p(status), tone: badgeTones[status] })
const checkResult = computed(() => {
  const result = catalog.value?.status.result ?? ''
  const m = result.match(/^OK · ([0-9]+) models · ([0-9]+) unsupported$/)
  return m ? t('priceCatalog.resultOK', { count: m[1], skipped: m[2] }) : p('syncError') + ' ' + result
})
const dialog = ref<'' | 'source' | 'edit' | 'reset'>(''),
  editing = ref<PriceRow | null>(null)
const form = ref<PriceEdit>({ model: '', provider: '', input: 0, output: 0, read: 0, write: 0 })
const revision = ref(0)
const selections = ref(new Map<string, string>())
function chooseQuote(model: string, source: string) {
  if (source) selections.value.set(model, source)
  else selections.value.delete(model)
}
function selectPagePrimary() {
  for (const d of visibleDiff.value) selections.value.set(d.model, 'primary')
}
function chosenCard(d: CatalogChange) {
  const source = selections.value.get(d.model)
  if (!source || source === 'primary') return d.after
  return d.evidence.find((e) => e.url === source)?.price ?? null
}
const referenceName = (url: string) => (url === 'https://models.dev/api.json' ? 'models.dev' : 'LiteLLM')
const sourceFields = (d: CatalogChange) =>
  [
    ...new Set([
      ...diffFields(d),
      ...(d.evidence ?? []).flatMap((e) =>
        Object.keys(e.price ?? {}).filter((k) => e.price?.[k] !== d.after?.[k]),
      ),
    ]),
  ].sort()
const sourceKey = ref('newSource'),
  sourceSearch = ref(''),
  customURL = ref(''),
  minutes = ref(60)
const sources = computed(() => {
  const presets = [
    {
      key: 'newSource',
      url: 'https://raw.githubusercontent.com/ranxi2001/sub2api/production/docs/pricing/new-models.json',
    },
    { key: 'base', url: 'https://basellm.github.io/llm-metadata/api/newapi/ratio_config-v1-base.json' },
    { key: 'modelsDev', url: 'https://models.dev/api.json' },
  ]
  const legacy = catalog.value?.status.url
  if (legacy && !catalog.value?.managed && !presets.some((s) => s.url === legacy))
    presets.push({ key: 'sourceConfig', url: legacy })
  return [...presets, { key: 'custom', url: '' }]
})
const shownSources = computed(() =>
  sources.value.filter((s) =>
    (p(s.key) + ' ' + s.url).toLowerCase().includes(sourceSearch.value.trim().toLowerCase()),
  ),
)
const selectedURL = computed(() =>
  sourceKey.value === 'custom'
    ? customURL.value
    : (sources.value.find((s) => s.key === sourceKey.value)?.url ?? ''),
)
const activeSourceName = computed(() => {
  const url = catalog.value?.status.url
  return url ? p(sources.value.find((s) => s.url === url)?.key ?? 'custom') : p('disabled')
})
const intervals = computed(() =>
  [...new Set([15, 60, 360, 1440, minutes.value])].filter((n) => n > 0).sort((a, b) => a - b),
)
function close() {
  if (!busy.value) {
    dialog.value = ''
    error.value = ''
  }
}
function openSource() {
  if (!catalog.value) return
  error.value = ''
  message.value = ''
  sourceSearch.value = ''
  const st = catalog.value.status
  revision.value = st.revision
  customURL.value = st.url
  sourceKey.value = catalog.value.managed
    ? (sources.value.find((s) => s.url === st.url)?.key ?? 'custom')
    : 'newSource'
  minutes.value = catalog.value.managed ? st.minutes : 60
  dialog.value = 'source'
}
function openEdit(row?: PriceRow) {
  if (!catalog.value) return
  error.value = ''
  message.value = ''
  revision.value = catalog.value.status.revision
  editing.value = row ?? null
  form.value = {
    model: row?.model ?? '',
    provider: row?.litellm_provider ?? '',
    input: 0,
    output: 0,
    read: 0,
    write: 0,
  }
  if (row) for (const k of rates) form.value[k] = Number((row[fields[k]] * 1e6).toPrecision(15))
  dialog.value = 'edit'
}
function failure(e: unknown) {
  return typeof e === 'object' && e && 'message' in e ? String(e.message) : p('failed')
}
async function load() {
  const next = await api.get()
  if (next.status.revision !== catalog.value?.status.revision) {
    selections.value.clear()
  }
  catalog.value = next
}
async function refresh() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await load()
  } catch (e) {
    error.value = failure(e)
  } finally {
    busy.value = false
  }
}
async function mutate(action: () => Promise<unknown>, success: string) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await action()
    dialog.value = ''
    await load()
    message.value = success
  } catch (e) {
    error.value = failure(e)
    try {
      await load()
      if (dialog.value && revision.value !== catalog.value?.status.revision) dialog.value = ''
    } catch {
      /* Keep the original action error. */
    }
  } finally {
    busy.value = false
  }
}
const saveSource = () =>
  mutate(() => api.configure(revision.value, selectedURL.value, minutes.value), p('saved'))
const saveModel = () => mutate(() => api.edit(revision.value, form.value), p('saved'))
const resetModel = () => mutate(() => api.reset(revision.value, form.value.model), p('saved'))
const checkSource = async () => {
  if (!catalog.value) return
  const rev = catalog.value.status.revision
  await mutate(() => api.check(rev), '')
  if (!error.value) tab.value = 'diff'
}
const applyPreview = () => {
  const st = catalog.value?.status
  if (st)
    return mutate(
      () => api.apply(st.revision, st.pending_hash, Object.fromEntries(selections.value)),
      p('done'),
    )
}
onMounted(refresh)
const tableTools = ref<HTMLElement | null>(null)
</script>

<style scoped>
th, td { @apply px-3 py-2.5 text-left; }
th { @apply bg-surface-3 text-xs font-medium text-ink-muted; }
dt { @apply mb-1 text-xs; }
.link { @apply min-h-11 whitespace-nowrap text-sm font-medium text-primary-600 hover:underline; }
.alert-error { background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); @apply rounded-2xl p-4 text-sm; }
</style>
