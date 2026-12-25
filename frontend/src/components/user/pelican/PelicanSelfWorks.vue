<template>
  <div class="min-w-0 space-y-6">
    <FilterBar v-if="scope === 'admin'" @submit="refresh">
      <input v-for="field in filterFields" :key="field" v-model.trim="filters[field]" type="search"
        :placeholder="t(`pelicanTests.self.${field}`)" :aria-label="t(`pelicanTests.self.${field}`)"
        class="input" :class="{ 'filter-bar-search': field === 'question' }" :data-testid="`self-filter-${field}`">
      <template #tools><RefreshButton :spinning="loading" :disabled="loading" @click="refresh" /></template>
    </FilterBar>
    <p v-if="error" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
      {{ error }}
      <button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh">{{ t('common.retry') }}</button>
    </p>
    <LoadingSpinner v-if="!items.length && loading" class="mx-auto" />
    <EmptyState v-else-if="!items.length && !error" :title="t('pelicanTests.self.empty')" />
    <PelicanShowcaseGallery v-if="scope !== 'admin'" :groups="gallery" :loading="loading" @more="loadMore">
      <template #default="{ group }">
        <PelicanSelfWorkCard
          v-for="work in group.items" :key="`${work.id}-${work.private?.status}`"
          :class="CARD_WIDTH" :work="work" :body="bodies[work.id]"
          @visible="requestBody(work.id)" @open="open(work)" @repeat="repeat(work)" @compare="open(work, true)"
        />
      </template>
    </PelicanShowcaseGallery>
    <template v-else>
      <div class="grid gap-5 sm:grid-cols-2">
        <PelicanSelfWorkCard
          v-for="work in items" :key="`${work.id}-${canPreviewSelfWork(work, true)}`" admin
          :work="work" :body="bodies[work.id]"
          @visible="requestBody(work.id)" @open="open(work)" @compare="open(work, true)" @remove="remove(work)"
        />
      </div>
      <div v-if="page > 1 || more" class="flex flex-wrap items-center justify-center gap-3 text-sm">
        <button type="button" class="btn btn-secondary" :disabled="page === 1 || loading" @click="load(false, page - 1)">{{ t('pelicanTests.self.prev') }}</button>
        <span>{{ page }}</span>
        <button type="button" class="btn btn-secondary" data-testid="self-next" :disabled="!more || loading" @click="load(false, page + 1)">{{ t('pelicanTests.self.next') }}</button>
      </div>
    </template>

    <BaseDialog :show="!!preview" :title="previewTitle" width="full" :content-class="comparing ? '' : 'h-[90dvh]'"
      :body-class="comparing ? '' : 'flex min-h-0 flex-col !overflow-hidden'" close-on-click-outside @close="preview = undefined">
      <PelicanShowcasePreview v-if="preview && !comparing" :item="preview" :group-name="preview.group_name"
        :body="bodies[preview.id]" :title="previewTitle" />
      <div v-else-if="preview" class="grid gap-4 md:grid-cols-2" data-testid="self-comparison">
        <div class="min-w-0">
          <p v-if="original" class="mb-3 truncate text-sm font-medium">{{ t('pelicanTests.self.original') }} · {{ original.group }} · {{ original.item.model_id }} · {{ original.item.reasoning_effort }} · {{ pelicanDurationLabel(t, original.item.latency_ms) }}</p>
          <div class="relative aspect-[4/3] max-h-[65dvh] w-full overflow-hidden rounded-[20px] bg-surface-2">
            <PelicanArtworkPreview v-if="original" :html="original.html" :title="original.group" />
            <p v-else class="absolute inset-0 grid place-items-center text-sm">{{ t(originalError ? 'pelicanTests.self.errors.PELICAN_SOURCE_UNAVAILABLE' : 'common.loading') }}</p>
          </div>
        </div>
        <div class="min-w-0">
          <p class="mb-3 truncate text-sm font-medium">{{ preview.group_name }} · {{ preview.model_id }} · {{ preview.reasoning_effort }} · {{ pelicanDurationLabel(t, preview.latency_ms) }}</p>
          <div class="relative aspect-[4/3] max-h-[65dvh] w-full overflow-hidden rounded-[20px] bg-surface-2">
            <PelicanArtworkPreview v-if="bodies[preview.id]?.html" :html="bodies[preview.id].html" :title="preview.group_name" />
            <p v-else class="absolute inset-0 grid place-items-center text-sm">{{ t(bodies[preview.id]?.status === 'loading' ? 'common.loading' : 'pelicanShowcase.itemLoadError') }}</p>
          </div>
        </div>
      </div>
      <template #footer>
        <div v-if="scope === 'mine' && preview?.private && !preview.private.removed" class="mr-auto w-full sm:w-auto sm:flex-1">
          <SwitchField :model-value="!preview.private.personal" :disabled="savingVisibility" :label="t('pelicanTests.self.publish')"
            :hint="t('pelicanTests.self.shareHint')" data-testid="self-visibility" @update:model-value="setPublic" />
          <p v-if="visibilityError" class="text-xs text-[var(--ritel-danger)]" role="alert">{{ t('pelicanTests.self.visibilityError') }}</p>
        </div>
        <button v-if="preview && scope !== 'admin' && !preview.private?.removed" type="button" class="btn btn-primary" data-testid="self-preview-repeat" @click="repeat(preview)">{{ t('pelicanTests.self.repeat') }}</button>
        <button type="button" class="btn btn-secondary" @click="preview = undefined">{{ t('common.close') }}</button>
      </template>
    </BaseDialog>
    <ConfirmationPrompt :confirmation="removal" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getShowcaseItem, type PelicanShowcaseItem } from '@/api/pelicanShowcase'
import { pelicanSelf, SELF_PAGE_SIZE, type GroupedSelfWork, type SelfScope, type SelfSource, type SelfWork } from '@/api/pelicanSelf'
import SwitchField from '@/components/common/SwitchField.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import { useConfirmation } from '@/composables/useConfirmation'
import { extractPelicanHtml } from '@/utils/pelicanHtml'
import { usePelicanBodies } from './usePelicanBodies'
import { CARD_WIDTH, canPreviewSelfWork, pelicanDurationLabel } from './pelicanShowcaseFormat'
import PelicanSelfWorkCard from './PelicanSelfWorkCard.vue'
import PelicanShowcaseGallery from './PelicanShowcaseGallery.vue'
import PelicanShowcasePreview from './PelicanShowcasePreview.vue'
import PelicanArtworkPreview from './PelicanArtworkPreview.vue'

const props = defineProps<{ scope: SelfScope; groups?: { id: number; name: string }[] }>()
const emit = defineEmits<{ repeat: [source: SelfSource] }>()
const { t } = useI18n()
const { bodies, requestBody, retainBodies } = usePelicanBodies(id => pelicanSelf.item(props.scope, id))
const filters = reactive({ group: '', model: '', question: '' })
const filterFields = ['group', 'model', 'question'] as const
let appliedFilters = { ...filters }
const filtersChanged = () => filterFields.some(field => appliedFilters[field] !== filters[field])
type GalleryGroup = { id: number; name: string; platform: string; count: number; items: GroupedSelfWork[]; page: number; loading: boolean }
const gallery = ref<GalleryGroup[]>([])
const adminItems = ref<SelfWork[]>([])
const items = computed(() => props.scope === 'admin' ? adminItems.value : gallery.value.flatMap(g => g.items))
const page = ref(1)
const more = ref(false)
const loading = ref(false)
const error = ref('')
const preview = ref<SelfWork>()
const savingVisibility = ref(false)
const visibilityError = ref(false)
const comparing = ref(false)
const previewTitle = computed(() => comparing.value ? t('pelicanTests.self.compare') : t('pelicanShowcase.previewTitle', {
  group: preview.value?.group_name, model: preview.value?.model_id || '—',
}))
const original = ref<{ item: PelicanShowcaseItem; group: string; html: string }>()
const originalError = ref(false)
const removal = useConfirmation(() => ({
  active: props.scope === 'admin', identity: [page.value, ...Object.values(filters)],
}))
let sequence = 0
let timer: ReturnType<typeof setTimeout>
let alive = true

function pending(w: SelfWork) {
  return w.private && (w.private.status === 'running' || (w.private.cost === null && Date.now() - Date.parse(w.generated_at) < 60000))
}

function scheduleRefresh() {
  clearTimeout(timer)
  if (alive && items.value.some(pending) && !filtersChanged()) {
    timer = setTimeout(() => load(true), 3000)
  }
}

function refresh() {
  void load(false, filtersChanged() ? 1 : page.value, { ...filters })
}

defineExpose({ loading, refresh })

async function load(poll = false, targetPage = page.value, query = appliedFilters): Promise<void> {
  if (!alive) return
  if (poll && gallery.value.some(g => g.loading)) return scheduleRefresh()
  clearTimeout(timer)
  const seq = ++sequence
  loading.value = true
  try {
    if (props.scope === 'admin') {
      const result = await pelicanSelf.list('admin', { ...query, page: targetPage })
      if (sequence !== seq) return
      appliedFilters = query
      page.value = targetPage
      adminItems.value = result.items
      more.value = result.has_more
    } else if (props.scope === 'mine' && poll && gallery.value.some(g => g.page > 1)) {
      // Keep expanded rows and their scroll positions while a batch finishes.
      const pages = new Set<number>()
      for (const group of gallery.value) {
        group.items.forEach((w, i) => { if (pending(w)) pages.add(1 + Math.floor(i / SELF_PAGE_SIZE)) })
      }
      const rows = await Promise.all([...pages].map(p => pelicanSelf.grouped('mine', undefined, p)))
      if (sequence !== seq) return
      const updated = new Map(rows.flat().map(w => [w.id, w]))
      for (const w of items.value.filter(pending)) {
        if (!updated.has(w.id)) return load()
        Object.assign(w, updated.get(w.id))
      }
    } else {
      const rows = await pelicanSelf.grouped(props.scope)
      if (sequence !== seq) return
      const groups = new Map<number, GalleryGroup>()
      for (const row of rows) {
        const group: GalleryGroup = groups.get(row.group_id) ?? {
          id: row.group_id, name: row.group_name, platform: row.platform, count: row.group_count, items: [], page: 1, loading: false,
        }
        group.items.push(row)
        groups.set(group.id, group)
      }
      gallery.value = Array.from(groups.values())
    }
    error.value = ''
    const available = items.value.filter(work => canPreviewSelfWork(work, props.scope === 'admin'))
    retainBodies(new Set(available.map(work => work.id)), !poll)
    if (preview.value) preview.value = available.find(work => work.id === preview.value?.id)
  } catch {
    if (sequence === seq) error.value = t('pelicanShowcase.loadError')
  } finally {
    if (sequence === seq) {
      loading.value = false
      scheduleRefresh()
    }
  }
}

async function loadMore(group: GalleryGroup) {
  if (props.scope === 'admin' || loading.value || group.loading || group.items.length >= group.count) return
  const seq = sequence
  group.loading = true
  try {
    const rows = await pelicanSelf.grouped(props.scope, group.id, group.page + 1)
    if (sequence !== seq) return
    const previous = new Set(group.items.map(w => w.id))
    const added = rows.filter(w => !previous.has(w.id))
    group.items.push(...added)
    group.count = rows[0]?.group_count ?? group.items.length
    group.page++
    scheduleRefresh()
    error.value = ''
    await nextTick()
    if (sequence === seq && added.length) document.getElementById('self-work-' + added[0].id)?.scrollIntoView?.({ block: 'nearest', inline: 'start' })
  } catch {
    if (sequence === seq) error.value = t('pelicanShowcase.loadError')
  } finally { group.loading = false }
}

async function setPublic(value: boolean) {
  const work = preview.value
  if (props.scope !== 'mine' || !work?.private || work.private.removed || savingVisibility.value) return
  savingVisibility.value = true
  visibilityError.value = false
  try {
    await pelicanSelf.setPublic(work.id, value)
    work.private.personal = !value
    const current = items.value.find(item => item.id === work.id)
    if (current?.private) current.private.personal = !value
    if (loading.value) void load(true)
  } catch {
    if (preview.value?.id === work.id) visibilityError.value = true
  } finally { savingVisibility.value = false }
}

function repeat(work: SelfWork) {
  preview.value = undefined
  emit('repeat', { item: work, kind: props.scope === 'mine' ? 'mine' : 'user', group: work.group_name })
}

async function open(work: SelfWork, compare = false) {
  if (!canPreviewSelfWork(work, props.scope === 'admin')) return
  preview.value = work
  visibilityError.value = false
  comparing.value = compare
  original.value = undefined
  originalError.value = false
  requestBody(work.id)
  const id = work.private?.source_id
  if (!compare || !id) return
  try {
    const kind = work.private?.source_kind
    const scope = props.scope === 'admin' ? 'admin' : kind === 'mine' ? 'mine' : 'user'
    const item = kind === 'station' ? await getShowcaseItem(id) : await pelicanSelf.item(scope, id)
    if (!alive || !comparing.value || preview.value?.id !== work.id) return
    const html = extractPelicanHtml(item.response_text ?? '')
    if (!html) {
      originalError.value = true
      return
    }
    const group = 'group_name' in item ? String(item.group_name) : props.groups?.find(g => g.id === item.group_id)?.name || t('pelicanTests.self.station')
    original.value = { group, item, html }
  } catch {
    if (preview.value?.id === work.id) originalError.value = true
  }
}

function remove(work: SelfWork) {
  return removal.run({
    title: t('pelicanShowcase.remove'), message: t('pelicanTests.self.removeHint'),
    confirmText: t('pelicanShowcase.remove'), danger: true,
  }, async isCurrent => {
    try {
      await pelicanSelf.remove(work.id)
      if (isCurrent()) await load()
    } catch {
      if (isCurrent()) error.value = t('pelicanShowcase.removeFailed')
    }
  })
}

watch(filters, () => {
  clearTimeout(timer)
  sequence++
  loading.value = true
  timer = setTimeout(refresh, 300)
})
onMounted(load)
onBeforeUnmount(() => { alive = false; sequence++; clearTimeout(timer) })
</script>
